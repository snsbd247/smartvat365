<?php

namespace App\Services;

use App\Models\FinancialYear;
use App\Models\Item;
use App\Models\Ledger;
use App\Models\LedgerEntry;
use App\Models\Voucher;
use Illuminate\Support\Facades\DB;

class VoucherService
{
    private static function r2($v): float
    {
        return round((float) $v + 0.0, 2);
    }

    /**
     * Bangladesh VAT on one line: SD is charged on the value,
     * VAT is charged on (value + SD).
     */
    public static function calcLine(array $l, bool $purchaseSide, bool $import = false): array
    {
        if ($import) {
            return self::calcImportLine($l);
        }
        $amount = self::r2($l['qty'] * $l['rate']);
        $base = self::r2($amount - ($l['discount_amount'] ?? 0));
        $sd = self::r2($base * ($l['sd_rate'] ?? 0) / 100);
        $vat = self::r2(($base + $sd) * ($l['vat_rate'] ?? 0) / 100);
        $rebatable = (bool) ($l['rebatable'] ?? true);

        return array_merge($l, [
            'amount' => $amount,
            'base_amount' => $base,
            'sd_amount' => $sd,
            'vat_amount' => $vat,
            'rebatable' => $rebatable,
            'rebate_amount' => ($purchaseSide && $rebatable) ? $vat : 0,
            'net_amount' => self::r2($base + $sd + $vat),
        ]);
    }

    /**
     * Import duties on assessable value (AV): CD and RD on AV; SD on AV+CD+RD;
     * VAT and AT on AV+CD+RD+SD; AIT on AV.
     */
    public static function calcImportLine(array $l): array
    {
        $amount = self::r2($l['qty'] * $l['rate']);
        $av = self::r2($amount - ($l['discount_amount'] ?? 0));
        $pct = fn ($k) => (float) ($l[$k] ?? 0) / 100;
        $cd = self::r2($av * $pct('cd_rate'));
        $rd = self::r2($av * $pct('rd_rate'));
        $sd = self::r2(($av + $cd + $rd) * $pct('sd_rate'));
        $vatBase = $av + $cd + $rd + $sd;
        $vat = self::r2($vatBase * $pct('vat_rate'));
        $at = self::r2($vatBase * $pct('at_rate'));
        $ait = self::r2($av * $pct('ait_rate'));
        $rebatable = (bool) ($l['rebatable'] ?? true);

        return array_merge($l, [
            'amount' => $amount, 'base_amount' => $av,
            'cd_amount' => $cd, 'rd_amount' => $rd, 'sd_amount' => $sd, 'vat_amount' => $vat,
            'at_amount' => $at, 'ait_amount' => $ait,
            'rebatable' => $rebatable, 'rebate_amount' => $rebatable ? $vat : 0,
            'net_amount' => self::r2($vatBase + $vat + $at + $ait),
        ]);
    }

    /** Next serial and number for a voucher type in a fiscal year. */
    public static function number(Voucher $v, int $yearId): void
    {
        $fy = FinancialYear::findOrFail($yearId);
        $last = Voucher::where('financial_year_id', $fy->id)->where('vtype', $v->vtype)->lockForUpdate()->max('serial');
        $v->serial = ($last ?? 0) + 1;
        $v->number = sprintf('%s#%06d/%s', Voucher::TYPES[$v->vtype]['prefix'], $v->serial, $fy->code);
    }

    /** Create or update a voucher with its lines, then rebuild its ledger entries. */
    public static function save(?Voucher $v, string $vtype, array $header, array $lines, int $userId): Voucher
    {
        return DB::transaction(function () use ($v, $vtype, $header, $lines, $userId) {
            $cfg = Voucher::TYPES[$vtype];
            $isNew = ! $v;
            $v ??= new Voucher(['vtype' => $vtype]);
            $v->fill($header);
            $v->vtype = $vtype;

            $party = Ledger::findOrFail($header['party_id']);
            // name/address/BIN printed on the challan: what the user typed, else the ledger's
            $v->party_name = ($header['party_name'] ?? null) ?: $party->name;
            $v->party_address = ($header['party_address'] ?? null) ?: trim($party->address.' '.$party->city);
            $v->party_bin = ($header['party_bin'] ?? null) ?: $party->bin;
            $v->party_nid = ($header['party_nid'] ?? null) ?: $party->nid;

            if ($isNew) {
                self::number($v, $header['financial_year_id']);
                $v->created_by = $userId;
                $v->status = 'draft';
            }

            $purchaseSide = $v->isPurchaseSide();
            $calc = [];
            foreach (array_values($lines) as $i => $l) {
                $item = Item::findOrFail($l['item_id']);
                $import = ! empty($cfg['import']) || ($vtype === Voucher::DEBIT_NOTE && ($header['supply_type'] ?? $v->supply_type) === 'import');
                $row = self::calcLine($l, $purchaseSide, $import);
                $row['sl'] = $i + 1;
                $row['batch_id'] = $l['batch_id'] ?? null;
                $row['description'] = $l['description'] ?? $item->description;
                $row['stock_qty'] = $item->item_type === 'service' ? 0 : $l['qty'] * $cfg['stock'];
                $calc[] = $row;
            }

            $sum = fn ($k) => self::r2(array_sum(array_column($calc, $k)));
            $v->total_qty = array_sum(array_column($calc, 'qty'));
            $v->total_value = $sum('base_amount');
            $v->total_sd = $sum('sd_amount');
            $v->total_vat = $sum('vat_amount');
            $v->total_rebate = $sum('rebate_amount');
            foreach (['cd', 'rd', 'ait', 'at'] as $k) {
                $v->{"total_{$k}"} = $sum("{$k}_amount");
            }
            $v->total_amount = $sum('net_amount');
            $v->less_amount = $header['less_amount'] ?? 0;
            $v->add_amount = $header['add_amount'] ?? 0;
            $v->net_amount = self::r2($v->total_amount - $v->less_amount + $v->add_amount);
            $v->save();

            $v->lines()->delete();
            $keep = ['sl', 'item_id', 'description', 'qty', 'rate', 'amount', 'discount_amount', 'base_amount',
                'cd_rate', 'cd_amount', 'rd_rate', 'rd_amount', 'ait_rate', 'ait_amount', 'at_rate', 'at_amount',
                'sd_rate', 'sd_amount', 'vat_rate', 'vat_amount', 'rebatable', 'rebate_amount', 'net_amount', 'stock_qty', 'batch_id'];
            foreach ($calc as $row) {
                $v->lines()->create(array_intersect_key($row, array_flip($keep)));
            }

            self::post($v);

            return $v->fresh(['lines.item.unit', 'party']);
        });
    }

