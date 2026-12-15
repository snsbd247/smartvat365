<?php

namespace App\Services;

use App\Models\VatReturn;
use App\Models\Voucher;
use App\Models\VoucherLine;
use Illuminate\Support\Carbon;

/**
 * Mushak-9.1 monthly VAT return: note definitions, classification of the month's
 * approved vouchers into notes 1-33, and the net-tax formulas (notes 34-68).
 */
class Mushak91
{
    /** Columns: value, sd, vat, amount.  src: auto (from vouchers) | manual | formula | challan */
    public const PARTS = [
        3 => 'Supply - Output Tax',
        4 => 'Purchase - Input Tax',
        5 => 'Increasing Adjustments (VAT)',
        6 => 'Decreasing Adjustments (VAT)',
        7 => 'Net Tax Calculation',
        8 => 'Adjustment for Old Account Current Balance',
        9 => 'Accounts Code wise Payment Schedule (Treasury Deposit)',
        10 => 'Closing Balance',
    ];

    public const NOTES = [
        1 => [3, 'Zero Rated Goods/Service - Direct Export', ['value', 'sd', 'vat'], 'auto'],
        2 => [3, 'Zero Rated Goods/Service - Deemed Export', ['value', 'sd', 'vat'], 'auto'],
        3 => [3, 'Exempted Goods/Service', ['value', 'sd', 'vat'], 'auto'],
        4 => [3, 'Standard Rated Goods/Service', ['value', 'sd', 'vat'], 'auto'],
        5 => [3, 'Goods Based on MRP', ['value', 'sd', 'vat'], 'auto'],
        6 => [3, 'Goods/Service Based on Specific VAT', ['value', 'sd', 'vat'], 'auto'],
        7 => [3, 'Goods/Service Other than Standard Rate', ['value', 'sd', 'vat'], 'auto'],
        8 => [3, 'Retail/Wholesale/Trade Based Supply', ['value', 'sd', 'vat'], 'auto'],
        9 => [3, 'Total Sales Value & Total Payable Taxes', ['value', 'sd', 'vat'], 'formula'],

        10 => [4, 'Zero Rated Goods/Service - Local Purchase', ['value', 'vat'], 'auto'],
        11 => [4, 'Zero Rated Goods/Service - Import', ['value', 'vat'], 'auto'],
        12 => [4, 'Exempted Goods/Service - Local Purchase', ['value', 'vat'], 'auto'],
        13 => [4, 'Exempted Goods/Service - Import', ['value', 'vat'], 'auto'],
        14 => [4, 'Standard Rated Goods/Service - Local Purchase', ['value', 'vat'], 'auto'],
        15 => [4, 'Standard Rated Goods/Service - Import', ['value', 'vat'], 'auto'],
        16 => [4, 'Goods/Service Other than Standard Rate - Local Purchase', ['value', 'vat'], 'auto'],
        17 => [4, 'Goods/Service Other than Standard Rate - Import', ['value', 'vat'], 'auto'],
        18 => [4, 'Goods/Service Based on Specific VAT - Local Purchase', ['value', 'vat'], 'auto'],
        19 => [4, 'Goods/Service Not Admissible for Credit (Local Purchase) - From Turnover Tax Units', ['value', 'vat'], 'auto'],
        20 => [4, 'Goods/Service Not Admissible for Credit (Local Purchase) - From Unregistered Entities', ['value', 'vat'], 'auto'],
        21 => [4, 'Goods/Service Not Admissible for Credit (Taxpayers who sell only Exempted/Specific VAT and Goods/Service Other than Standard Rate/Credits not taken within stipulated time) - Local Purchase', ['value', 'vat'], 'auto'],
        22 => [4, 'Goods/Service Not Admissible for Credit (Taxpayers who sell only Exempted/Specific VAT and Goods/Service Other than Standard Rate/Credits not taken within stipulated time) - Import', ['value', 'vat'], 'auto'],
        23 => [4, 'Total Input Tax Credit', ['value', 'vat'], 'formula'],

        24 => [5, 'Due to VAT Deducted at Source by the supply receiver', ['amount'], 'auto'],
        25 => [5, 'Payment Not Made Through Banking Channel', ['amount'], 'manual'],
        26 => [5, 'Issuance of Debit Note', ['amount'], 'auto'],
        27 => [5, 'Any Other Adjustments (please specify below)', ['amount'], 'manual'],
        28 => [5, 'Total Increasing Adjustment', ['amount'], 'formula'],

        29 => [6, 'Due to VAT Deducted at Source from the supplies delivered', ['amount'], 'auto'],
        30 => [6, 'Advance Tax Paid at Import Stage', ['amount'], 'auto'],
        31 => [6, 'Issuance of Credit Note', ['amount'], 'auto'],
        32 => [6, 'Any Other Adjustments (please specify below)', ['amount'], 'manual'],
        33 => [6, 'Total Decreasing Adjustment', ['amount'], 'formula'],

        34 => [7, 'Net Payable VAT for the Tax Period (Section-45) (9C-23B+28-33)', ['amount'], 'formula'],
        35 => [7, 'Net Payable VAT for the Tax Period after Adjustment with Closing Balance and balance of form 18.6 [34-(52+56)]', ['amount'], 'formula'],
        36 => [7, 'Net Payable Supplementary Duty for the Tax Period (Before adjustment with Closing Balance) [9B+38-(39+40)]', ['amount'], 'formula'],
        37 => [7, 'Net Payable Supplementary Duty for the Tax Period after adjustment with Closing Balance and balance of form 18.6 [36-(53+57)]', ['amount'], 'formula'],
        38 => [7, 'Decreasing Adjustment of Supplementary Duty', ['amount'], 'manual'],
        39 => [7, 'Increasing Adjustment of Supplementary Duty', ['amount'], 'auto'],
        40 => [7, 'Supplementary Duty Paid on Inputs Against Exports', ['amount'], 'manual'],
        41 => [7, 'Interest on Overdue VAT (Based on note 35)', ['amount'], 'manual'],
        42 => [7, 'Interest on Overdue SD (Based on note 37)', ['amount'], 'manual'],
        43 => [7, 'Fine/Penalty for Non-submission of Return', ['amount'], 'manual'],
        44 => [7, 'Other Fine/Penalty/Interest', ['amount'], 'manual'],
        45 => [7, 'Payable Excise Duty', ['amount'], 'manual'],
        46 => [7, 'Payable Development Surcharge', ['amount'], 'manual'],
        47 => [7, 'Payable ICT Development Surcharge', ['amount'], 'manual'],
        48 => [7, 'Payable Health Care Surcharge', ['amount'], 'manual'],
        49 => [7, 'Payable Environmental Protection Surcharge', ['amount'], 'manual'],
        50 => [7, 'Net payable VAT for treasury deposit (35+41+43+44)', ['amount'], 'formula'],
        51 => [7, 'Net payable SD for treasury deposit (37+42)', ['amount'], 'formula'],

        52 => [7, 'Closing Balance of Last Tax Period (VAT)', ['amount'], 'manual'],
        53 => [7, 'Closing Balance of Last Tax Period (SD)', ['amount'], 'manual'],
        54 => [8, 'Remaining Balance (VAT) From Mushak-18.6, [Rule 118(5)]', ['amount'], 'manual'],
        55 => [8, 'Remaining Balance (SD) From Mushak-18.6, [Rule 118(5)]', ['amount'], 'manual'],
        56 => [8, 'Decreasing Adjustment for Note 54 (up to 30% of Note 34)', ['amount'], 'manual'],
        57 => [8, 'Decreasing Adjustment for Note 55 (up to 30% of Note 36)', ['amount'], 'manual'],

        58 => [9, 'VAT Deposit for the Current Tax Period', ['amount'], 'challan'],
        59 => [9, 'SD Deposit for the Current Tax Period', ['amount'], 'challan'],
        60 => [9, 'Excise Duty', ['amount'], 'challan'],
        61 => [9, 'Development Surcharge', ['amount'], 'challan'],
        62 => [9, 'ICT Development Surcharge', ['amount'], 'challan'],
        63 => [9, 'Health Care Surcharge', ['amount'], 'challan'],
        64 => [9, 'Environmental Protection Surcharge', ['amount'], 'challan'],

        65 => [10, 'Closing Balance (VAT) [58-(50+67)+The refund amount not approved]', ['amount'], 'formula'],
        66 => [10, 'Closing Balance (SD) [59-(51+68)+The refund amount not approved]', ['amount'], 'formula'],
        67 => [10, 'Requested Amount for Refund (VAT)', ['amount'], 'manual'],
        68 => [10, 'Requested Amount for Refund (SD)', ['amount'], 'manual'],
    ];

