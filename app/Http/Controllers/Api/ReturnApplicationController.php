<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialYear;
use App\Models\ReturnApplication;
use App\Models\VatReturn;
use App\Services\Mushak91;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Mushak-9.3 (application to submit a return late) and Mushak-9.4 (application to correct a submitted return).
 * draft → submitted → approved / rejected; cancel while not approved. Registers only: the return itself is still
 * prepared on Mushak-9.1 (for 9.4 as an amended return).
 */
class ReturnApplicationController extends Controller
{
    private function yearId(Request $r): int
    {
        $id = (int) $r->session()->get('year_id');

        return $id && FinancialYear::whereKey($id)->exists() ? $id
            : FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->value('id');
    }

    private function form(Request $r): string
    {
        $f = $r->input('form', $r->query('form', '9.3'));
        abort_unless(isset(ReturnApplication::PREFIX[$f]), 422, 'Unknown form.');

        return $f;
    }

    public function index(Request $r)
    {
        $q = ReturnApplication::with('vatReturn:id,revision,submission_date')->where('financial_year_id', $this->yearId($r))->where('form', $this->form($r));
        if ($s = $r->query('status')) $q->where('status', $s);

        return $q->orderByDesc('date')->orderByDesc('id')->get();
    }

    public function show(int $id)
    {
        $x = ReturnApplication::with('vatReturn:id,revision,status,submission_date,vat_payable,sd_payable', 'creator:id,name')->findOrFail($id);

        return $x->toArray() + ['company' => auth()->user()->company];
    }

    /** For a 9.4 form: the latest submitted return of the month and its note amounts (to fill "existing data"). */
    public function returnData(Request $r)
    {
        $d = $r->validate(['period_year' => 'required|integer', 'period_month' => 'required|integer|between:1,12']);
        $v = VatReturn::where('period_year', $d['period_year'])->where('period_month', $d['period_month'])
            ->where('status', 'submitted')->orderByDesc('revision')->first();
        if (! $v) return response()->json(['message' => 'No submitted return for this month.'], 404);
        $labels = collect(Mushak91::defs()['notes'])->pluck('label', 'no');
        $notes = collect($v->notes ?? [])->map(fn ($n, $no) => ['no' => (int) $no, 'label' => $labels[$no] ?? '', 'amount' => (float) ($n['amount'] ?? 0), 'sd' => (float) ($n['sd'] ?? 0)])->values();

        return ['return' => $v->only('id', 'revision', 'submission_date', 'vat_payable', 'sd_payable'), 'notes' => $notes];
    }

    private function validated(Request $r, string $form): array
    {
        $d = $r->validate([
            'period_year' => 'required|integer|between:2019,2100',
            'period_month' => 'required|integer|between:1,12',
            'date' => 'required|date',
            'proposed_date' => $form === '9.3' ? 'required|date|after_or_equal:date' : 'nullable',
            'reason' => 'required|string|max:2000',
            'remarks' => 'nullable|string|max:255',
            'corrections' => $form === '9.4' ? 'required|array|min:1|max:70' : 'nullable',
            'corrections.*.nature' => 'required|string|max:150',
            'corrections.*.note' => 'nullable|string|max:20',
            'corrections.*.existing' => 'required|string|max:200',
            'corrections.*.corrected' => 'required|string|max:200',
            'corrections.*.reason' => 'nullable|string|max:300',
        ], ['corrections.required' => 'Add at least one correction.', 'proposed_date.after_or_equal' => 'The proposed date cannot be before the application date.']);

        $due = ReturnApplication::dueDate($d['period_year'], $d['period_month']);
        $latest = VatReturn::where('period_year', $d['period_year'])->where('period_month', $d['period_month'])->where('status', 'submitted')->orderByDesc('revision')->first();
        if ($form === '9.3') {
            if ($latest) throw ValidationException::withMessages(['period_month' => 'The return for this month is already submitted.']);
            if ($d['proposed_date'] <= $due) throw ValidationException::withMessages(['proposed_date' => "The return is due by {$due}; a late application needs a later date."]);
            $d['corrections'] = null;
            $d['vat_return_id'] = null;
        } else {
            if (! $latest) throw ValidationException::withMessages(['period_month' => 'Only a submitted return can be corrected. Submit Mushak-9.1 for this month first.']);
            if ($d['date'] < $latest->submission_date?->toDateString()) throw ValidationException::withMessages(['date' => 'The application cannot be before the return was submitted.']);
            $d['proposed_date'] = null;
            $d['vat_return_id'] = $latest->id;
            $d['corrections'] = array_values($d['corrections']);
        }

        $fy = FinancialYear::findOrFail($this->yearId($r));
        if ($d['date'] < $fy->start_date->toDateString() || $d['date'] > $fy->end_date->toDateString()) {
            throw ValidationException::withMessages(['date' => "Date must be inside the selected fiscal year {$fy->code}."]);
        }
        $d['financial_year_id'] = $fy->id;

        return $d;
    }

    public function store(Request $r)
    {
        $form = $this->form($r);
        $d = $this->validated($r, $form);
        $x = DB::transaction(function () use ($d, $form, $r) {
            $x = new ReturnApplication($d);
            $x->form = $form;
            $last = ReturnApplication::where('financial_year_id', $d['financial_year_id'])->where('form', $form)->lockForUpdate()->max('serial');
            $x->serial = ($last ?? 0) + 1;
            $x->number = sprintf('%s#%06d/%s', ReturnApplication::PREFIX[$form], $x->serial, FinancialYear::find($d['financial_year_id'])->code);
            $x->status = 'draft';
            $x->created_by = $r->user()->id;
            $x->save();

            return $x;
        });

        return response()->json($this->show($x->id), 201);
    }

    public function update(Request $r, int $id)
    {
        $x = ReturnApplication::findOrFail($id);
        abort_if($x->status !== 'draft', 422, 'Only a draft can be edited.');
        $x->fill($this->validated($r, $x->form));
        $x->save();

        return $this->show($id);
    }

    public function submit(int $id)
    {
        $x = ReturnApplication::findOrFail($id);
        abort_if($x->status !== 'draft', 422, 'Only a draft can be submitted.');
        $x->status = 'submitted';
        $x->save();

        return $this->show($id);
    }

    /** Record the VAT office decision. */
    public function decide(Request $r, int $id)
    {
        $x = ReturnApplication::findOrFail($id);
        abort_if($x->status !== 'submitted', 422, 'Submit the application first.');
        $d = $r->validate([
            'decision' => 'required|in:approved,rejected',
            'approval_no' => 'required_if:decision,approved|nullable|string|max:60',
            'approval_date' => 'required|date|after_or_equal:'.$x->date->toDateString(),
            'remarks' => 'nullable|string|max:255',
        ], ['approval_date.after_or_equal' => 'The decision cannot be before the application date.']);
        $x->status = $d['decision'];
        $x->approval_no = $d['approval_no'] ?? null;
        $x->approval_date = $d['approval_date'];
        if (! empty($d['remarks'])) $x->remarks = $d['remarks'];
        $x->save();

        return $this->show($id);
    }

    public function cancel(int $id)
    {
        $x = ReturnApplication::findOrFail($id);
        abort_if(in_array($x->status, ['approved', 'cancelled']), 422, $x->status === 'approved' ? 'An approved application cannot be cancelled.' : 'Already cancelled.');
        $x->status = 'cancelled';
        $x->save();

        return $this->show($id);
    }
}
