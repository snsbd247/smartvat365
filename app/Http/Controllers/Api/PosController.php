<?php

namespace App\Http\Controllers\Api;

use App\Models\AccountLine;
use App\Models\Ledger;
use App\Models\Voucher;
use App\Services\AccountVoucherService;
use App\Services\VoucherService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Point of sale: a sales invoice (Mushak-6.3) dated now, approved at once, with the money taken in the same step
 * (a receipt against the invoice). The sale goes through the normal sales-invoice validation (stock, batches, prices).
 */
class PosController extends VoucherController
{
    public function sales(Request $r)
    {
        $d = $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date', 'mine' => 'nullable|boolean']);
        $from = $d['from'] ?? now()->toDateString();
        $to = $d['to'] ?? $from;

        return Voucher::where('vtype', Voucher::SALES)->where('is_pos', true)->whereBetween('date', [$from, $to])
            ->when($d['mine'] ?? false, fn ($q) => $q->where('created_by', $r->user()->id))
            ->with('creator:id,name', 'location:id,name')->orderByDesc('id')
            ->get(['id', 'number', 'date', 'issue_time', 'party_name', 'status', 'net_amount', 'total_vat', 'total_sd', 'payment_mode', 'tendered', 'sdc_invoice_no', 'created_by', 'location_id']);
    }

    public function sell(Request $r)
    {
        $cid = $r->user()->company_id;
        $d = $r->validate([
            'branch_id' => 'required|integer', 'location_id' => 'required|integer',
            'party_id' => ['nullable', Rule::exists('ledgers', 'id')->where('company_id', $cid)->where('kind', 'customer')],
            'buyer_name' => 'nullable|string|max:200', 'buyer_bin' => 'nullable|string|max:20', 'buyer_phone' => 'nullable|string|max:50',
            'payment_mode' => 'required|in:cash,bank,credit',
            'pay_ledger_id' => ['required_unless:payment_mode,credit', 'nullable', Rule::exists('ledgers', 'id')->where('company_id', $cid)->whereIn('kind', ['cash', 'bank'])],
            'tendered' => 'nullable|numeric|min:0',
            'sdc_invoice_no' => 'nullable|string|max:60',
            'lines' => 'required|array|min:1',
        ]);
        $walkIn = Ledger::system('walk_in_customer');
        $party = $d['party_id'] ?? $walkIn->id;
        if ($d['payment_mode'] === 'credit' && (int) $party === $walkIn->id) {
            throw ValidationException::withMessages(['party_id' => 'A credit sale needs a named customer.']);
        }
        $sales = Ledger::where('kind', 'sales')->orderByRaw("name = 'Local Sales' desc")->orderBy('id')->value('id');
        $now = now();
        $r->merge([
            'date' => $now->toDateString(), 'issue_time' => $now->format('H:i'), 'party_id' => $party, 'account_ledger_id' => $sales,
            'supply_type' => 'local', 'party_name' => $d['buyer_name'] ?? null, 'party_bin' => $d['buyer_bin'] ?? null,
            'party_address' => $d['buyer_phone'] ?? null, 'narration' => 'POS sale',
        ]);
        $this->ensureOpen($now->toDateString());
        $data = $this->validated($r, Voucher::SALES, $this->yearId($r));
        $lines = $data['lines'];
        unset($data['lines']);

        $v = DB::transaction(function () use ($r, $d, $data, $lines) {
            $v = VoucherService::save(null, Voucher::SALES, $data, $lines, $r->user()->id);
            $net = round((float) $v->net_amount, 2);
            if ($d['payment_mode'] === 'cash' && isset($d['tendered']) && (float) $d['tendered'] < $net) {
                throw ValidationException::withMessages(['tendered' => 'Cash received is less than the bill ('.number_format($net, 2).').']);
            }
            $v->is_pos = true;
            $v->payment_mode = $d['payment_mode'];
            $v->tendered = $d['payment_mode'] === 'cash' ? ($d['tendered'] ?? $net) : $net;
            $v->sdc_invoice_no = $d['sdc_invoice_no'] ?? null;
            $v->status = 'approved';
            $v->approved_by = $r->user()->id;
            $v->save();

            if ($d['payment_mode'] !== 'credit' && $net > 0) {
                $rc = AccountVoucherService::save(null, Voucher::RECEIPT, [
                    'date' => $v->date->toDateString(), 'branch_id' => $v->branch_id, 'financial_year_id' => $v->financial_year_id,
                    'reference' => 'POS '.$v->number, 'narration' => 'POS collection for '.$v->number,
                ], [
                    ['ledger_id' => $d['pay_ledger_id'], 'debit' => $net, 'credit' => 0],
                    ['ledger_id' => $v->party_id, 'debit' => 0, 'credit' => $net, 'against_id' => $v->id],
                ], $r->user()->id);
                $rc->status = 'approved';
                $rc->approved_by = $r->user()->id;
                $rc->save();
            }

            return $v;
        });

        return response()->json($this->receipt($v->id), 201);
    }

    /** Everything the 80 mm receipt prints. */
    public function receipt(int $id)
    {
        $v = Voucher::where('vtype', Voucher::SALES)->where('is_pos', true)
            ->with('lines.item:id,code,name,unit_id', 'lines.item.unit:id,name', 'lines.batch:id,batch_no,expiry_date', 'company', 'branch:id,name,address', 'creator:id,name', 'party:id,name,bin,system_key')
            ->findOrFail($id);
        $paid = AccountLine::where('against_id', $v->id)->whereHas('voucher', fn ($q) => $q->where('vtype', Voucher::RECEIPT)->where('status', '!=', 'cancelled'))
            ->with('voucher:id,number')->get();

        return $v->toArray() + ['receipts' => $paid->map(fn ($l) => ['number' => $l->voucher->number, 'amount' => (float) $l->credit])->values(),
            'change' => $v->payment_mode === 'cash' ? round((float) $v->tendered - (float) $v->net_amount, 2) : 0];
    }

    /** Void a POS sale: its receipt first, then the invoice (normal cancel rules). */
    public function void(Request $r, int $id)
    {
        $v = Voucher::where('vtype', Voucher::SALES)->where('is_pos', true)->findOrFail($id);
        abort_if($v->status === 'cancelled', 422, 'Already void.');
        $this->ensureOpen($v->date->toDateString());

        return DB::transaction(function () use ($r, $v) {
            $receipts = Voucher::where('vtype', Voucher::RECEIPT)->where('status', '!=', 'cancelled')->where('reference', 'POS '.$v->number)->get();
            foreach ($receipts as $rc) {
                $rc->status = 'cancelled';
                $rc->save();
                VoucherService::post($rc);
            }
            $res = $this->cancel($r, 'sales', $v->id);
            if ($res instanceof \Illuminate\Http\JsonResponse && $res->status() >= 400) {
                throw new \Illuminate\Http\Exceptions\HttpResponseException($res);   // rolls the receipts back too
            }

            return $this->receipt($v->id);
        });
    }
}