    public const VAT_TYPES = ['standard', 'exempt', 'zero', 'mrp', 'specific', 'trade'];

    public static function defs(): array
    {
        $notes = [];
        foreach (self::NOTES as $no => [$part, $label, $cols, $src]) {
            $notes[] = compact('no', 'part', 'label', 'cols', 'src');
        }

        return ['parts' => self::PARTS, 'notes' => $notes];
    }

    public static function period(int $year, int $month): array
    {
        $s = Carbon::create($year, $month, 1);

        return [$s->toDateString(), $s->copy()->endOfMonth()->toDateString()];
    }

    private static function r2($v): float
    {
        return round((float) $v + 0.0, 2);
    }

    /** All approved voucher lines of the month with the fields needed for classification. */
    private static function lines(int $year, int $month)
    {
        [$from, $to] = self::period($year, $month);

        return VoucherLine::query()
            ->join('vouchers as v', 'v.id', '=', 'voucher_lines.voucher_id')
            ->join('items as i', 'i.id', '=', 'voucher_lines.item_id')
            ->leftJoin('ledgers as p', 'p.id', '=', 'v.party_id')
            ->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->where('v.company_id', auth()->user()->company_id)
            ->where('v.status', 'approved')
            ->whereBetween('v.date', [$from, $to])
            ->orderBy('v.date')->orderBy('v.number')->orderBy('voucher_lines.sl')
            ->get([
                'v.id as voucher_id', 'v.vtype', 'v.supply_type', 'v.number', 'v.date', 'v.party_name', 'v.party_bin',
                'p.party_type', 'i.code', 'i.name as item_name', 'i.vat_type',
                'voucher_lines.base_amount', 'voucher_lines.sd_amount', 'voucher_lines.vat_amount',
                'voucher_lines.vat_rate', 'voucher_lines.rebate_amount',
                'voucher_lines.cd_amount', 'voucher_lines.rd_amount', 'voucher_lines.at_amount',
                'voucher_lines.item_id', 'voucher_lines.qty', 'voucher_lines.description as line_description', 'i.description as item_description', 'i.hs_code', 'u.name as unit',
                'v.supplier_challan_no', 'v.supplier_challan_date', 'v.meta',
            ]);
    }

