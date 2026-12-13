<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialYear;
use App\Models\Ledger;
use App\Models\VatReturn;
use App\Models\VdsRefund;
use App\Models\Voucher;
use App\Services\AccountVoucherService;
use App\Services\VdsService;
use App\Services\VoucherService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class VdsRefundController extends Controller
{
    public function index(Request $r)
    {
        $d = $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date', 'direction' => 'nullable|in:issued,received']);

        return VdsRefund::with('party:id,name,bin', 'source:id,vtype,number,date', 'voucher:id,number')
            ->when($d['direction'] ?? null, fn ($q, $x) => $q->where('direction', $x))
            ->when($d['from'] ?? null, fn ($q, $x) => $q->where('date', '>=', $x))
            ->when($d['to'] ?? null, fn ($q, $x) => $q->where('date', '<=', $x))
            ->orderByDesc('date')->orderByDesc('id')->get();
    }

    /** VDS deductions that can still be refunded: issued ones must already be deposited (TR-6). */
    public function sources(Request $r)
    {
        $dir = $r->validate(['direction' => 'required|in:issued,received'])['direction'];

        return VdsService::register($dir)->filter(fn ($x) => $x['status'] === 'approved' && ($dir === 'received' || $x['deposit']))
            ->map(fn ($x) => $x + ['refunded' => $ref = VdsRefund::refunded($x['voucher_id']), 'refundable' => round($x['vds'] - $ref, 2)])
            ->filter(fn ($x) => $x['refundable'] > 0)->values();
    }

    public function store(Request $r)
    {
        $d = $r->validate([
            'date' => 'required|date', 'direction' => 'required|in:issued,received',
            'source_voucher_id' => 'required|integer', 'amount' => 'required|numeric|gt:0', 'reason' => 'required|string|max:300',
        ]);
        if (VatReturn::isLocked($d['date'])) throw ValidationException::withMessages(['date' => 'The VAT return for that month is submitted, so the month is locked.']);
        $fy = FinancialYear::where('start_date', '<=', $d['date'])->where('end_date', '>=', $d['date'])->first();
        if (! $fy) throw ValidationException::withMessages(['date' => 'No fiscal year covers this date.']);

        $src = VdsService::register($d['direction'], ['ids' => [$d['source_voucher_id']]])->first();
        if (! $src || $src['status'] !== 'approved' || ! $src['party_id']) {
            throw ValidationException::withMessages(['source_voucher_id' => 'Pick an approved VDS deduction with a '.($d['direction'] === 'issued' ? 'supplier' : 'customer').'.']);
        }
        if ($d['direction'] === 'issued' && ! $src['deposit']) {
            throw ValidationException::withMessages(['source_voucher_id' => 'This VDS is not deposited yet. Correct or cancel the payment voucher instead of refunding it.']);
        }
        if ($d['date'] < $src['date']) throw ValidationException::withMessages(['date' => 'The refund cannot be dated before the deduction ('.date('d/m/Y', strtotime($src['date'])).').']);
        $left = round($src['vds'] - VdsRefund::refunded($src['voucher_id']), 2);
        if ($d['amount'] > $left) throw ValidationException::withMessages(['amount' => 'At most '.number_format($left, 2).' of this VDS is left to refund.']);

        $refund = DB::transaction(function () use ($r, $d, $fy, $src) {
            $issued = $d['direction'] === 'issued';
            $vds = Ledger::system($issued ? 'vds_payable' : 'vds_receivable')->id;
            $lines = $issued
                ? [['ledger_id' => $vds, 'debit' => $d['amount'], 'credit' => 0, 'note' => 'Excess VDS refunded'],
                    ['ledger_id' => $src['party_id'], 'debit' => 0, 'credit' => $d['amount'], 'against_id' => $src['bill_id'], 'note' => 'VDS refund due to supplier']]
                : [['ledger_id' => $src['party_id'], 'debit' => $d['amount'], 'credit' => 0, 'against_id' => $src['bill_id'], 'note' => 'VDS refund due from customer'],
                    ['ledger_id' => $vds, 'debit' => 0, 'credit' => $d['amount'], 'note' => 'Excess VDS reversed']];
            $branch = Voucher::find($src['voucher_id'])->branch_id;
            $v = AccountVoucherService::save(null, Voucher::JOURNAL, [
                'date' => $d['date'], 'branch_id' => $branch, 'financial_year_id' => $fy->id,
                'reference' => 'VDS refund of '.$src['number'], 'narration' => "VDS refund on {$src['number']}: {$d['reason']}",
            ], $lines, $r->user()->id);
            $v->status = 'approved';
            $v->approved_by = $r->user()->id;
            $v->save();

            $x = new VdsRefund($d + ['party_id' => $src['party_id']]);
            $x->financial_year_id = $fy->id;
            $x->serial = (VdsRefund::where('financial_year_id', $fy->id)->lockForUpdate()->max('serial') ?? 0) + 1;
            $x->number = sprintf('VR#%06d/%s', $x->serial, $fy->code);
            $x->voucher_id = $v->id;
            $x->status = 'active';
            $x->created_by = $r->user()->id;
            $x->save();

            return $x;
        });

        return response()->json($refund->load('party:id,name,bin', 'source:id,vtype,number,date', 'voucher:id,number'), 201);
    }

    public function cancel(int $id)
    {
        $x = VdsRefund::with('voucher')->findOrFail($id);
        abort_if($x->status !== 'active', 422, 'Already cancelled.');
        abort_if(VatReturn::isLocked($x->date->toDateString()), 422, 'The VAT return for that month is submitted, so the month is locked.');
        DB::transaction(function () use ($x) {
            if ($x->voucher) {
                $x->voucher->status = 'cancelled';
                $x->voucher->save();
                VoucherService::post($x->voucher);
            }
            $x->status = 'cancelled';
            $x->save();
        });

        return $x->fresh(['party:id,name,bin', 'source:id,vtype,number,date', 'voucher:id,number']);
    }
}
