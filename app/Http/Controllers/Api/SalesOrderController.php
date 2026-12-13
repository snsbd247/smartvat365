<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialYear;
use App\Models\Item;
use App\Models\Ledger;
use App\Models\SalesOrder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Sales Order: draft → approved → (invoiced in parts) → closed; or cancelled. No stock / ledger effect. */
class SalesOrderController extends Controller
{
    private function yearId(Request $r): int
    {
        $id = (int) $r->session()->get('year_id');

        return $id && FinancialYear::whereKey($id)->exists() ? $id
            : FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->value('id');
    }

    /** Order with each line's invoiced and pending quantity. */
    private function withProgress(SalesOrder $o): array
    {
        $done = $o->invoicedByItem();
        $lines = $o->lines->map(function ($l) use (&$done) {
            $inv = min((float) $l->qty, $done[$l->item_id] ?? 0);
            $done[$l->item_id] = ($done[$l->item_id] ?? 0) - $inv;

            return $l->toArray() + ['invoiced' => $inv, 'pending' => round((float) $l->qty - $inv, 3)];
        });
        $pending = $lines->sum('pending');

        // array_merge: the loaded 'lines' relation must be replaced by the lines with progress
        return array_merge($o->toArray(), ['lines' => $lines->all(), 'pending_qty' => round($pending, 3),
            'invoiced_qty' => round((float) $o->total_qty - $pending, 3)]);
    }

    public function index(Request $r)
    {
        $q = SalesOrder::with('lines')->where('financial_year_id', $this->yearId($r));
        if ($s = trim((string) $r->query('q'))) $q->where(fn ($w) => $w->where('number', 'like', "%{$s}%")->orWhere('party_name', 'like', "%{$s}%")->orWhere('reference', 'like', "%{$s}%"));
        if ($r->query('status')) $q->where('status', $r->query('status'));
        if ($r->query('party_id')) $q->where('party_id', $r->query('party_id'));
        if ($r->query('from')) $q->where('date', '>=', $r->query('from'));
        if ($r->query('to')) $q->where('date', '<=', $r->query('to'));
        $rows = $q->orderByDesc('date')->orderByDesc('serial')->limit(500)->get()->map(fn ($o) => collect($this->withProgress($o))->except('lines'));
        if ($r->boolean('open')) $rows = $rows->filter(fn ($o) => $o['status'] === 'approved' && $o['pending_qty'] > 0)->values();

        return $rows;
    }

    public function show(int $id)
    {
        $o = SalesOrder::with(['lines.item:id,code,name,hs_code,unit_id,description', 'lines.item.unit:id,name', 'branch', 'creator:id,name',
            'invoices' => fn ($q) => $q->select('id', 'sales_order_id', 'number', 'date', 'status', 'total_qty', 'net_amount')])->findOrFail($id);

        return $this->withProgress($o);
    }

    private function validated(Request $r): array
    {
        $cid = auth()->user()->company_id;
        $ex = fn ($t) => Rule::exists($t, 'id')->where('company_id', $cid);
        $d = $r->validate([
            'date' => 'required|date',
            'branch_id' => ['required', $ex('branches')],
            'party_id' => ['required', Rule::exists('ledgers', 'id')->where('company_id', $cid)->where('kind', 'customer')],
            'party_address' => 'nullable|string|max:300', 'reference' => 'nullable|string|max:100',
            'delivery_date' => 'nullable|date|after_or_equal:date', 'destination' => 'nullable|string|max:200',
            'narration' => 'nullable|string|max:1000',
            'lines' => 'required|array|min:1|max:200',
            'lines.*.item_id' => ['required', $ex('items'), 'distinct'],
            'lines.*.description' => 'nullable|string|max:300',
            'lines.*.qty' => 'required|numeric|gt:0',
            'lines.*.rate' => 'required|numeric|min:0',
        ], ['lines.*.item_id.distinct' => 'Each item can be on the order once.'], ['party_id' => 'customer']);
        $fy = FinancialYear::findOrFail($this->yearId($r));
        if ($d['date'] < $fy->start_date->toDateString() || $d['date'] > $fy->end_date->toDateString()) {
            throw ValidationException::withMessages(['date' => "Date must be inside the selected fiscal year {$fy->code}."]);
        }
        $d['financial_year_id'] = $fy->id;

        return $d;
    }