    /** Which note a voucher line belongs to (null = none). */
    public static function noteOf($l): ?int
    {
        $vat = (float) $l->vat_amount;
        $rate = (float) $l->vat_rate;
        $type = $l->vat_type ?: 'standard';

        if ($l->vtype === Voucher::SALES) {
            if ($l->supply_type === 'export' || ($l->party_type === 'export' && $l->supply_type !== 'deemed_export')) return 1;
            if ($l->supply_type === 'deemed_export' || $type === 'zero') return 2;
            if ($type === 'exempt' || $vat == 0.0) return 3;

            return match ($type) {
                'mrp' => 5, 'specific' => 6, 'trade' => 8,
                default => abs($rate - 15) < 0.001 ? 4 : 7,
            };
        }
        if ($l->vtype === Voucher::PURCHASE || $l->vtype === Voucher::IMPORT) {
            $import = $l->vtype === Voucher::IMPORT || $l->supply_type === 'import' || $l->party_type === 'export';
            if ($type === 'zero') return $import ? 11 : 10;
            if ($type === 'exempt' || $vat == 0.0) return $import ? 13 : 12;
            if ((float) $l->rebate_amount > 0) {
                if ($type === 'specific' && ! $import) return 18;

                return abs($rate - 15) < 0.001 ? ($import ? 15 : 14) : ($import ? 17 : 16);
            }
            if (! $import && $l->party_type === 'enlisted') return 19;
            if (! $import && ($l->party_type === 'unregistered' || ! $l->party_bin)) return 20;

            return $import ? 22 : 21;
        }
        if ($l->vtype === Voucher::DEBIT_NOTE) return 26;
        if ($l->vtype === Voucher::CREDIT_NOTE) return 31;

        return null;
    }

