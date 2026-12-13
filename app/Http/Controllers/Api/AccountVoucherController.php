<?php

namespace App\Http\Controllers\Api;

use App\Models\AccountLine;
use App\Models\FinancialYear;
use App\Models\Ledger;
use App\Models\Voucher;
use App\Services\AccountVoucherService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Payment, Receipt, Journal and Contra vouchers. List / approve / cancel come from VoucherController. */
class AccountVoucherController extends VoucherController
{
    public const SLUGS = [
        'payment' => Voucher::PAYMENT,
        'receipt' => Voucher::RECEIPT,
        'journal' => Voucher::JOURNAL,
        'contra' => Voucher::CONTRA,
    ];

    public function show(string $slug, int $id)
    {
        return Voucher::where('vtype', $this->type($slug))
            ->with(['accountLines.ledger:id,name,kind', 'accountLines.against:id,vtype,number,date,net_amount',
                'branch', 'creator:id,name', 'approver:id,name', 'company', 'financialYear'])
            ->findOrFail($id);
    }

    private function validatedAccounts(Request $r, string $vtype, int $yearId): array
    {
        $cid = $r->user()->company_id;
        $fy = FinancialYear::findOrFail($yearId);
        $data = $r->validate([
            'date' => ['required', 'date', 'after_or_equal:'.$fy->start_date->toDateString(), 'before_or_equal:'.$fy->end_date->toDateString()],
            'branch_id' => ['required', Rule::exists('branches', 'id')->where('company_id', $cid)],
            'reference' => 'nullable|string|max:100', 'narration' => 'nullable|string|max:2000',
            'meta' => 'nullable|array',
            'meta.cheque_no' => 'nullable|string|max:40', 'meta.cheque_date' => 'nullable|date', 'meta.drawn_on' => 'nullable|string|max:120',
            'meta.vds_certificate_no' => 'nullable|string|max:60', 'meta.vds_certificate_date' => 'nullable|date',
            'meta.tax_deposit_no' => 'nullable|string|max:60', 'meta.tax_deposit_date' => 'nullable|date',
            'lines' => 'required|array|min:2|max:200',
            'lines.*.ledger_id' => ['required', Rule::exists('ledgers', 'id')->where('company_id', $cid)],
            'lines.*.debit' => 'nullable|numeric|min:0', 'lines.*.credit' => 'nullable|numeric|min:0',
            'lines.*.against_id' => ['nullable', Rule::exists('vouchers', 'id')->where('company_id', $cid)],
            'lines.*.note' => 'nullable|string|max:300',
            'lines.*.cost_centre_id' => ['nullable', Rule::exists('cost_centres', 'id')->where('company_id', $cid)],
        ]);
        $data['financial_year_id'] = $yearId;
        $data['meta'] = array_filter($data['meta'] ?? [], fn ($x) => $x !== null && $x !== '');
        $this->ensureOpen($data['date']);

        $ledgers = Ledger::whereIn('id', array_column($data['lines'], 'ledger_id'))->get()->keyBy('id');
        $dr = $cr = 0;
        $cashDr = $cashCr = $otherDr = $otherCr = 0;
        foreach ($data['lines'] as $i => &$l) {
            $l['debit'] = round((float) ($l['debit'] ?? 0), 2);
            $l['credit'] = round((float) ($l['credit'] ?? 0), 2);
            if (($l['debit'] > 0) === ($l['credit'] > 0)) {
                throw ValidationException::withMessages(['lines' => 'Line '.($i + 1).': enter either a debit or a credit amount.']);
            }
            $cash = in_array($ledgers[$l['ledger_id']]->kind, ['cash', 'bank'], true);
            $l['debit'] > 0 ? ($cash ? $cashDr++ : $otherDr++) : ($cash ? $cashCr++ : $otherCr++);
            $dr += $l['debit'];
            $cr += $l['credit'];

            if (! empty($l['against_id'])) {
                $bill = Voucher::find($l['against_id']);
                if (! in_array($bill->vtype, Voucher::BILLS, true) || (int) $bill->party_id !== (int) $l['ledger_id'] || $bill->status === 'cancelled') {
                    throw ValidationException::withMessages(['lines' => 'Line '.($i + 1).': the bill reference does not belong to this ledger.']);
                }
            }
        }
        unset($l);
        if (round($dr, 2) != round($cr, 2) || $dr <= 0) {
            throw ValidationException::withMessages(['lines' => 'Total debit ('.number_format($dr, 2).') must equal total credit ('.number_format($cr, 2).').']);
        }
        $msg = match ($vtype) {
            Voucher::PAYMENT => (! $cashCr || $cashDr) ? 'A payment needs a cash/bank ledger on the credit side only. Use Contra for cash/bank transfers.' : null,
            Voucher::RECEIPT => (! $cashDr || $cashCr) ? 'A receipt needs a cash/bank ledger on the debit side only. Use Contra for cash/bank transfers.' : null,
            Voucher::CONTRA => ($otherDr || $otherCr) ? 'A contra voucher can only use cash and bank ledgers.' : null,
            Voucher::JOURNAL => ($cashDr || $cashCr) ? 'A journal cannot use cash/bank ledgers. Use Payment, Receipt or Contra.' : null,
        };
        if ($msg) {
            throw ValidationException::withMessages(['lines' => $msg]);
        }

        return $data;
    }

