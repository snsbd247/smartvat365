<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\VatReturn;
use App\Services\Mushak91;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Mushak-9.1 monthly VAT return. */
class VatReturnController extends Controller
{
    public function defs()
    {
        return Mushak91::defs();
    }

    public function index()
    {
        return VatReturn::with('submitter:id,name')->orderByDesc('period_year')->orderByDesc('period_month')
            ->orderByDesc('revision')->get()->makeHidden(['notes', 'manual', 'challans', 'declaration']);
    }

    private function rules(): array
    {
        return [
            'return_type' => 'required|in:A,B,C',
            'trader_option' => 'boolean', 'any_activity' => 'boolean', 'refund_requested' => 'boolean',
            'submission_date' => 'nullable|date',
            'manual' => 'nullable|array', 'manual.*' => 'nullable|numeric|min:0',
            'challans' => 'nullable|array|max:200',
            'challans.*.note' => 'required|integer|between:58,64',
            'challans.*.challan_no' => 'nullable|string|max:60',
            'challans.*.date' => 'nullable|date',
            'challans.*.bank' => 'nullable|string|max:120',
            'challans.*.branch' => 'nullable|string|max:120',
            'challans.*.account_code' => 'nullable|string|max:40',
            'challans.*.amount' => 'required|numeric|min:0',
            'challans.*.source' => 'nullable|string|max:10',
            'declaration' => 'nullable|array',
            'declaration.name' => 'nullable|string|max:150', 'declaration.designation' => 'nullable|string|max:100',
            'declaration.date' => 'nullable|date', 'declaration.mobile' => 'nullable|string|max:30',
            'declaration.nid' => 'nullable|string|max:40', 'declaration.email' => 'nullable|email|max:150',
        ];
    }

    /** Return with live numbers (draft) or the frozen snapshot (submitted). */
    private function present(VatReturn $v): array
    {
        if ($v->status === 'draft') {
            [$notes, $warnings] = Mushak91::compute($v->period_year, $v->period_month, $v->manual ?? [], $v->challans ?? [], (bool) $v->refund_requested);
        } else {
            $notes = $v->notes;
            $warnings = [];
        }
        $v->load('creator:id,name', 'submitter:id,name');

        // live TR-6 rows for a draft; a submitted return keeps the copy taken at submission
        $treasury = $v->status === 'draft' ? Mushak91::treasuryRows($v->period_year, $v->period_month) : [];

        return ['return' => $v->makeHidden('notes'), 'notes' => $notes, 'warnings' => $warnings, 'treasury' => $treasury,
            'company' => auth()->user()->company];
    }

    /** Live calculation for the editor (nothing is saved). */
    public function calculate(Request $r)
    {
        $d = $r->validate($this->rules() + ['period_year' => 'required|integer|between:2019,2100', 'period_month' => 'required|integer|between:1,12']);
        [$notes, $warnings] = Mushak91::compute($d['period_year'], $d['period_month'], $d['manual'] ?? [], $d['challans'] ?? [], (bool) ($d['refund_requested'] ?? false));

        $treasury = Mushak91::treasuryRows($d['period_year'], $d['period_month']);

        return compact('notes', 'warnings', 'treasury');
    }