    /** Amounts a line adds to its note. */
    private static function amounts($l, int $note): array
    {
        $base = (float) $l->base_amount;
        $sd = (float) $l->sd_amount;
        $vat = (float) $l->vat_amount;
        // purchase value for the return: assessable value + CD + RD + SD (CD/RD are 0 on local purchases)
        $pv = $base + (float) $l->cd_amount + (float) $l->rd_amount + $sd;

        return match (true) {
            $note <= 8 => ['value' => $base, 'sd' => $sd, 'vat' => $vat],
            $note >= 14 && $note <= 18 => ['value' => $pv, 'vat' => (float) $l->rebate_amount],
            $note <= 22 => ['value' => $pv, 'vat' => $vat],
            $note === 26 => ['amount' => (float) $l->rebate_amount],   // input credit given back on purchase return
            $note === 31 => ['amount' => $vat, 'sd' => $sd],            // output VAT reduced on sales return
            default => [],
        };
    }

    /** Sub-form rows (voucher lines) behind one note. */
    /** Approved ledger postings of the month on a system ledger (VDS). */
    private static function ledgerRows(int $year, int $month, string $key, string $side)
    {
        [$from, $to] = self::period($year, $month);

        return \App\Models\LedgerEntry::query()
            ->join('vouchers as v', 'v.id', '=', 'ledger_entries.voucher_id')
            ->join('ledgers as l', 'l.id', '=', 'ledger_entries.ledger_id')
            ->where('v.company_id', auth()->user()->company_id)->where('v.status', 'approved')
            ->where('l.system_key', $key)->where("ledger_entries.$side", '>', 0)
            ->whereBetween('v.date', [$from, $to])->orderBy('v.date')
            ->get(['v.id as voucher_id', 'v.vtype', 'v.number', 'v.date', 'v.party_name', 'v.party_bin', "ledger_entries.$side as amount"]);
    }

    /** TR-6 challans deposited for this tax period (part 9, notes 58-64). */
    public static function treasuryRows(int $year, int $month): array
    {
        $rows = [];
        $q = \App\Models\TreasuryChallan::active()->with('voucher:id,status')
            ->where('period_year', $year)->where('period_month', $month)->orderBy('date')->orderBy('id')->get();
        foreach ($q as $c) {
            $note = \App\Models\TreasuryChallan::PURPOSES[$c->purpose][1] ?? null;
            if (! $note) continue;
            $rows[] = ['note' => $note, 'challan_no' => $c->challan_no, 'date' => $c->date->toDateString(),
                'bank' => $c->bank_name, 'branch' => $c->bank_branch, 'account_code' => $c->account_code,
                'amount' => (float) $c->amount, 'source' => 'tr6', 'tr_id' => $c->id, 'tr_number' => $c->number, 'status' => $c->status];
        }

        return $rows;
    }

    /** TR-6 deposit and Mushak-6.6 certificate of each VDS voucher, keyed by voucher id. */
    private static function vdsInfo(string $direction, $voucherIds): array
    {
        if (! count($voucherIds)) return [];

        return VdsService::register($direction, ['ids' => collect($voucherIds)->unique()->values()->all()])->keyBy('voucher_id')->all();
    }

