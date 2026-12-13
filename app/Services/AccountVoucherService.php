<?php

namespace App\Services;

use App\Models\Ledger;
use App\Models\Voucher;
use Illuminate\Support\Facades\DB;

/** Payment / Receipt / Journal / Contra vouchers: free Dr/Cr ledger lines. */
class AccountVoucherService
{
    public static function save(?Voucher $v, string $vtype, array $header, array $lines, int $userId): Voucher
    {
        return DB::transaction(function () use ($v, $vtype, $header, $lines, $userId) {
            $isNew = ! $v;
            $v ??= new Voucher(['vtype' => $vtype]);
            $v->fill($header);
            $v->vtype = $vtype;
            if ($isNew) {
                VoucherService::number($v, $header['financial_year_id']);
                $v->created_by = $userId;
                $v->status = 'draft';
            }

            $total = round(array_sum(array_map(fn ($l) => (float) ($l['debit'] ?? 0), $lines)), 2);
            // "Particulars" shown in ledgers and lists: the main ledgers on the other side of cash/bank
            $names = Ledger::whereIn('id', array_column($lines, 'ledger_id'))->pluck('name', 'id');
            $side = $vtype === Voucher::RECEIPT ? 'credit' : 'debit';
            $main = array_values(array_unique(array_map(fn ($l) => $names[$l['ledger_id']],
                array_filter($lines, fn ($l) => (float) ($l[$side] ?? 0) > 0))));
            $v->party_name = mb_substr(implode(', ', $main), 0, 200) ?: null;
            foreach (['total_qty', 'total_value', 'total_sd', 'total_vat', 'total_rebate', 'less_amount', 'add_amount'] as $k) {
                $v->$k = 0;
            }
            $v->total_amount = $total;
            $v->net_amount = $total;
            $v->save();

            $v->accountLines()->delete();
            foreach (array_values($lines) as $i => $l) {
                $v->accountLines()->create([
                    'sl' => $i + 1, 'ledger_id' => $l['ledger_id'], 'cost_centre_id' => $l['cost_centre_id'] ?? null,
                    'debit' => round((float) ($l['debit'] ?? 0), 2), 'credit' => round((float) ($l['credit'] ?? 0), 2),
                    'against_id' => $l['against_id'] ?? null, 'note' => $l['note'] ?? null,
                ]);
            }
            VoucherService::post($v);

            return $v->fresh(['accountLines.ledger']);
        });
    }
}
