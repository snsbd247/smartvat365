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

/** Mushak-6.4 contract manufacturing challans: a register document; no stock or ledger effect. */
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
        if ($s = trim((string) $r->query('q'))) $q->where(fn ($w) => $w->where('number', 'like', "%{$s}%")->orWhere('party_name', 'like', "%{$s}%")->orWhere('contract_no', 'like', "%{$s}%"));
        foreach (['direction', 'status'] as $k) if ($r->query($k)) $q->where($k, $r->query($k));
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
            'lines' => 'required|array|min:1|max:200',
            'lines.*.item_id' => ['required', $ex('items')],
            'lines.*.description' => 'nullable|string|max:300',
            'lines.*.qty' => 'required|numeric|gt:0',
            'lines.*.rate' => 'nullable|numeric|min:0',
            'lines.*.remarks' => 'nullable|string|max:200',
        ], [], ['party_id' => 'party']);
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
            $c->party_name = $p->name;
            $c->party_bin = $p->bin;
            $c->party_address = ($d['party_address'] ?? null) ?: trim($p->address.' '.$p->city);
            if (! $c->exists) {
                $c->financial_year_id = $d['financial_year_id'];
                $c->status = 'draft';
                $c->created_by = auth()->id();
                $last = ContractChallan::where('financial_year_id', $d['financial_year_id'])->lockForUpdate()->max('serial');
                $c->serial = ($last ?? 0) + 1;
                $c->number = sprintf('CM#%06d/%s', $c->serial, FinancialYear::find($d['financial_year_id'])->code);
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