    /**
     * The sub-forms filed with a return, for every note that has entries. Goods and services are one row per item and VAT rate,
     * VDS one row per bill, advance tax one row per Bill of Entry, deposits one row per treasury challan.
     * matches = the rows still add up to the figure in the return.
     */
    public static function subforms(int $year, int $month, array $notes, array $challans): array
    {
        $out = [];
        $add = function (int $no, array $rows, string $key) use (&$out, $notes) {
            if (! $rows) return;
            $col = isset($notes[$no]['vat']) ? 'vat' : 'amount';
            $same = abs(array_sum(array_column($rows, $key)) - (float) ($notes[$no][$col] ?? 0)) < 0.05
                && (! isset($notes[$no]['value']) || abs(array_sum(array_column($rows, 'value')) - (float) $notes[$no]['value']) < 0.05);
            $out[] = ['note' => $no, 'label' => self::NOTES[$no][1], 'matches' => $same, 'rows' => $rows];
        };

        $lines = self::lines($year, $month);
        $group = $at = [];
        foreach ($lines as $l) {
            $no = self::noteOf($l);
            if ($no && $no <= 22) {
                $a = self::amounts($l, $no);
                $k = $l->item_id.'|'.(float) $l->vat_rate;
                $group[$no][$k] ??= ['description' => $l->item_description ?: $l->line_description, 'hs_code' => $l->hs_code, 'item' => $l->item_name, 'unit' => $l->unit,
                    'qty' => 0.0, 'value' => 0.0, 'sd' => 0.0, 'vat' => 0.0];
                $group[$no][$k]['qty'] += (float) $l->qty;
                $group[$no][$k]['value'] += $a['value'];
                $group[$no][$k]['sd'] += (float) $l->sd_amount;
                $group[$no][$k]['vat'] += $a['vat'];
            }
            if ($l->vtype === Voucher::IMPORT && (float) $l->at_amount > 0) {
                $meta = is_string($l->meta) ? json_decode($l->meta, true) : (array) $l->meta;
                $at[$l->voucher_id] ??= ['bill_no' => $l->supplier_challan_no ?: $l->number,
                    'bill_date' => Carbon::parse($l->supplier_challan_date ?: $l->date)->toDateString(), 'custom_house' => $meta['custom_house'] ?? null, 'vat' => 0.0];
                $at[$l->voucher_id]['vat'] += (float) $l->at_amount;
            }
        }
        foreach (array_keys(self::NOTES) as $no) {
            if ($no <= 22) $add($no, array_values($group[$no] ?? []), 'vat');
            elseif ($no === 30) $add($no, array_values($at), 'vat');
            elseif (in_array($no, [24, 26, 29, 31], true)) $add($no, self::subform($year, $month, $no, $lines), 'vat');
            elseif ($no >= 58 && $no <= 64) {
                $rows = array_values(array_filter($challans, fn ($c) => (int) ($c['note'] ?? 0) === $no));
                $add($no, array_map(fn ($c) => ['challan_no' => $c['challan_no'] ?? null, 'bank' => $c['bank'] ?? null, 'branch' => $c['branch'] ?? null, 'date' => $c['date'] ?? null,
                    'account_code' => $c['account_code'] ?? null, 'amount' => (float) $c['amount']], $rows), 'amount');
            }
        }

        return $out;
    }

    public static function subform(int $year, int $month, int $note, $lines = null): array
    {
        $rows = [];
        if ($note === 24 || $note === 29) {
            $entries = self::ledgerRows($year, $month, $note === 24 ? 'vds_payable' : 'vds_receivable', $note === 24 ? 'credit' : 'debit');
            $info = self::vdsInfo($note === 24 ? 'issued' : 'received', $entries->pluck('voucher_id'));
            foreach ($entries as $e) {
                $x = $info[$e->voucher_id] ?? null;
                $rows[] = ['voucher_id' => $e->voucher_id, 'vtype' => $e->vtype, 'number' => $e->number,
                    'date' => Carbon::parse($e->date)->toDateString(), 'party' => $x['party_name'] ?? $e->party_name, 'bin' => $x['party_bin'] ?? $e->party_bin,
                    'item' => $x && $x['bill_no'] ? 'VDS on '.$x['bill_no'] : 'VDS',
                    'value' => $x['bill_value'] ?? null, 'sd' => null, 'vat' => (float) $e->amount,
                    'certificate' => $x['certificate'] ?? null, 'deposit' => $x['deposit'] ?? null,
                    'address' => $x['party_address'] ?? null, 'account_code' => $x['deposit']['account_code'] ?? null,
                    'bill_no' => $x['bill_challan_no'] ?? $x['bill_no'] ?? null, 'bill_date' => $x['bill_challan_date'] ?? $x['bill_date'] ?? null,
                    'remarks' => isset($x['certificate']['number']) ? '6.6: '.$x['certificate']['number'] : null];
            }

            return $rows;
        }
        foreach ($lines ?? self::lines($year, $month) as $l) {
            $n = self::noteOf($l);
            if ($note === 30 && $l->vtype === Voucher::IMPORT && (float) $l->at_amount > 0) {
                $rows[] = ['voucher_id' => $l->voucher_id, 'vtype' => $l->vtype, 'number' => $l->number,
                    'date' => Carbon::parse($l->date)->toDateString(), 'party' => $l->party_name, 'bin' => $l->party_bin,
                    'item' => $l->code.' - '.$l->item_name, 'value' => null, 'sd' => null, 'vat' => (float) $l->at_amount];
            }
            if ($n === $note || ($note === 39 && $n === 31)) {
                $a = self::amounts($l, $n);
                $rows[] = [
                    'voucher_id' => $l->voucher_id, 'vtype' => $l->vtype, 'number' => $l->number,
                    'date' => Carbon::parse($l->date)->toDateString(), 'party' => $l->party_name, 'bin' => $l->party_bin,
                    'item' => $l->code.' - '.$l->item_name,
                    'value' => $a['value'] ?? (float) $l->base_amount,
                    'sd' => $a['sd'] ?? (float) $l->sd_amount,
                    'vat' => $note === 39 ? null : ($a['vat'] ?? $a['amount'] ?? 0),
                ];
            }
        }

        return $rows;
    }

