<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Voucher;

/**
 * Public Mushak-6.3 verification: the QR code on a tax invoice links here with the invoice id and its secret code.
 * No login is needed; only the particulars printed on the invoice itself are shown.
 */
class VerifyController extends Controller
{
    public function invoice(int $id, string $code)
    {
        abort_unless(hash_equals(Voucher::verifyCodeFor($id), $code), 404, 'Invoice not found.');
        $v = Voucher::withoutGlobalScopes()->where('vtype', Voucher::SALES)
            ->with(['lines' => fn ($q) => $q->withoutGlobalScopes(), 'lines.item' => fn ($q) => $q->withoutGlobalScopes(),
                'lines.item.unit' => fn ($q) => $q->withoutGlobalScopes(), 'company', 'branch' => fn ($q) => $q->withoutGlobalScopes()])
            ->findOrFail($id);
        abort_if($v->status === 'draft', 404, 'Invoice not found.');
        $c = $v->company;

        return [
            'status' => $v->status === 'approved' ? 'valid' : 'cancelled',
            'seller' => ['name' => $c->name, 'bin' => $v->branch?->bin ?: $c->bin, 'address' => $v->branch?->address ?: $c->address],
            'number' => $v->number, 'date' => $v->date->toDateString(), 'issue_time' => $v->issue_time,
            'buyer' => ['name' => $v->party_name, 'bin' => $v->party_bin, 'address' => $v->party_address],
            'destination' => $v->destination, 'vehicle_no' => $v->vehicle_no,
            'lines' => $v->lines->map(fn ($l) => ['sl' => $l->sl, 'item' => $l->item?->name, 'unit' => $l->item?->unit?->name, 'qty' => (float) $l->qty,
                'rate' => (float) $l->rate, 'value' => (float) $l->base_amount, 'sd_rate' => (float) $l->sd_rate, 'sd' => (float) $l->sd_amount,
                'vat_rate' => (float) $l->vat_rate, 'vat' => (float) $l->vat_amount, 'total' => (float) $l->net_amount])->values(),
            'total_value' => (float) $v->total_value, 'total_sd' => (float) $v->total_sd, 'total_vat' => (float) $v->total_vat, 'total_amount' => (float) $v->total_amount,
        ];
    }
}
