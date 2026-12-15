<?php

namespace App\Services;

use App\Models\TreasuryChallanItem;
use App\Models\VdsCertificateLine;
use App\Models\Voucher;
use Illuminate\Support\Collection;

/**
 * VDS register: every VDS line in payment / receipt / journal vouchers.
 *  issued   - we deducted VAT from a supplier (credit to VDS Payable): must be deposited (TR-6) and certified (6.6)
 *  received - a customer deducted VAT from us (debit to VDS Receivable): we collect their 6.6
 */
class VdsService
{
    public const SIDES = [
        'issued' => ['key' => 'vds_payable', 'side' => 'credit', 'party' => 'supplier', 'partySide' => 'debit'],
        'received' => ['key' => 'vds_receivable', 'side' => 'debit', 'party' => 'customer', 'partySide' => 'credit'],
    ];

    public static function register(string $direction, array $f = []): Collection
    {
        $c = self::SIDES[$direction];
        $q = Voucher::whereIn('vtype', [Voucher::PAYMENT, Voucher::RECEIPT, Voucher::JOURNAL])
            ->where('status', '!=', 'cancelled')
            ->whereHas('accountLines', fn ($l) => $l->where($c['side'], '>', 0)->whereHas('ledger', fn ($x) => $x->where('system_key', $c['key'])))
            ->with(['accountLines.ledger:id,name,kind,bin,address,system_key', 'accountLines.against:id,vtype,number,date,supplier_challan_no,supplier_challan_date,total_value,total_sd,total_vat,net_amount'])
            ->orderBy('date')->orderBy('id');
        if (! empty($f['from'])) $q->where('date', '>=', $f['from']);
        if (! empty($f['to'])) $q->where('date', '<=', $f['to']);
        if (! empty($f['ids'])) $q->whereIn('id', $f['ids']);
        $vouchers = $q->get();
        $ids = $vouchers->pluck('id');

        $deposits = TreasuryChallanItem::whereIn('voucher_id', $ids)
            ->whereHas('challan', fn ($x) => $x->active())->with('challan:id,account_code,number,challan_no,date,voucher_id')->get()->keyBy('voucher_id');
        $certs = VdsCertificateLine::whereIn('voucher_id', $ids)
            ->whereHas('certificate', fn ($x) => $x->where('status', 'active')->where('direction', $direction))
            ->with('certificate:id,number,date')->get()->keyBy('voucher_id');

        $rows = $vouchers->map(function (Voucher $v) use ($c, $deposits, $certs) {
            $vds = $v->accountLines->filter(fn ($l) => $l->ledger->system_key === $c['key'] && (float) $l->{$c['side']} > 0)->sum($c['side']);
            $p = $v->accountLines->first(fn ($l) => $l->ledger->kind === $c['party'] && (float) $l->{$c['partySide']} > 0);
            $bill = $p?->against;
            $d = $deposits[$v->id] ?? null;
            $ce = $certs[$v->id] ?? null;
            // the other side of the payment: cash / bank paid out (issued) or received (received)
            $cash = $v->accountLines->first(fn ($l) => $l->ledger->system_key !== $c['key'] && $l->ledger_id !== $p?->ledger_id
                && (float) $l->{$c['side']} > 0);

            return [
                'voucher_id' => $v->id, 'vtype' => $v->vtype, 'number' => $v->number, 'date' => $v->date->toDateString(), 'status' => $v->status,
                'party_id' => $p?->ledger_id, 'party_name' => $p?->ledger->name, 'party_bin' => $p?->ledger->bin, 'party_address' => $p?->ledger->address,
                'paid' => $p ? round((float) $p->{$c['partySide']}, 2) : null,
                'bill_id' => $bill?->id, 'bill_no' => $bill?->number, 'bill_date' => $bill?->date?->toDateString(),
                'bill_value' => $bill ? round((float) $bill->total_value + (float) $bill->total_sd, 2) : null,
                'bill_vat' => $bill ? round((float) $bill->total_vat, 2) : null,
                'bill_challan_no' => $bill?->supplier_challan_no, 'bill_challan_date' => $bill?->supplier_challan_date?->toDateString(),
                'credit_ledger' => $cash?->ledger->name, 'credit_amount' => $cash ? round((float) $cash->{$c['side']}, 2) : null,
                'cheque_no' => $v->meta['cheque_no'] ?? null, 'cheque_date' => $v->meta['cheque_date'] ?? null,
                'vds' => round((float) $vds, 2),
                'deposit' => $d ? ['id' => $d->challan->id, 'number' => $d->challan->number, 'challan_no' => $d->challan->challan_no,
                    'date' => $d->challan->date->toDateString(), 'status' => $d->challan->status, 'account_code' => $d->challan->account_code] : null,
                'certificate' => $ce ? ['id' => $ce->certificate->id, 'number' => $ce->certificate->number, 'date' => $ce->certificate->date->toDateString()] : null,
            ];
        });
        if (! empty($f['party_id'])) $rows = $rows->where('party_id', (int) $f['party_id']);

        return $rows->values();
    }
}