    /** Defaults carried from the previous month's submitted return. */
    public static function carryForward(int $year, int $month): array
    {
        $p = Carbon::create($year, $month, 1)->subMonth();
        $prev = VatReturn::where('period_year', $p->year)->where('period_month', $p->month)
            ->where('status', 'submitted')->orderByDesc('revision')->first();
        if (! $prev || ! $prev->notes) return [];
        $n = $prev->notes;
        $g = fn ($k) => (float) ($n[$k]['amount'] ?? 0);

        return [
            '52' => max(0, $g(65)), '53' => max(0, $g(66)),
            '54' => max(0, $g(54) - $g(56)), '55' => max(0, $g(55) - $g(57)),
        ];
    }

    /**
     * Build every note. $manual: note => amount; $challans: [{note, amount, ...}].
     * Returns [notes, warnings, counts].
     */
    public static function compute(int $year, int $month, array $manual, array $challans, bool $refund): array
    {
        $n = [];
        foreach (self::NOTES as $no => [, , $cols]) {
            $n[$no] = array_fill_keys($cols, 0.0);
        }

        // Parts 3-6 from approved vouchers
        $cnSd = 0.0;
        foreach (self::lines($year, $month) as $l) {
            $no = self::noteOf($l);
            if (! $no) continue;
            foreach (self::amounts($l, $no) as $k => $v) {
                if ($no === 31 && $k === 'sd') { $cnSd += $v; continue; }
                $n[$no][$k] += $v;
            }
        }
        $n[39]['amount'] = $cnSd;
        foreach (self::lines($year, $month) as $l) {
            if ($l->vtype === Voucher::IMPORT) $n[30]['amount'] += (float) $l->at_amount;
        }
        $n[24]['amount'] = (float) self::ledgerRows($year, $month, 'vds_payable', 'credit')->sum('amount');
        $n[29]['amount'] = (float) self::ledgerRows($year, $month, 'vds_receivable', 'debit')->sum('amount');

        foreach (self::NOTES as $no => [, , , $src]) {
            if ($src === 'manual') $n[$no]['amount'] = (float) ($manual[$no] ?? 0);
        }
        // VDS refunds of the month: issued ones reduce the VDS of note 24 (note 32), received ones reverse note 29 (note 27)
        [$from, $to] = self::period($year, $month);
        foreach (\App\Models\VdsRefund::where('status', 'active')->whereBetween('date', [$from, $to])->get() as $x) {
            $no = \App\Models\VdsRefund::NOTE[$x->direction];
            $n[$no]['amount'] += (float) $x->amount;
            $n[$no]['auto'] = ($n[$no]['auto'] ?? 0) + (float) $x->amount;
        }
        if (! $refund) { $n[67]['amount'] = 0.0; $n[68]['amount'] = 0.0; }
        $challans = array_merge(array_filter($challans, fn ($c) => ($c['source'] ?? null) !== 'tr6'), self::treasuryRows($year, $month));
        foreach ($challans as $c) {
            $no = (int) ($c['note'] ?? 0);
            if ($no >= 58 && $no <= 64) $n[$no]['amount'] += (float) ($c['amount'] ?? 0);
        }

        // by reference: later formulas must see the totals computed just above them
        $a = function ($no) use (&$n) { return $n[$no]['amount']; };
        foreach (['value', 'sd', 'vat'] as $k) {
            $n[9][$k] = array_sum(array_map(fn ($i) => $n[$i][$k], range(1, 8)));
        }
        $n[23]['value'] = array_sum(array_map(fn ($i) => $n[$i]['value'], range(10, 22)));
        $n[23]['vat'] = array_sum(array_map(fn ($i) => $n[$i]['vat'], range(14, 18)));
        $n[28]['amount'] = $a(24) + $a(25) + $a(26) + $a(27);
        $n[33]['amount'] = $a(29) + $a(30) + $a(31) + $a(32);
        $n[34]['amount'] = $n[9]['vat'] - $n[23]['vat'] + $a(28) - $a(33);
        $n[35]['amount'] = $a(34) - ($a(52) + $a(56));
        $n[36]['amount'] = $n[9]['sd'] + $a(38) - ($a(39) + $a(40));
        $n[37]['amount'] = $a(36) - ($a(53) + $a(57));
        $n[50]['amount'] = $a(35) + $a(41) + $a(43) + $a(44);
        $n[51]['amount'] = $a(37) + $a(42);
        $n[65]['amount'] = $a(58) - ($a(50) + $a(67));
        $n[66]['amount'] = $a(59) - ($a(51) + $a(68));

        foreach ($n as $no => $cols) {
            foreach ($cols as $k => $v) $n[$no][$k] = self::r2($v);
        }

        $w = [];
        if ($a(56) > $a(54)) $w[] = 'Note 56 is more than the Mushak-18.6 VAT balance in note 54.';
        if ($a(57) > $a(55)) $w[] = 'Note 57 is more than the Mushak-18.6 SD balance in note 55.';
        if ($a(50) > 0 && $a(58) < $a(50)) $w[] = 'VAT deposited (note 58) is less than VAT payable (note 50).';
        if ($a(51) > 0 && $a(59) < $a(51)) $w[] = 'SD deposited (note 59) is less than SD payable (note 51).';
        foreach ([[45, 60], [46, 61], [47, 62], [48, 63], [49, 64]] as [$due, $paid]) {
            if ($a($due) > 0 && $a($paid) < $a($due)) $w[] = "Note {$paid} deposit is less than note {$due}.";
        }
        if ($refund && $a(67) + $a(68) <= 0) $w[] = 'Refund is requested but notes 67/68 are empty.';

        $issued = self::ledgerRows($year, $month, 'vds_payable', 'credit');
        $info = self::vdsInfo('issued', $issued->pluck('voucher_id'));
        $notDeposited = collect($info)->filter(fn ($x) => ! $x['deposit'] || $x['deposit']['status'] !== 'approved');
        if ($notDeposited->isNotEmpty()) {
            $w[] = 'VDS of '.number_format($notDeposited->sum('vds'), 2).' ('.$notDeposited->count().' voucher(s)) deducted this month is not deposited to the treasury (approved TR-6) yet.';
        }
        $notCertified = collect($info)->whereNull('certificate');
        if ($notCertified->isNotEmpty()) {
            $w[] = $notCertified->count().' VDS deduction(s) of this month have no Mushak-6.6 certificate issued to the supplier.';
        }
        $recv = self::vdsInfo('received', self::ledgerRows($year, $month, 'vds_receivable', 'debit')->pluck('voucher_id'));
        $noCert = collect($recv)->whereNull('certificate');
        if ($noCert->isNotEmpty()) {
            $w[] = 'Mushak-6.6 from the customer is not recorded for '.$noCert->count().' VDS deduction(s) in note 29.';
        }

        [$from, $to] = self::period($year, $month);
        $drafts = Voucher::where('status', 'draft')->whereBetween('date', [$from, $to])->count();
        if ($drafts) $w[] = "{$drafts} draft voucher(s) in this month are not included. Approve them first.";

        $out = [];
        foreach ($n as $no => $cols) $out[(string) $no] = $cols;

        return [$out, $w];
    }
}
