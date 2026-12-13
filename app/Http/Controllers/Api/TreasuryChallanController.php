<?php

namespace App\Http\Controllers\Api;

use App\Models\FinancialYear;
use App\Models\Ledger;
use App\Models\TreasuryChallan;
use App\Models\TreasuryChallanItem;
use App\Models\Voucher;
use App\Services\AccountVoucherService;
use App\Services\VdsService;
use App\Services\VoucherService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** T.R. Form No. 6 - treasury deposit of VAT, SD, VDS and other duties. */
class TreasuryChallanController extends VoucherController
{
    public function defs()
    {
        $out = [];
        foreach (TreasuryChallan::PURPOSES as $k => [$label, $note, $key]) {
            $last = TreasuryChallan::where('purpose', $k)->latest('id')->first();
            $out[] = [
                'value' => $k, 'label' => $label, 'note' => $note,
                'debit_ledger_id' => $last?->debit_ledger_id ?? ($key ? Ledger::where('system_key', $key)->value('id') : null),
                // codes differ by VAT commissionerate: re-use what the user entered last time
                'account_code' => $last?->account_code,
                'bank_ledger_id' => $last?->bank_ledger_id, 'bank_name' => $last?->bank_name,
                'bank_branch' => $last?->bank_branch, 'district' => $last?->district,
            ];
        }

        return $out;
    }

    public function listing(Request $r)
    {
        $q = TreasuryChallan::with(['voucher:id,number,status', 'bankLedger:id,name'])
            ->where('financial_year_id', $this->yearId($r));
        if ($r->filled('purpose')) $q->where('purpose', $r->query('purpose'));
        if ($r->filled('from')) $q->where('date', '>=', $r->query('from'));
        if ($r->filled('to')) $q->where('date', '<=', $r->query('to'));
        if ($s = trim((string) $r->query('q'))) {
            $q->where(fn ($w) => $w->where('number', 'like', "%$s%")->orWhere('challan_no', 'like', "%$s%"));
        }

        return $q->orderByDesc('date')->orderByDesc('serial')->limit(500)->get();
    }

    public function detail(int $id)
    {
        $c = TreasuryChallan::with(['voucher:id,number,status,approved_by', 'voucher.approver:id,name', 'branch', 'company',
            'debitLedger:id,name', 'bankLedger:id,name', 'creator:id,name', 'items'])->findOrFail($id);
        $vds = $c->items->isEmpty() ? [] : VdsService::register('issued', ['ids' => $c->items->pluck('voucher_id')->all()]);

        return $c->toArray() + ['vds' => $vds];
    }

    private function validatedChallan(Request $r, ?TreasuryChallan $old): array
    {
        $cid = $r->user()->company_id;
        $fy = FinancialYear::findOrFail($old?->financial_year_id ?? $this->yearId($r));
        $d = $r->validate([
            'purpose' => ['required', Rule::in(array_keys(TreasuryChallan::PURPOSES))],
            'date' => ['required', 'date', 'after_or_equal:'.$fy->start_date->toDateString(), 'before_or_equal:'.$fy->end_date->toDateString()],
            'period_year' => 'required|integer|between:2019,2100', 'period_month' => 'required|integer|between:1,12',
            'branch_id' => ['required', Rule::exists('branches', 'id')->where('company_id', $cid)],
            'challan_no' => 'nullable|string|max:60',
            'account_code' => 'required|string|max:40',
            'amount' => 'required|numeric|min:0.01',
            'debit_ledger_id' => ['required', Rule::exists('ledgers', 'id')->where('company_id', $cid)],
            'bank_ledger_id' => ['required', Rule::exists('ledgers', 'id')->where('company_id', $cid)],
            'bank_name' => 'nullable|string|max:120', 'bank_branch' => 'nullable|string|max:120', 'district' => 'nullable|string|max:80',
            'depositor' => 'nullable|string|max:150', 'depositor_address' => 'nullable|string|max:300',
            'cheque_no' => 'nullable|string|max:40', 'cheque_date' => 'nullable|date',
            'description' => 'nullable|string|max:300',
            'voucher_ids' => 'nullable|array|max:300', 'voucher_ids.*' => 'integer',
        ]);
        foreach (['challan_no', 'bank_name', 'bank_branch', 'district', 'depositor', 'depositor_address', 'cheque_no', 'cheque_date', 'description'] as $k) {
            $d[$k] ??= null;
        }
        $this->ensureOpen($d['date']);
        if (\Illuminate\Support\Carbon::create($d['period_year'], $d['period_month'], 1)->gt(\Illuminate\Support\Carbon::parse($d['date'])->startOfMonth())) {
            throw ValidationException::withMessages(['period_month' => 'The tax period cannot be after the deposit date.']);
        }
        $bank = Ledger::find($d['bank_ledger_id']);
        if (! in_array($bank->kind, ['cash', 'bank'], true)) {
            throw ValidationException::withMessages(['bank_ledger_id' => 'Choose the cash or bank account the money was paid from.']);
        }
        if (in_array(Ledger::find($d['debit_ledger_id'])->kind, ['cash', 'bank'], true)) {
            throw ValidationException::withMessages(['debit_ledger_id' => 'The debit ledger is the tax liability being paid, not a cash/bank account.']);
        }

        $d['voucher_ids'] = array_values(array_unique($d['voucher_ids'] ?? []));
        $d['vds'] = [];
        if ($d['purpose'] === 'vds') {
            if (! $d['voucher_ids']) {
                throw ValidationException::withMessages(['voucher_ids' => 'Select the VDS deductions this challan deposits.']);
            }
            $rows = VdsService::register('issued', ['ids' => $d['voucher_ids']]);
            foreach ($d['voucher_ids'] as $vid) {
                $row = $rows->firstWhere('voucher_id', $vid);
                if (! $row) throw ValidationException::withMessages(['voucher_ids' => 'A selected voucher has no VDS deduction.']);
                if ($row['status'] !== 'approved') throw ValidationException::withMessages(['voucher_ids' => "{$row['number']} is not approved yet."]);
                if ($row['deposit'] && $row['deposit']['id'] !== $old?->id) {
                    throw ValidationException::withMessages(['voucher_ids' => "VDS of {$row['number']} is already deposited by {$row['deposit']['number']}."]);
                }
                $d['vds'][$vid] = $row['vds'];
            }
            $d['amount'] = round(array_sum($d['vds']), 2);   // the deposit is exactly the VDS deducted
        } elseif ($d['voucher_ids']) {
            throw ValidationException::withMessages(['voucher_ids' => 'Only a VDS challan lists VDS deductions.']);
        }
        $d['financial_year_id'] = $fy->id;

        return $d;
    }