    /** Open (or create) the working draft for a month. */
    public function prepare(Request $r)
    {
        $d = $r->validate(['period_year' => 'required|integer|between:2019,2100', 'period_month' => 'required|integer|between:1,12']);
        $y = (int) $d['period_year'];
        $m = (int) $d['period_month'];
        if (now()->lt(\Illuminate\Support\Carbon::create($y, $m, 1))) {
            return response()->json(['message' => 'A return cannot be prepared for a future month.'], 422);
        }

        $v = DB::transaction(function () use ($r, $y, $m) {
            $latest = VatReturn::where('period_year', $y)->where('period_month', $m)->lockForUpdate()->orderByDesc('revision')->first();
            if ($latest && $latest->status === 'draft') return $latest;

            $prevManual = $latest?->manual ?? [];
            $v = new VatReturn([
                'period_year' => $y, 'period_month' => $m,
                'revision' => $latest ? $latest->revision + 1 : 0,
                'return_type' => $latest ? 'B' : 'A',
                'any_activity' => true, 'trader_option' => false, 'refund_requested' => false,
                'submission_date' => now()->toDateString(),
                'manual' => $latest ? $prevManual : Mushak91::carryForward($y, $m),
                'challans' => array_values(array_filter($latest?->challans ?? [], fn ($c) => ($c['source'] ?? null) !== 'tr6')),
                'declaration' => $latest?->declaration ?? ['name' => $r->user()->name, 'designation' => $r->user()->designation, 'email' => $r->user()->email],
            ]);
            $v->created_by = $r->user()->id;
            $v->status = 'draft';
            $v->save();

            return $v;
        });

        return $this->present($v);
    }

    public function show(int $id)
    {
        return $this->present(VatReturn::findOrFail($id));
    }

    public function update(Request $r, int $id)
    {
        $v = VatReturn::findOrFail($id);
        if ($v->status !== 'draft') {
            return response()->json(['message' => 'A submitted return cannot be changed. Prepare an amended return instead.'], 422);
        }
        $d = $r->validate($this->rules());
        if ($v->revision === 0 && $d['return_type'] === 'B') {
            return response()->json(['message' => 'An amended return (B) needs a submitted original return first.'], 422);
        }
        $d['challans'] = array_values(array_filter($d['challans'] ?? [], fn ($c) => ($c['source'] ?? null) !== 'tr6'));
        $v->fill($d);
        $v->save();

        return $this->present($v);
    }

    public function submit(Request $r, int $id)
    {
        $v = VatReturn::findOrFail($id);
        if ($v->status !== 'draft') {
            return response()->json(['message' => 'This return is already submitted.'], 422);
        }
        $dec = $v->declaration ?? [];
        if (empty($dec['name']) || empty($dec['designation'])) {
            return response()->json(['message' => 'Fill the declaration (name and designation) before submitting.'], 422);
        }
        [$notes] = Mushak91::compute($v->period_year, $v->period_month, $v->manual ?? [], $v->challans ?? [], (bool) $v->refund_requested);
        $v->notes = $notes;
        // freeze the TR-6 deposits with the return
        $v->challans = array_merge(array_values(array_filter($v->challans ?? [], fn ($c) => ($c['source'] ?? null) !== 'tr6')),
            Mushak91::treasuryRows($v->period_year, $v->period_month));
        $v->vat_payable = $notes['50']['amount'];
        $v->sd_payable = $notes['51']['amount'];
        $v->submission_date ??= now()->toDateString();
        $v->status = 'submitted';
        $v->submitted_by = $r->user()->id;
        $v->submitted_at = now();
        $v->save();

        return $this->present($v);
    }

    public function destroy(int $id)
    {
        $v = VatReturn::findOrFail($id);
        if ($v->status !== 'draft') {
            return response()->json(['message' => 'A submitted return cannot be deleted.'], 422);
        }
        $v->delete();

        return response()->noContent();
    }

    /** All sub-forms of the return with entries, ready to print. */
    public function subforms(int $id)
    {
        $v = VatReturn::findOrFail($id);
        $p = $this->present($v);
        $challans = array_merge($p['treasury'], $v->challans ?? []);

        return ['period_year' => $v->period_year, 'period_month' => $v->period_month, 'status' => $v->status, 'company' => $p['company'],
            'subforms' => Mushak91::subforms($v->period_year, $v->period_month, $p['notes'] ?? [], $challans)];
    }

    public function subform(int $id, int $note)
    {
        $v = VatReturn::findOrFail($id);

        return Mushak91::subform($v->period_year, $v->period_month, $note);
    }
}
