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
 * to their owner) and challans we receive from the other side, plus a statement of each contract. A register: no stock or
 * ledger effect (the goods stay with their owner); the processing charge is billed with a normal sales invoice (Mushak-6.3).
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
        return ContractChallan::with(['lines.item:id,code,name,hs_code,unit_id', 'lines.item.unit:id,name', 'branch', 'creator:id,name'])->findOrFail($id);
    }

    private function validated(Request $r): array
    {
        $cid = auth()->user()->company_id;
        $ex = fn ($t) => Rule::exists($t, 'id')->where('company_id', $cid);
        $d = $r->validate([
            'direction' => 'required|in:'.implode(',', array_keys(ContractChallan::DIRECTIONS)),
            'date' => 'required|date', 'issue_time' => 'nullable|string|max:10',
            'branch_id' => ['required', $ex('branches')],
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
            $c->fill(collect($d)->only(['direction', 'date', 'issue_time', 'branch_id', 'party_id', 'contract_no', 'contract_date', 'vehicle_no', 'note'])->all());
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
     * Statement of contracts: for each party and contract, item-wise quantity and value of inputs and of produced goods
     * that moved each way. As owner: inputs sent and goods received back. As manufacturer: inputs received and goods returned.
     */
    public function statement(Request $r)
    {
        $d = $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date', 'party_id' => 'nullable|integer', 'contract_no' => 'nullable|string|max:100']);
        $rows = ContractChallan::query()->join('contract_challan_lines as l', 'l.contract_challan_id', '=', 'contract_challans.id')
            ->join('items as i', 'i.id', '=', 'l.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->where('contract_challans.status', 'approved')
            ->when($d['from'] ?? null, fn ($q, $v) => $q->where('contract_challans.date', '>=', $v))
            ->when($d['to'] ?? null, fn ($q, $v) => $q->where('contract_challans.date', '<=', $v))
            ->when($d['party_id'] ?? null, fn ($q, $v) => $q->where('contract_challans.party_id', $v))
            ->when($d['contract_no'] ?? null, fn ($q, $v) => $q->where('contract_challans.contract_no', $v))
            ->groupBy('contract_challans.party_id', 'contract_challans.party_name', 'contract_challans.contract_no', 'contract_challans.direction', 'l.item_id', 'i.code', 'i.name', 'u.name')
            ->selectRaw('contract_challans.party_id, contract_challans.party_name, contract_challans.contract_no, contract_challans.direction, l.item_id, i.code, i.name, u.name as unit,
                SUM(l.qty) as qty, SUM(l.value) as value, COUNT(DISTINCT contract_challans.id) as challans, MIN(contract_challans.date) as first_date, MAX(contract_challans.date) as last_date')
            ->get();

        $out = [];
        foreach ($rows as $x) {
            $owner = in_array($x->direction, ContractChallan::AS_OWNER, true);
            $key = $x->party_id.'|'.($x->contract_no ?? '').'|'.($owner ? 'owner' : 'manufacturer');
            $out[$key] ??= ['party_id' => $x->party_id, 'party_name' => $x->party_name, 'contract_no' => $x->contract_no,
                'role' => $owner ? 'owner' : 'manufacturer', 'first_date' => $x->first_date, 'last_date' => $x->last_date, 'inputs' => [], 'outputs' => []];
            $g = &$out[$key];
            $g['first_date'] = min($g['first_date'], $x->first_date);
            $g['last_date'] = max($g['last_date'], $x->last_date);
            $side = in_array($x->direction, ContractChallan::INPUTS, true) ? 'inputs' : 'outputs';
            $g[$side][] = ['item_id' => $x->item_id, 'code' => $x->code, 'name' => $x->name, 'unit' => $x->unit,
                'qty' => round((float) $x->qty, 3), 'value' => round((float) $x->value, 2), 'challans' => (int) $x->challans];
            unset($g);
        }
        $out = array_values($out);
        foreach ($out as &$g) {
            $g['input_qty'] = round(array_sum(array_column($g['inputs'], 'qty')), 3);
            $g['input_value'] = round(array_sum(array_column($g['inputs'], 'value')), 2);
            $g['output_qty'] = round(array_sum(array_column($g['outputs'], 'qty')), 3);
            $g['output_value'] = round(array_sum(array_column($g['outputs'], 'value')), 2);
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
        $c = ContractChallan::findOrFail($id);
        abort_if($c->status !== 'draft', 422, 'Only a draft challan can be approved.');
        $c->status = 'approved';
        $c->save();

        return $this->show($id);
    }

    public function cancel(int $id)
    {
        $c = ContractChallan::findOrFail($id);
        abort_if($c->status === 'cancelled', 422, 'Already cancelled.');
        $c->status = 'cancelled';
        $c->save();

        return $this->show($id);
    }
}