    private function fill(SalesOrder $o, array $d): void
    {
        DB::transaction(function () use ($o, $d) {
            $party = Ledger::findOrFail($d['party_id']);
            $o->fill(collect($d)->only(['date', 'branch_id', 'party_id', 'reference', 'delivery_date', 'destination', 'narration'])->all());
            $o->party_name = $party->name;
            $o->party_bin = $party->bin;
            $o->party_address = ($d['party_address'] ?? null) ?: trim($party->address.' '.$party->city);
            if (! $o->exists) {
                $o->financial_year_id = $d['financial_year_id'];
                $o->status = 'draft';
                $o->created_by = auth()->id();
                $last = SalesOrder::where('financial_year_id', $d['financial_year_id'])->lockForUpdate()->max('serial');
                $o->serial = ($last ?? 0) + 1;
                $o->number = sprintf('SO#%06d/%s', $o->serial, FinancialYear::find($d['financial_year_id'])->code);
            }
            $o->save();
            $o->lines()->delete();
            $items = Item::whereIn('id', array_column($d['lines'], 'item_id'))->get()->keyBy('id');
            $t = ['q' => 0, 'v' => 0, 's' => 0, 'vat' => 0];
            foreach (array_values($d['lines']) as $i => $l) {
                $it = $items[$l['item_id']];
                $value = round((float) $l['qty'] * (float) $l['rate'], 2);
                $sd = round($value * (float) $it->sd_rate / 100, 2);
                $vat = round(($value + $sd) * (float) $it->vat_rate / 100, 2);
                $o->lines()->create(['sl' => $i + 1, 'item_id' => $it->id, 'description' => $l['description'] ?? null, 'qty' => $l['qty'], 'rate' => $l['rate'],
                    'sd_rate' => $it->sd_rate, 'vat_rate' => $it->vat_rate, 'value' => $value, 'sd_amount' => $sd, 'vat_amount' => $vat, 'amount' => $value + $sd + $vat]);
                $t['q'] += (float) $l['qty']; $t['v'] += $value; $t['s'] += $sd; $t['vat'] += $vat;
            }
            $o->update(['total_qty' => $t['q'], 'total_value' => $t['v'], 'total_sd' => $t['s'], 'total_vat' => $t['vat'], 'net_amount' => $t['v'] + $t['s'] + $t['vat']]);
        });
    }

    public function store(Request $r)
    {
        $o = new SalesOrder();
        $this->fill($o, $this->validated($r));

        return response()->json($this->show($o->id), 201);
    }

    public function update(Request $r, int $id)
    {
        $o = SalesOrder::findOrFail($id);
        abort_if($o->status !== 'draft', 422, 'Only a draft order can be edited.');
        $this->fill($o, $this->validated($r));

        return $this->show($o->id);
    }

    public function approve(int $id)
    {
        $o = SalesOrder::findOrFail($id);
        abort_if($o->status !== 'draft', 422, 'Only a draft order can be approved.');
        $o->status = 'approved';
        $o->save();

        return $this->show($id);
    }

    /** Close: no more invoices against it (the rest will not be supplied). Reopen with ?reopen=1. */
    public function close(Request $r, int $id)
    {
        $o = SalesOrder::findOrFail($id);
        if ($r->boolean('reopen')) {
            abort_if($o->status !== 'closed', 422, 'Only a closed order can be reopened.');
            $o->status = 'approved';
        } else {
            abort_if($o->status !== 'approved', 422, 'Only an approved order can be closed.');
            $o->status = 'closed';
        }
        $o->save();

        return $this->show($id);
    }

    public function cancel(int $id)
    {
        $o = SalesOrder::findOrFail($id);
        abort_if($o->status === 'cancelled', 422, 'Already cancelled.');
        abort_if($o->invoices()->where('status', '!=', 'cancelled')->exists(), 422, 'Cancel the invoices made from this order first, or close the order.');
        $o->status = 'cancelled';
        $o->save();

        return $this->show($id);
    }
}