    /** Rebuild the double-entry lines for a voucher. Debits always equal credits. */
    public static function post(Voucher $v): void
    {
        $v->entries()->delete();
        if ($v->status === 'cancelled') {
            return;
        }
        $vatOut = Ledger::system('vat_output');
        $vatIn = Ledger::system('vat_input');
        $sdPay = Ledger::system('sd_payable');
        $adj = (float) $v->add_amount - (float) $v->less_amount;
        $rows = []; // [ledger_id, debit, credit]

        switch ($v->vtype) {
            case Voucher::SALES:
                $rows = [
                    [$v->party_id, $v->net_amount, 0],
                    [$v->account_ledger_id, 0, $v->total_value + $adj],
                    [$sdPay->id, 0, $v->total_sd],
                    [$vatOut->id, 0, $v->total_vat],
                ];
                break;
            case Voucher::CREDIT_NOTE: // sales return
                $rows = [
                    [$v->party_id, 0, $v->net_amount],
                    [$v->account_ledger_id, $v->total_value + $adj, 0],
                    [$sdPay->id, $v->total_sd, 0],
                    [$vatOut->id, $v->total_vat, 0],
                ];
                break;
            case Voucher::PURCHASE:
                $cost = $v->total_amount - $v->total_rebate + $adj;
                $rows = [
                    [$v->account_ledger_id, $cost, 0],
                    [$vatIn->id, $v->total_rebate, 0],
                    [$v->party_id, 0, $v->net_amount],
                ];
                break;
            case Voucher::IMPORT:
                // supplier is owed the assessable value; duties and taxes are owed to whoever paid customs
                $duties = $v->total_cd + $v->total_rd + $v->total_sd + $v->total_vat + $v->total_at + $v->total_ait;
                $cost = $v->total_value + $v->total_cd + $v->total_rd + $v->total_sd + ($v->total_vat - $v->total_rebate) + $adj;
                $rows = [
                    [$v->account_ledger_id, $cost, 0],
                    [$vatIn->id, $v->total_rebate, 0],
                    [Ledger::system('at_paid')->id, $v->total_at, 0],
                    [Ledger::system('ait_paid')->id, $v->total_ait, 0],
                    [$v->party_id, 0, $v->total_value + $adj],
                    [$v->duty_ledger_id ?: Ledger::system('customs_payable')->id, 0, $duties],
                ];
                break;
            case Voucher::PAYMENT:
            case Voucher::RECEIPT:
            case Voucher::JOURNAL:
            case Voucher::CONTRA:
                $rows = $v->accountLines()->get()->map(fn ($l) => [$l->ledger_id, (float) $l->debit, (float) $l->credit, $l->cost_centre_id])->all();
                break;
            case Voucher::DEBIT_NOTE: // purchase return
                if ($v->supply_type === 'import') {
                    // goods go back abroad: the supplier owes back the assessable value; the input VAT credit is
                    // reversed; CD/RD/SD/VAT paid at customs are not refunded here, so they become an expense.
                    // AT and AIT stay as advance taxes.
                    $cost = $v->total_value + $v->total_cd + $v->total_rd + $v->total_sd + ($v->total_vat - $v->total_rebate) + $adj;
                    $rows = [
                        [$v->party_id, $v->total_value + $adj, 0],
                        [Ledger::system('import_duty_loss')->id, $v->total_cd + $v->total_rd + $v->total_sd + $v->total_vat, 0],
                        [$v->account_ledger_id, 0, $cost],
                        [$vatIn->id, 0, $v->total_rebate],
                    ];
                    break;
                }
                $cost = $v->total_amount - $v->total_rebate + $adj;
                $rows = [
                    [$v->party_id, $v->net_amount, 0],
                    [$v->account_ledger_id, 0, $cost],
                    [$vatIn->id, 0, $v->total_rebate],
                ];
                break;
        }

        foreach ($rows as $row) {
            [$ledgerId, $dr, $cr] = $row;
            if (round($dr, 2) == 0 && round($cr, 2) == 0) {
                continue;
            }
            // cost centre: per line on account vouchers; on goods vouchers the header one, on the sales / purchase ledger
            $centre = array_key_exists(3, $row) ? $row[3] : ((int) $ledgerId === (int) $v->account_ledger_id ? $v->cost_centre_id : null);
            LedgerEntry::create([
                'voucher_id' => $v->id, 'company_id' => $v->company_id, 'date' => $v->date,
                'ledger_id' => $ledgerId, 'cost_centre_id' => $centre, 'debit' => self::r2($dr), 'credit' => self::r2($cr),
            ]);
        }
    }
}
