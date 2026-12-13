<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Disposal;
use App\Models\FinancialYear;
use App\Models\Item;
use App\Models\StockTransfer;
use App\Models\Voucher;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Mushak-4.4 unused raw materials, 4.5 finished goods damage, 4.6 wastage settlement: draft → applied (to the VAT office) → disposed (approval recorded, stock written off);
 * or cancelled. Only the stock quantity moves; accounts are not posted.
 */
class DisposalController extends Controller
{
    private function yearId(Request $r): int
    {
        $id = (int) $r->session()->get('year_id');

        return $id && FinancialYear::whereKey($id)->exists() ? $id
            : FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->value('id');
    }

    public function index(Request $r)
    {
        $q = Disposal::with(['against:id,number', 'transfer:id,number', 'location:id,name'])->where('financial_year_id', $this->yearId($r))
            ->where('form', $r->query('form', '4.4'));
        if ($s = trim((string) $r->query('q'))) $q->where(fn ($w) => $w->where('number', 'like', "%{$s}%")->orWhere('reason', 'like', "%{$s}%")->orWhere('approval_no', 'like', "%{$s}%"));
        if ($r->query('status')) $q->where('status', $r->query('status'));

        return $q->orderByDesc('date')->orderByDesc('serial')->limit(500)->get();
    }

    public function show(int $id)
    {
        return Disposal::with(['lines.item:id,code,name,hs_code,unit_id', 'lines.item.unit:id,name', 'branch', 'location:id,name',
            'against:id,vtype,number,date,party_name,party_bin,supplier_challan_no,supplier_challan_date', 'transfer:id,number,date', 'creator:id,name'])->findOrFail($id);
    }

    private function validated(Request $r): array
    {
        $cid = auth()->user()->company_id;
        $ex = fn ($t) => Rule::exists($t, 'id')->where('company_id', $cid);
        $form = $r->input('form', '4.4');
        abort_unless(isset(Disposal::FORMS[$form]), 422, 'Unknown form.');
        $sources = Disposal::FORMS[$form][1];
        $source = $r->input('source', $sources[0]);
        $vtypes = $source === 'purchase' ? [Voucher::PURCHASE, Voucher::IMPORT] : [Voucher::SALES];
        $d = $r->validate([
            'source' => 'nullable|in:'.implode(',', $sources),
            'date' => 'required|date',
            'branch_id' => ['required', $ex('branches')],
            'location_id' => ['required', $ex('locations')],
            'against_id' => [$form === '4.6' || $source === 'sales' ? 'required' : 'nullable',
                Rule::exists('vouchers', 'id')->where('company_id', $cid)->whereIn('vtype', $vtypes)->where('status', 'approved')],
            'transfer_id' => [$source === 'transfer' ? 'required' : 'nullable', Rule::exists('stock_transfers', 'id')->where('company_id', $cid)->where('status', 'approved')],
            'reason' => 'required|string|max:500',
            'method' => 'nullable|string|max:200',
            'lines' => 'required|array|min:1|max:200',
            'lines.*.item_id' => ['required', $ex('items')],
            'lines.*.description' => 'nullable|string|max:300',
            'lines.*.batch' => 'nullable|string|max:60',
            'lines.*.qty' => 'required|numeric|gt:0',
            'lines.*.rate' => 'required|numeric|min:0',
            'lines.*.recovery_amount' => 'nullable|numeric|min:0',
        ], ['against_id.exists' => $source === 'purchase' ? 'Select an approved purchase or import.' : 'Select an approved sales invoice.',
            'against_id.required' => 'Select the sales invoice.', 'transfer_id.required' => 'Select the stock transfer.']);
        $d['form'] = $form;
        $d['source'] = $source;
        if ($source !== 'transfer') $d['transfer_id'] = null;
        if ($source === 'transfer' || $source === 'stock') $d['against_id'] = null;
        $fy = FinancialYear::findOrFail($this->yearId($r));
        if ($d['date'] < $fy->start_date->toDateString() || $d['date'] > $fy->end_date->toDateString()) {
            throw ValidationException::withMessages(['date' => "Date must be inside the selected fiscal year {$fy->code}."]);
        }
        $d['financial_year_id'] = $fy->id;

        // against a purchase / invoice / transfer: only its items, and not more than it carried
        $d['vat_rates'] = [];
        if (! empty($d['against_id']) || ! empty($d['transfer_id'])) {
            $bought = (! empty($d['transfer_id']) ? StockTransfer::with('lines')->find($d['transfer_id']) : Voucher::with('lines')->find($d['against_id']))
                ->lines->groupBy('item_id');
            $want = [];
            foreach ($d['lines'] as $i => $l) {
                if (! isset($bought[$l['item_id']])) {
                    throw ValidationException::withMessages(["lines.$i.item_id" => 'This item is not on the selected '.($source === 'purchase' ? 'purchase.' : ($source === 'sales' ? 'invoice.' : 'transfer.'))]);
                }
                $want[$l['item_id']] = ($want[$l['item_id']] ?? 0) + (float) $l['qty'];
                $d['vat_rates'][$l['item_id']] = (float) $bought[$l['item_id']]->first()->vat_rate;
            }
            foreach ($want as $itemId => $q) {
                $has = (float) $bought[$itemId]->sum('qty');
                if ($q > $has + 0.0005) {
                    throw ValidationException::withMessages(['lines' => "Quantity is more than the {$has} on the selected ".($source === 'purchase' ? 'purchase.' : ($source === 'sales' ? 'invoice.' : 'transfer.'))]);
                }
            }
        }

        return $d;
    }