    private function persist(Request $r, ?TreasuryChallan $c, array $d): TreasuryChallan
    {
        return DB::transaction(function () use ($r, $c, $d) {
            $label = TreasuryChallan::PURPOSES[$d['purpose']][0];
            $period = \Illuminate\Support\Carbon::create($d['period_year'], $d['period_month'], 1)->format('F Y');
            $header = [
                'date' => $d['date'], 'branch_id' => $d['branch_id'], 'financial_year_id' => $d['financial_year_id'],
                'reference' => $d['challan_no'] ? 'TR-6 '.$d['challan_no'] : null,
                'narration' => "Treasury deposit (T.R. Form 6) - $label for $period, code {$d['account_code']}".($d['description'] ? '. '.$d['description'] : ''),
                'meta' => array_filter(['cheque_no' => $d['cheque_no'] ?? null, 'cheque_date' => $d['cheque_date'] ?? null,
                    'drawn_on' => $d['bank_name'] ?? null, 'tax_deposit_no' => $d['challan_no'] ?? null, 'tax_deposit_date' => $d['date']]),
            ];
            $lines = [
                ['ledger_id' => $d['debit_ledger_id'], 'debit' => $d['amount'], 'credit' => 0, 'note' => "$label deposit, $period"],
                ['ledger_id' => $d['bank_ledger_id'], 'debit' => 0, 'credit' => $d['amount'], 'note' => $d['cheque_no'] ? 'Cheque '.$d['cheque_no'] : null],
            ];
            $v = AccountVoucherService::save($c?->voucher, Voucher::PAYMENT, $header, $lines, $r->user()->id);

            $fields = collect($d)->except(['voucher_ids', 'vds'])->all();
            if (! $c) {
                $c = new TreasuryChallan($fields);
                $last = TreasuryChallan::where('financial_year_id', $d['financial_year_id'])->lockForUpdate()->max('serial');
                $c->serial = ($last ?? 0) + 1;
                $c->number = sprintf('TR#%06d/%s', $c->serial, FinancialYear::find($d['financial_year_id'])->code);
                $c->voucher_id = $v->id;
                $c->created_by = $r->user()->id;
            } else {
                $c->fill($fields);
            }
            $c->save();
            $c->items()->delete();
            foreach ($d['vds'] as $vid => $amt) {
                $c->items()->create(['voucher_id' => $vid, 'amount' => $amt]);
            }

            return $c;
        });
    }

    public function storeChallan(Request $r)
    {
        $c = $this->persist($r, null, $this->validatedChallan($r, null));

        return response()->json($this->detail($c->id), 201);
    }

    public function updateChallan(Request $r, int $id)
    {
        $c = TreasuryChallan::with('voucher')->findOrFail($id);
        if ($c->voucher->status !== 'draft') {
            return response()->json(['message' => 'Only a draft challan can be edited.'], 422);
        }
        $this->ensureOpen($c->date->toDateString());
        $this->persist($r, $c, $this->validatedChallan($r, $c));

        return $this->detail($c->id);
    }

    public function approveChallan(Request $r, int $id)
    {
        $c = TreasuryChallan::with('voucher')->findOrFail($id);
        $v = $c->voucher;
        if ($v->status !== 'draft') {
            return response()->json(['message' => 'Only a draft challan can be approved.'], 422);
        }
        if (! $c->challan_no) {
            return response()->json(['message' => 'Enter the treasury challan / token number from the bank before approving.'], 422);
        }
        $this->ensureOpen($v->date->toDateString());
        $v->status = 'approved';
        $v->approved_by = $r->user()->id;
        $v->save();

        return $this->detail($c->id);
    }

    public function cancelChallan(Request $r, int $id)
    {
        $c = TreasuryChallan::with('voucher')->findOrFail($id);
        $v = $c->voucher;
        if ($v->status === 'cancelled') {
            return $this->detail($c->id);
        }
        $this->ensureOpen($v->date->toDateString());
        // VDS deposited here and already certified (6.6) must stay deposited
        $certified = \App\Models\VdsCertificateLine::whereIn('voucher_id', $c->items()->pluck('voucher_id'))
            ->whereHas('certificate', fn ($q) => $q->where('status', 'active')->where('direction', 'issued'))->exists();
        if ($certified) {
            return response()->json(['message' => 'Cancel the Mushak-6.6 certificates issued for these VDS deductions first.'], 422);
        }
        DB::transaction(function () use ($v) {
            $v->status = 'cancelled';
            $v->save();
            VoucherService::post($v);
        });

        return $this->detail($c->id);
    }
}