    public function store(Request $r, string $slug)
    {
        $vtype = $this->type($slug);
        $data = $this->validatedAccounts($r, $vtype, $this->yearId($r));
        $lines = $data['lines'];
        unset($data['lines']);

        return response()->json(AccountVoucherService::save(null, $vtype, $data, $lines, $r->user()->id), 201);
    }

    public function update(Request $r, string $slug, int $id)
    {
        $vtype = $this->type($slug);
        $v = Voucher::where('vtype', $vtype)->findOrFail($id);
        if ($v->status !== 'draft') {
            return response()->json(['message' => 'Only draft vouchers can be edited.'], 422);
        }
        if (\App\Models\TreasuryChallan::where('voucher_id', $v->id)->exists()) {
            return response()->json(['message' => 'This voucher belongs to a treasury challan (TR-6). Edit it from the Treasury Challan screen.'], 422);
        }
        $this->ensureOpen($v->date->toDateString());
        $data = $this->validatedAccounts($r, $vtype, $v->financial_year_id);
        $lines = $data['lines'];
        unset($data['lines'], $data['financial_year_id']);

        return AccountVoucherService::save($v, $vtype, $data, $lines, $r->user()->id);
    }

    /** Open bills of a party with what is already paid / received against each (bill-wise reference). */
    public function partyBills(Request $r)
    {
        $id = (int) $r->validate(['ledger_id' => 'required|integer'])['ledger_id'];
        $bills = Voucher::whereIn('vtype', Voucher::BILLS)->where('party_id', $id)->where('status', '!=', 'cancelled')
            ->orderBy('date')->get(['id', 'vtype', 'number', 'date', 'net_amount', 'total_value', 'supply_type', 'add_amount', 'less_amount']);
        $settled = AccountLine::query()->join('vouchers as v', 'v.id', '=', 'account_lines.voucher_id')
            ->where('v.status', '!=', 'cancelled')->whereIn('account_lines.against_id', $bills->pluck('id'))
            ->when($r->query('except'), fn ($q, $x) => $q->where('v.id', '!=', $x))
            ->groupBy('account_lines.against_id')
            ->selectRaw('account_lines.against_id, SUM(account_lines.debit) dr, SUM(account_lines.credit) cr')->get()->keyBy('against_id');

        return $bills->map(function ($b) use ($settled) {
            // amount owed on an import bill is the supplier's part (assessable value), not the duties
            $amount = $b->vtype === Voucher::IMPORT ? (float) $b->total_value
                : ($b->vtype === Voucher::DEBIT_NOTE && $b->supply_type === 'import'
                    ? (float) $b->total_value + (float) $b->add_amount - (float) $b->less_amount : (float) $b->net_amount);
            $s = $settled[$b->id] ?? null;
            $paid = $s ? (in_array($b->vtype, [Voucher::SALES, Voucher::DEBIT_NOTE], true) ? $s->cr - $s->dr : $s->dr - $s->cr) : 0;

            return ['id' => $b->id, 'vtype' => $b->vtype, 'number' => $b->number, 'date' => $b->date->toDateString(),
                'amount' => round($amount, 2), 'settled' => round((float) $paid, 2), 'due' => round($amount - $paid, 2)];
        })->values();
    }
}
