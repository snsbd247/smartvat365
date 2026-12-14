<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ContractChallan;
use App\Models\FinancialYear;
use App\Models\Ledger;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Contract manufacturing (Mushak-6.4): challans we issue (inputs sent to a contract manufacturer, produced goods returned
 * to their owner, unused inputs returned) and challans we receive from the other side, plus a statement of each contract.
 * With a store (location) an approved challan moves stock there; no ledger effect. Finished goods go out on Mushak-6.3.
 */
class ContractChallanController extends Controller
{
    private function yearId(Request $r): int
    {
        $id = (int) $r->session()->get('year_id');

        return $id && FinancialYear::whereKey($id)->exists() ? $id
            : FinancialYear::orderByDesc('is_active')->orderByDesc('start_date')->value('id');
    }

    public function index(Request $r)
    {
        $q = ContractChallan::where('financial_year_id', $this->yearId($r));
        if ($s = trim((string) $r->query('q'))) $q->where(fn ($w) => $w->where('number', 'like', "%{$s}%")->orWhere('party_name', 'like', "%{$s}%")->orWhere('contract_no', 'like', "%{$s}%")->orWhere('party_challan_no', 'like', "%{$s}%"));
        foreach (['direction', 'status', 'party_id'] as $k) if ($r->query($k)) $q->where($k, $r->query($k));
        if ($r->query('from')) $q->where('date', '>=', $r->query('from'));
        if ($r->query('to')) $q->where('date', '<=', $r->query('to'));

        return $q->orderByDesc('date')->orderByDesc('serial')->limit(500)->get();
    }

    public function show(int $id)
    {
        return ContractChallan::with(['lines.item:id,code,name,hs_code,unit_id', 'lines.item.unit:id,name', 'branch', 'location:id,name', 'creator:id,name'])->findOrFail($id);
    }

    private function validated(Request $r): array
    {
        $cid = auth()->user()->company_id;
        $ex = fn ($t) => Rule::exists($t, 'id')->where('company_id', $cid);
        $d = $r->validate([
            'direction' => 'required|in:'.implode(',', array_keys(ContractChallan::DIRECTIONS)),
            'date' => 'required|date', 'issue_time' => 'nullable|string|max:10',
            'branch_id' => ['required', $ex('branches')],
            'location_id' => ['nullable', $ex('locations')],
            'party_id' => ['required', Rule::exists('ledgers', 'id')->where('company_id', $cid)->whereIn('kind', ['supplier', 'customer'])],
            'party_address' => 'nullable|string|max:300',
            'contract_no' => 'nullable|string|max:100', 'contract_date' => 'nullable|date',
            'vehicle_no' => 'nullable|string|max:100', 'note' => 'nullable|string|max:500',
            'party_challan_no' => ['nullable', 'string', 'max:60', Rule::requiredIf(fn () => in_array($r->input('direction'), ContractChallan::RECEIVED, true))],
            'party_challan_date' => 'nullable|date',
            'lines' => 'required|array|min:1|max:200',
            'lines.*.item_id' => ['required', $ex('items')],
            'lines.*.description' => 'nullable|string|max:300',
            'lines.*.qty' => 'required|numeric|gt:0',
            'lines.*.rate' => 'nullable|numeric|min:0',
            'lines.*.remarks' => 'nullable|string|max:200',
        ], [], ['party_id' => 'party', 'party_challan_no' => "party's challan no"]);
        $fy = FinancialYear::findOrFail($this->yearId($r));
        if ($d['date'] < $fy->start_date->toDateString() || $d['date'] > $fy->end_date->toDateString()) {
            throw ValidationException::withMessages(['date' => "Date must be inside the selected fiscal year {$fy->code}."]);
        }
        $d['financial_year_id'] = $fy->id;

        return $d;
    }