    private function fill(Disposal $x, array $d): void
    {
        DB::transaction(function () use ($x, $d) {
            $x->fill(collect($d)->only(['date', 'branch_id', 'location_id', 'against_id', 'transfer_id', 'source', 'reason', 'method'])->all());
            if (! $x->exists) {
                $x->financial_year_id = $d['financial_year_id'];
                $x->status = 'draft';
                $x->created_by = auth()->id();
                $x->form = $d['form'];
                $last = Disposal::where('financial_year_id', $d['financial_year_id'])->where('form', $d['form'])->lockForUpdate()->max('serial');
                $x->serial = ($last ?? 0) + 1;
                $x->number = sprintf('%s#%06d/%s', Disposal::FORMS[$d['form']][0], $x->serial, FinancialYear::find($d['financial_year_id'])->code);
            }
            $x->save();
            $x->lines()->delete();
            $items = Item::whereIn('id', array_column($d['lines'], 'item_id'))->get()->keyBy('id');
            $t = ['q' => 0, 'v' => 0, 'vat' => 0, 'r' => 0];
            foreach (array_values($d['lines']) as $i => $l) {
                $value = round((float) $l['qty'] * (float) $l['rate'], 2);
                $rate = $d['vat_rates'][$l['item_id']] ?? (float) $items[$l['item_id']]->vat_rate;
                $vat = round($value * $rate / 100, 2);
                $rec = round((float) ($l['recovery_amount'] ?? 0), 2);
                $x->lines()->create(['sl' => $i + 1, 'item_id' => $l['item_id'], 'description' => $l['description'] ?? null, 'batch' => $l['batch'] ?? null,
                    'qty' => $l['qty'], 'rate' => $l['rate'], 'value' => $value, 'vat_rate' => $rate, 'vat_amount' => $vat, 'recovery_amount' => $rec]);
                $t['q'] += (float) $l['qty']; $t['v'] += $value; $t['vat'] += $vat; $t['r'] += $rec;
            }
            $x->update(['total_qty' => $t['q'], 'total_value' => $t['v'], 'total_vat' => $t['vat'], 'total_recovery' => $t['r']]);
        });
    }

    public function store(Request $r)
    {
        $x = new Disposal();
        $this->fill($x, $this->validated($r));

        return response()->json($this->show($x->id), 201);
    }

    public function update(Request $r, int $id)
    {
        $x = Disposal::findOrFail($id);
        abort_if($x->status !== 'draft', 422, 'Only a draft can be edited.');
        $r->merge(['form' => $x->form]);   // the form of a record never changes
        $this->fill($x, $this->validated($r));

        return $this->show($id);
    }

    /** Draft → applied: the application has been submitted to the VAT office. */
    public function apply(int $id)
    {
        $x = Disposal::findOrFail($id);
        abort_if($x->status !== 'draft', 422, 'Only a draft can be applied.');
        $x->status = 'applied';
        $x->save();

        return $this->show($id);
    }

    /** Applied → disposed: record the approval; the stock leaves the location on the disposal date. */
    public function dispose(Request $r, int $id)
    {
        $x = Disposal::with('lines.item', 'location')->findOrFail($id);
        abort_if($x->status !== 'applied', 422, 'Apply first; only an applied disposal can be recorded as disposed.');
        $d = $r->validate([
            'approval_no' => 'required|string|max:100',
            'approval_date' => 'required|date|after_or_equal:'.$x->date->toDateString(),
            'disposal_date' => 'required|date|after_or_equal:approval_date',
        ], ['approval_date.after_or_equal' => 'Approval cannot be before the application date.', 'disposal_date.after_or_equal' => 'Disposal cannot be before the approval.']);
        foreach (Disposal::FORMS[$x->form][2] ? $x->lines->groupBy('item_id') : [] as $lines) {
            $item = $lines->first()->item;
            $have = $item->stockBalance($d['disposal_date'], $x->location_id);
            if ($have + 0.0005 < $lines->sum('qty')) {
                abort(422, "Not enough {$item->name} at {$x->location->name} on the disposal date: {$have} available.");
            }
        }
        $x->fill($d);
        $x->status = 'disposed';
        $x->save();

        return $this->show($id);
    }

    public function cancel(int $id)
    {
        $x = Disposal::findOrFail($id);
        abort_if($x->status === 'cancelled', 422, 'Already cancelled.');
        $x->status = 'cancelled';
        $x->save();

        return $this->show($id);
    }
}