    private function fill(ContractChallan $c, array $d): void
    {
        DB::transaction(function () use ($c, $d) {
            $p = Ledger::findOrFail($d['party_id']);
            $c->fill(collect($d)->only(['direction', 'date', 'issue_time', 'branch_id', 'location_id', 'party_id', 'contract_no', 'contract_date', 'vehicle_no', 'note'])->all());
            $received = in_array($d['direction'], ContractChallan::RECEIVED, true);
            $c->party_challan_no = $received ? $d['party_challan_no'] : null;
            $c->party_challan_date = $received ? ($d['party_challan_date'] ?? null) : null;
            $c->party_name = $p->name;
            $c->party_bin = $p->bin;
            $c->party_address = ($d['party_address'] ?? null) ?: trim($p->address.' '.$p->city);
            if (! $c->exists) {
                $c->financial_year_id = $d['financial_year_id'];
                $c->status = 'draft';
                $c->created_by = auth()->id();
                $last = ContractChallan::where('financial_year_id', $d['financial_year_id'])->lockForUpdate()->max('serial');
                $c->serial = ($last ?? 0) + 1;
            }
            if (! $c->number || $c->isDirty('direction')) {
                // issued challans are numbered CM#, received ones are our own register number CR#
                $c->number = sprintf('%s#%06d/%s', $received ? 'CR' : 'CM', $c->serial, FinancialYear::find($c->financial_year_id)->code);
            }
            $c->save();
            $c->lines()->delete();
            $tq = $tv = 0;
            foreach (array_values($d['lines']) as $i => $l) {
                $value = round((float) $l['qty'] * (float) ($l['rate'] ?? 0), 2);
                $c->lines()->create(['sl' => $i + 1, 'item_id' => $l['item_id'], 'description' => $l['description'] ?? null, 'qty' => $l['qty'],
                    'rate' => $l['rate'] ?? 0, 'value' => $value, 'remarks' => $l['remarks'] ?? null]);
                $tq += (float) $l['qty']; $tv += $value;
            }
            $c->update(['total_qty' => $tq, 'total_value' => $tv]);
        });
    }

    /**
     * Inputs of an owner held by us as contract manufacturer, item by item: received from the owner (Mushak-6.4),
     * consumed by productions done for that owner, unused inputs returned (Mushak-6.4) and the balance still with us.
     * Approved documents only; $contractNo null = every contract of the party.
     */
    public static function materialBalance(int $partyId, ?string $contractNo = null, ?string $from = null, ?string $to = null, ?int $exceptChallan = null): array
    {
        $cn = fn ($q, $col) => $contractNo === null ? $q : ($contractNo === '' ? $q->where(fn ($w) => $w->whereNull($col)->orWhere($col, '')) : $q->where($col, $contractNo));
        $period = fn ($q, $col) => $q->when($from, fn ($q) => $q->where($col, '>=', $from))->when($to, fn ($q) => $q->where($col, '<=', $to));

        $moved = $period($cn(DB::table('contract_challan_lines as l')->join('contract_challans as c', 'c.id', '=', 'l.contract_challan_id')
            ->where('c.company_id', auth()->user()->company_id)->where('c.status', 'approved')->where('c.party_id', $partyId)
            ->whereIn('c.direction', ['receive', 'return_inputs'])->when($exceptChallan, fn ($q) => $q->where('c.id', '!=', $exceptChallan)), 'c.contract_no'), 'c.date')
            ->groupBy('l.item_id')
            ->selectRaw("l.item_id, SUM(CASE WHEN c.direction = 'receive' THEN l.qty ELSE 0 END) received,
                SUM(CASE WHEN c.direction = 'return_inputs' THEN l.qty ELSE 0 END) returned,
                SUM(CASE WHEN c.direction = 'receive' THEN l.value ELSE 0 END) value")->get()->keyBy('item_id');
        $used = $period($cn(DB::table('production_lines as l')->join('productions as p', 'p.id', '=', 'l.production_id')
            ->where('p.company_id', auth()->user()->company_id)->where('p.status', 'approved')->where('p.contract_party_id', $partyId), 'p.contract_no'), 'p.date')
            ->groupBy('l.item_id')->selectRaw('l.item_id, SUM(l.qty) q')->pluck('q', 'item_id');

        $ids = $moved->keys()->merge($used->keys())->unique()->values();
        $items = \App\Models\Item::with('unit:id,name')->whereIn('id', $ids)->get()->keyBy('id');

        return $ids->map(function ($id) use ($moved, $used, $items) {
            $m = $moved[$id] ?? null;
            $rec = (float) ($m->received ?? 0);
            $ret = (float) ($m->returned ?? 0);
            $con = (float) ($used[$id] ?? 0);
            $i = $items[$id];

            return ['item_id' => (int) $id, 'code' => $i->code, 'name' => $i->name, 'unit' => $i->unit?->name,
                'received' => round($rec, 3), 'consumed' => round($con, 3), 'returned' => round($ret, 3),
                'balance' => round($rec - $con - $ret, 3), 'rate' => $rec > 0 ? round((float) ($m->value ?? 0) / $rec, 2) : 0];
        })->sortBy('name')->values()->all();
    }

    /** Unused inputs of one owner / contract still with us: fills the "unused inputs returned" challan. */
    public function balance(Request $r)
    {
        $d = $r->validate(['party_id' => 'required|integer', 'contract_no' => 'nullable|string|max:100', 'except' => 'nullable|integer']);
        Ledger::findOrFail($d['party_id']);

        return ['rows' => self::materialBalance((int) $d['party_id'], $d['contract_no'] ?? '', null, null, $d['except'] ?? null)];
    }

    /**
     * Statement of contracts by party and contract. As contract manufacturer: inputs received, consumed in production,
     * unused inputs returned and the balance with us, the goods produced, and produced goods returned under Mushak-6.4.
     * As owner: inputs sent out and produced goods received back. Approved documents only.
     */
    public function statement(Request $r)
    {
        $d = $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date', 'party_id' => 'nullable|integer', 'contract_no' => 'nullable|string|max:100']);
        $from = $d['from'] ?? null;
        $to = $d['to'] ?? null;
        $rows = ContractChallan::query()->join('contract_challan_lines as l', 'l.contract_challan_id', '=', 'contract_challans.id')
            ->join('items as i', 'i.id', '=', 'l.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->where('contract_challans.status', 'approved')
            ->when($from, fn ($q, $v) => $q->where('contract_challans.date', '>=', $v))
            ->when($to, fn ($q, $v) => $q->where('contract_challans.date', '<=', $v))
            ->when($d['party_id'] ?? null, fn ($q, $v) => $q->where('contract_challans.party_id', $v))
            ->when($d['contract_no'] ?? null, fn ($q, $v) => $q->where('contract_challans.contract_no', $v))
            ->groupBy('contract_challans.party_id', 'contract_challans.party_name', 'contract_challans.contract_no', 'contract_challans.direction', 'l.item_id', 'i.code', 'i.name', 'u.name')
            ->selectRaw('contract_challans.party_id, contract_challans.party_name, contract_challans.contract_no, contract_challans.direction, l.item_id, i.code, i.name, u.name as unit,
                SUM(l.qty) as qty, SUM(l.value) as value, MIN(contract_challans.date) as first_date, MAX(contract_challans.date) as last_date')
            ->get();

        // productions done for an owner also open a contract (goods made, inputs consumed)
        $prods = \App\Models\Production::query()->join('items as i', 'i.id', '=', 'productions.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->join('ledgers as pt', 'pt.id', '=', 'productions.contract_party_id')
            ->where('productions.status', 'approved')->whereNotNull('productions.contract_party_id')
            ->when($from, fn ($q, $v) => $q->where('productions.date', '>=', $v))
            ->when($to, fn ($q, $v) => $q->where('productions.date', '<=', $v))
            ->when($d['party_id'] ?? null, fn ($q, $v) => $q->where('productions.contract_party_id', $v))
            ->when($d['contract_no'] ?? null, fn ($q, $v) => $q->where('productions.contract_no', $v))
            ->groupBy('productions.contract_party_id', 'pt.name', 'productions.contract_no', 'productions.item_id', 'i.code', 'i.name', 'u.name')
            ->selectRaw('productions.contract_party_id as party_id, pt.name as party_name, productions.contract_no, productions.item_id, i.code, i.name, u.name as unit,
                SUM(productions.qty) as qty, MIN(productions.date) as first_date, MAX(productions.date) as last_date')->get();

        $out = [];
        $group = function ($partyId, $partyName, $contractNo, bool $owner, $first, $last) use (&$out) {
            $key = $partyId.'|'.($contractNo ?? '').'|'.($owner ? 'owner' : 'manufacturer');
            $out[$key] ??= ['party_id' => (int) $partyId, 'party_name' => $partyName, 'contract_no' => $contractNo ?: null,
                'role' => $owner ? 'owner' : 'manufacturer', 'first_date' => $first, 'last_date' => $last,
                'inputs' => [], 'outputs' => [], 'produced' => [], 'materials' => []];
            $out[$key]['first_date'] = min($out[$key]['first_date'], $first);
            $out[$key]['last_date'] = max($out[$key]['last_date'], $last);

            return $key;
        };
        foreach ($rows as $x) {
            $owner = in_array($x->direction, ContractChallan::AS_OWNER, true);
            $key = $group($x->party_id, $x->party_name, $x->contract_no, $owner, $x->first_date, $x->last_date);
            $side = in_array($x->direction, ContractChallan::INPUTS, true) ? 'inputs' : 'outputs';
            $out[$key][$side][] = ['direction' => $x->direction, 'item_id' => $x->item_id, 'code' => $x->code, 'name' => $x->name, 'unit' => $x->unit,
                'qty' => round((float) $x->qty, 3), 'value' => round((float) $x->value, 2)];
        }
        foreach ($prods as $x) {
            $key = $group($x->party_id, $x->party_name, $x->contract_no, false, $x->first_date, $x->last_date);
            $out[$key]['produced'][] = ['item_id' => $x->item_id, 'code' => $x->code, 'name' => $x->name, 'unit' => $x->unit, 'qty' => round((float) $x->qty, 3)];
        }
        $out = array_values($out);
        foreach ($out as &$g) {
            if ($g['role'] === 'manufacturer') {
                $g['materials'] = self::materialBalance($g['party_id'], (string) $g['contract_no'], $from, $to);
            }
            $sum = fn ($list, $dir = null) => round(array_sum(array_column(array_filter($list, fn ($x) => ! $dir || $x['direction'] === $dir), 'qty')), 3);
            $g['input_qty'] = $sum($g['inputs'], $g['role'] === 'owner' ? 'send' : 'receive');
            $g['input_value'] = round(array_sum(array_column($g['inputs'], 'value')), 2);
            $g['output_qty'] = $sum($g['outputs']);
            $g['output_value'] = round(array_sum(array_column($g['outputs'], 'value')), 2);
            $g['produced_qty'] = $sum($g['produced']);
            $g['balance_qty'] = round(array_sum(array_column($g['materials'], 'balance')), 3);
        }
        unset($g);
        usort($out, fn ($a, $b) => [$a['party_name'], (string) $a['contract_no']] <=> [$b['party_name'], (string) $b['contract_no']]);

        return ['rows' => $out, 'directions' => ContractChallan::DIRECTIONS];
    }

    public function store(Request $r)
    {
        $c = new ContractChallan();
        $this->fill($c, $this->validated($r));

        return response()->json($this->show($c->id), 201);
    }

    public function update(Request $r, int $id)
    {
        $c = ContractChallan::findOrFail($id);
        abort_if($c->status !== 'draft', 422, 'Only a draft challan can be edited.');
        $this->fill($c, $this->validated($r));

        return $this->show($id);
    }

    public function approve(int $id)
    {
        $c = ContractChallan::with('lines.item', 'location')->findOrFail($id);
        abort_if($c->status !== 'draft', 422, 'Only a draft challan can be approved.');
        // goods going out of a store must be there on the challan date
        if ($c->location_id && ContractChallan::STOCK_SIGN[$c->direction] < 0) {
            foreach ($c->lines->groupBy('item_id') as $lines) {
                $item = $lines->first()->item;
                $need = (float) $lines->sum('qty');
                $have = $item->stockBalance($c->date->toDateString(), $c->location_id);
                abort_if($have + 0.0005 < $need, 422, sprintf('Not enough %s at %s on %s: %s available, %s needed.', $item->name, $c->location->name,
                    $c->date->format('d/m/Y'), rtrim(rtrim(number_format($have, 3, '.', ''), '0'), '.'), rtrim(rtrim(number_format($need, 3, '.', ''), '0'), '.')));
            }
        }
        // unused inputs cannot be returned beyond what is still held for this owner and contract
        if ($c->direction === 'return_inputs') {
            $bal = collect(self::materialBalance($c->party_id, (string) $c->contract_no))->keyBy('item_id');
            foreach ($c->lines->groupBy('item_id') as $iid => $lines) {
                $left = (float) ($bal[$iid]['balance'] ?? 0);
                abort_if($left + 0.0005 < (float) $lines->sum('qty'), 422, sprintf('%s: only %s of %s\'s inputs are left unused under this contract.',
                    $lines->first()->item->name, rtrim(rtrim(number_format($left, 3, '.', ''), '0'), '.'), $c->party_name));
            }
        }
        $c->status = 'approved';
        $c->save();

        return $this->show($id);
    }

    public function cancel(int $id)
    {
        $c = ContractChallan::with('lines.item')->findOrFail($id);
        abort_if($c->status === 'cancelled', 422, 'Already cancelled.');
        // goods that came into a store cannot be taken back out of the books once they have been used or moved
        if ($c->status === 'approved' && $c->location_id && ContractChallan::STOCK_SIGN[$c->direction] > 0) {
            foreach ($c->lines->groupBy('item_id') as $lines) {
                $item = $lines->first()->item;
                abort_if($item->stockBalance(null, $c->location_id) + 0.0005 < (float) $lines->sum('qty'), 422,
                    "Cannot cancel: {$item->name} received with this challan has already been used or moved.");
            }
        }
        $c->status = 'cancelled';
        $c->save();

        return $this->show($id);
    }
}
