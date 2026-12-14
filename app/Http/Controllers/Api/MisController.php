<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Location;
use App\Models\Production;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * MIS statements (management reports), laid out like the reference MIS dashboard: line-wise sales / purchase / service
 * statements, period-against-period comparative statements, rebate, payable and revenue statements, and stock MIS
 * (reconciliation, deviation, transfers, location-wise summary, production and input-output co-efficients).
 */
class MisController extends Controller
{
    /** Line-wise statements: [voucher types, supply type, service items?, L/C only?] */
    private const STATEMENTS = [
        'local-sales' => [['SALES'], 'local', false, false],
        'direct-export' => [['SALES'], 'export', false, false],
        'deemed-export' => [['SALES'], 'deemed_export', false, false],
        'sales-payable' => [['SALES', 'CREDIT_NOTE'], null, null, false],
        'local-purchase' => [['PURCHASE'], null, false, false],
        'import-purchase' => [['IMPORT'], null, false, false],
        'lc-purchase' => [['IMPORT'], null, false, true],
        'rebate-adjustment' => [['PURCHASE', 'IMPORT', 'DEBIT_NOTE'], null, null, false],
        'local-service' => [['PURCHASE'], null, true, false],
        'import-service' => [['IMPORT'], null, true, false],
        'lc-service' => [['IMPORT'], null, true, true],
    ];

    /** Comparative statements: [voucher types counted +, voucher types counted -, service items?, grouped by] */
    private const COMPARATIVE = [
        'comparative-sales' => [['SALES'], ['CREDIT_NOTE'], false, 'party'],
        'comparative-purchase' => [['PURCHASE', 'IMPORT'], ['DEBIT_NOTE'], false, 'party'],
        'comparative-service' => [['PURCHASE', 'IMPORT'], [], true, 'branch'],
    ];

    private function range(Request $r): array
    {
        $r->validate(['from' => 'required|date', 'to' => 'required|date|after_or_equal:from']);

        return [$r->query('from'), $r->query('to')];
    }

    /** Approved voucher lines of this company with voucher, item, unit, location and branch; with no $from, everything before $to. */
    private function lines(?string $from, string $to)
    {
        return DB::table('voucher_lines as l')
            ->join('vouchers as v', 'v.id', '=', 'l.voucher_id')
            ->join('items as i', 'i.id', '=', 'l.item_id')
            ->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->leftJoin('locations as loc', 'loc.id', '=', 'v.location_id')
            ->leftJoin('branches as br', 'br.id', '=', 'v.branch_id')
            ->where('v.company_id', auth()->user()->company_id)->where('v.status', 'approved')
            ->when($from, fn ($q) => $q->whereBetween('v.date', [$from, $to]), fn ($q) => $q->where('v.date', '<', $to));
    }

    public function show(Request $r, string $key)
    {
        [$from, $to] = $this->range($r);
        $data = match (true) {
            isset(self::STATEMENTS[$key]) => $this->statement($key, $from, $to),
            isset(self::COMPARATIVE[$key]) => $this->comparative($key, $r, $from, $to),
            $key === 'comparative-production' => $this->comparativeProduction($r, $from, $to),
            $key === 'revenue' => $this->revenue($from, $to),
            $key === 'vds-payable' => ['rows' => \App\Services\VdsService::register('issued', ['from' => $from, 'to' => $to])
                ->filter(fn ($x) => $x['status'] === 'approved')->values()],
            $key === 'reconciliation' => $this->reconciliation($from, $to, false),
            $key === 'group-reconciliation' => $this->reconciliation($from, $to, true),
            $key === 'deviation' => $this->deviation($from, $to),
            $key === 'stock-transfer' => $this->transfers($from, $to),
            $key === 'location-stock' => $this->locationStock($from, $to),
            $key === 'negative-stock' => $this->negativeStock($from, $to),
            $key === 'coefficient-history' => $this->coefficientHistory($r),
            $key === 'comparative-coefficient' => $this->comparativeCoefficient($r),
            $key === 'consumption-history' => $this->consumption($from, $to),
            default => abort(404),
        };

        return ['from' => $from, 'to' => $to, 'key' => $key] + $data;
    }

    /** One row per invoice line: date, challan / B/E, L/C, location, party, item, quantity, value and every duty and tax. */
    private function statement(string $key, string $from, string $to): array
    {
        [$types, $supply, $service, $lcOnly] = self::STATEMENTS[$key];
        $rows = $this->lines($from, $to)->whereIn('v.vtype', $types)
            ->when($supply, fn ($q) => $q->where('v.supply_type', $supply))
            ->when($service === true, fn ($q) => $q->where('i.item_type', 'service'))
            ->when($service === false, fn ($q) => $q->where('i.item_type', '!=', 'service'))
            ->when($key === 'rebate-adjustment', fn ($q) => $q->where('l.vat_amount', '>', 0))
            ->orderBy('v.date')->orderBy('v.id')->orderBy('l.sl')
            ->get(['v.id as voucher_id', 'v.vtype', 'v.date', 'v.number', 'v.supplier_challan_no as challan_no', 'v.supplier_challan_date as challan_date',
                'v.party_name', 'v.party_address', 'v.party_bin', 'v.destination', 'v.vehicle_no', 'v.meta', 'loc.name as location', 'br.name as branch',
                'i.name as item', 'i.code as item_code', 'i.hs_code', 'u.name as unit', 'l.qty', 'l.rate', 'l.base_amount as value',
                'l.cd_amount as cd', 'l.rd_amount as rd', 'l.sd_amount as sd', 'l.vat_amount as vat', 'l.at_amount as at', 'l.ait_amount as ait',
                'l.rebate_amount as rebate', 'l.net_amount as net'])
            ->map(function ($x) {
                $m = json_decode($x->meta ?: '{}', true) ?: [];
                unset($x->meta);
                $x->lc_no = $m['lc_no'] ?? '';
                $x->lc_date = $m['lc_date'] ?? '';
                $x->custom_house = $m['custom_house'] ?? '';
                $x->party_type = $x->party_bin ? 'Registered' : 'Unregistered';
                // returns (credit / debit notes) reduce the statement
                $k = in_array($x->vtype, ['CREDIT_NOTE', 'DEBIT_NOTE'], true) ? -1 : 1;
                foreach (['qty', 'value', 'cd', 'rd', 'sd', 'vat', 'at', 'ait', 'rebate', 'net'] as $f) $x->$f = round((float) $x->$f * $k, 4);
                $x->rate = (float) $x->rate;
                $x->date = substr($x->date, 0, 10);
                $x->challan_date = $x->challan_date ? substr($x->challan_date, 0, 10) : '';

                return $x;
            });
        if ($lcOnly) $rows = $rows->filter(fn ($x) => $x->lc_no !== '');

        return ['rows' => $rows->values()];
    }

    /** The comparison period: given, or the same dates one year earlier. */
    private function previous(Request $r, string $from, string $to): array
    {
        return [$r->query('prev_from') ?: date('Y-m-d', strtotime("$from -1 year")), $r->query('prev_to') ?: date('Y-m-d', strtotime("$to -1 year"))];
    }

    /** Joins two period sums (keyed group|item) into rows with first period, second period and difference. */
    private function compare($a, $b, array $fields)
    {
        return $a->keys()->merge($b->keys())->unique()->map(function ($k) use ($a, $b, $fields) {
            $x = $a[$k] ?? null;
            $y = $b[$k] ?? null;
            $z = $x ?? $y;
            $r = ['group' => $z->grp ?? '-', 'id' => $z->id, 'name' => $z->name, 'unit' => $z->unit];
            foreach ($fields as $f) {
                $r["p1_$f"] = round((float) ($x->$f ?? 0), 2);
                $r["p2_$f"] = round((float) ($y->$f ?? 0), 2);
                $r["d_$f"] = round($r["p2_$f"] - $r["p1_$f"], 2);
            }

            return $r;
        })->sortBy(fn ($r) => $r['group'].'|'.$r['name'])->values();
    }

    /** Item-wise quantity, value, SD and VAT of one period against another, grouped by party or branch, with the difference. */
    private function comparative(string $key, Request $r, string $from, string $to): array
    {
        [$plus, $minus, $service, $by] = self::COMPARATIVE[$key];
        [$pf, $pt] = $this->previous($r, $from, $to);
        $g = $by === 'branch' ? 'COALESCE(br.name, loc.name)' : 'v.party_name';
        $neg = "'".implode("','", $minus ?: ['-'])."'";
        $s = fn ($c) => "SUM(CASE WHEN v.vtype IN ($neg) THEN -$c ELSE $c END)";
        $sum = fn ($f, $t) => $this->lines($f, $t)->whereIn('v.vtype', array_merge($plus, $minus))->where('i.item_type', $service ? '=' : '!=', 'service')
            ->groupBy(DB::raw($g), 'i.id', 'i.name', 'u.name')
            ->selectRaw("$g as grp, i.id, i.name, u.name as unit, {$s('l.qty')} qty, {$s('l.base_amount')} value, {$s('l.sd_amount')} sd, {$s('l.vat_amount')} vat")
            ->get()->keyBy(fn ($x) => ($x->grp ?? '-').'|'.$x->id);

        return ['prev_from' => $pf, 'prev_to' => $pt, 'rows' => $this->compare($sum($pf, $pt), $sum($from, $to), ['qty', 'value', 'sd', 'vat'])];
    }

    /** Production quantity and cost of each finished item, location by location, one period against another. */
    private function comparativeProduction(Request $r, string $from, string $to): array
    {
        [$pf, $pt] = $this->previous($r, $from, $to);
        $sum = fn ($f, $t) => DB::table('productions as p')->join('items as i', 'i.id', '=', 'p.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->leftJoin('locations as loc', 'loc.id', '=', 'p.location_id')
            ->where('p.company_id', auth()->user()->company_id)->where('p.status', 'approved')->whereBetween('p.date', [$f, $t])
            ->groupBy('loc.name', 'i.id', 'i.name', 'u.name')
            ->selectRaw('loc.name as grp, i.id, i.name, u.name as unit, SUM(p.qty) qty, SUM(p.total_cost) value')
            ->get()->keyBy(fn ($x) => ($x->grp ?? '-').'|'.$x->id);

        return ['prev_from' => $pf, 'prev_to' => $pt, 'rows' => $this->compare($sum($pf, $pt), $sum($from, $to), ['qty', 'value'])];
    }

    /**
     * Revenue statement: the VAT current account day by day. Credits (rebate, AT, decreasing adjustments, treasury deposits)
     * raise the balance, payable VAT and SD lower it; the opening balance carries everything before the period.
     */
    private function revenue(string $from, string $to): array
    {
        $cid = auth()->user()->company_id;
        $days = function (?string $f, string $t) use ($cid) {
            $tx = $this->lines($f, $t)->whereIn('v.vtype', ['SALES', 'CREDIT_NOTE', 'PURCHASE', 'IMPORT', 'DEBIT_NOTE'])
                ->groupBy(DB::raw('DATE(v.date)'))
                ->selectRaw("DATE(v.date) d,
                    SUM(CASE WHEN v.vtype IN ('PURCHASE','IMPORT') THEN l.rebate_amount WHEN v.vtype='DEBIT_NOTE' THEN -l.rebate_amount ELSE 0 END) rebate,
                    SUM(CASE WHEN v.vtype='SALES' THEN l.vat_amount + l.sd_amount WHEN v.vtype='CREDIT_NOTE' THEN -(l.vat_amount + l.sd_amount) ELSE 0 END) payable,
                    SUM(CASE WHEN v.vtype='IMPORT' THEN l.at_amount ELSE 0 END) at")
                ->get()->keyBy('d');
            $dep = DB::table('treasury_challans as t')->join('vouchers as v', 'v.id', '=', 't.voucher_id')
                ->where('t.company_id', $cid)->where('v.status', 'approved')->whereIn('t.purpose', ['vat', 'sd'])
                ->when($f, fn ($q) => $q->whereBetween('t.date', [$f, $t]), fn ($q) => $q->where('t.date', '<', $t))
                ->groupBy(DB::raw('DATE(t.date)'))->selectRaw('DATE(t.date) d, SUM(t.amount) a')->pluck('a', 'd');

            return [$tx, $dep];
        };
        [$btx, $bdep] = $days(null, $from);
        $bal = round((float) $btx->sum('rebate') + (float) $btx->sum('at') - (float) $btx->sum('payable') + (float) $bdep->sum(), 2);
        $opening = $bal;
        [$tx, $dep] = $days($from, $to);
        $rows = [];
        foreach ($tx->keys()->merge($dep->keys())->unique()->sort()->values() as $i => $d) {
            $t = $tx[$d] ?? null;
            $r = ['sl' => $i + 1, 'date' => $d, 'opening' => round($bal, 2), 'rebate' => round((float) ($t->rebate ?? 0), 2), 'payable' => round((float) ($t->payable ?? 0), 2),
                'at' => round((float) ($t->at ?? 0), 2), 'increase' => 0.0, 'decrease' => 0.0, 'adj_186' => 0.0, 'deposit' => round((float) ($dep[$d] ?? 0), 2), 'refund' => 0.0];
            $r['total_payable'] = round($r['payable'] + $r['increase'] - $r['rebate'] - $r['at'] - $r['decrease'], 2);
            $r['net_payable'] = round($r['total_payable'] - $r['adj_186'], 2);
            $bal += $r['deposit'] - $r['net_payable'] - $r['refund'];
            $r['closing'] = round($bal, 2);
            $rows[] = $r;
        }

        return ['opening' => $opening, 'rows' => $rows];
    }

    /** Stock reconciliation: received (purchase, production, sales return) and issued (sales, consumption, purchase return, disposal) per item or group. */
    private function reconciliation(string $from, string $to, bool $byGroup): array
    {
        $summary = collect(app(ReportController::class)->stockSummary(new Request(['from' => $from, 'to' => $to])))->keyBy('id');
        $v = $this->lines($from, $to)->groupBy('l.item_id', 'v.vtype')->selectRaw('l.item_id, v.vtype, SUM(l.qty) q')->get()->groupBy('item_id');
        $pm = Production::movements()->whereBetween('pm.date', [$from, $to])->groupBy('pm.item_id')
            ->selectRaw('pm.item_id, SUM(CASE WHEN pm.qty > 0 THEN pm.qty ELSE 0 END) made, SUM(CASE WHEN pm.qty < 0 THEN -pm.qty ELSE 0 END) used')->get()->keyBy('item_id');
        $disp = \App\Models\Disposal::outLines()->whereBetween('d.disposal_date', [$from, $to])->groupBy('disposal_lines.item_id')
            ->selectRaw('disposal_lines.item_id, SUM(disposal_lines.qty) q')->pluck('q', 'item_id');
        $cm = \App\Models\ContractChallan::stockMovements()->whereBetween('cm.date', [$from, $to])->groupBy('cm.item_id')
            ->selectRaw('cm.item_id, SUM(CASE WHEN cm.qty > 0 THEN cm.qty ELSE 0 END) cin, SUM(CASE WHEN cm.qty < 0 THEN -cm.qty ELSE 0 END) cout')->get()->keyBy('item_id');

        $rows = $summary->map(function ($s) use ($v, $pm, $disp, $cm) {
            $q = fn ($t) => (float) (($v[$s['id']] ?? collect())->firstWhere('vtype', $t)->q ?? 0);
            $r = ['id' => $s['id'], 'name' => $s['name'], 'group' => $s['group'], 'unit' => $s['unit'], 'opening' => $s['opening'],
                'purchase' => $q('PURCHASE') + $q('IMPORT'), 'production' => (float) ($pm[$s['id']]->made ?? 0), 'sales_return' => $q('CREDIT_NOTE'),
                'sales' => $q('SALES'), 'consumption' => (float) ($pm[$s['id']]->used ?? 0), 'purchase_return' => $q('DEBIT_NOTE'),
                'disposal' => (float) ($disp[$s['id']] ?? 0), 'closing' => $s['closing'], 'value' => $s['value'],
                'contract_in' => (float) ($cm[$s['id']]->cin ?? 0), 'contract_out' => (float) ($cm[$s['id']]->cout ?? 0)];
            // contract manufacturing: owner's goods received / returned under Mushak-6.4
            $r['received'] = $r['purchase'] + $r['production'] + $r['sales_return'] + $r['contract_in'];
            $r['issued'] = $r['sales'] + $r['consumption'] + $r['purchase_return'] + $r['disposal'] + $r['contract_out'];
            $r['difference'] = round($r['opening'] + $r['received'] - $r['issued'] - $r['closing'], 3);

            return $r;
        })->filter(fn ($r) => $r['opening'] || $r['received'] || $r['issued'] || $r['closing'])->values();

        if ($byGroup) {
            $keys = ['opening', 'purchase', 'production', 'sales_return', 'contract_in', 'received', 'sales', 'consumption', 'purchase_return', 'disposal', 'contract_out', 'issued', 'closing', 'value', 'difference'];
            $rows = $rows->groupBy('group')->map(fn ($g, $name) => ['id' => $name, 'name' => $name, 'group' => $name, 'unit' => '']
                + collect($keys)->mapWithKeys(fn ($k) => [$k => round($g->sum($k), 3)])->all())->sortKeys()->values();
        }

        return ['rows' => $rows];
    }

    /** Item-wise deviation: inputs actually consumed in production against the declared input-output coefficient. */
    private function deviation(string $from, string $to): array
    {
        $cid = auth()->user()->company_id;
        $prods = DB::table('productions as p')->join('items as fi', 'fi.id', '=', 'p.item_id')
            ->where('p.company_id', $cid)->where('p.status', 'approved')->whereNotNull('p.io_declaration_id')->whereBetween('p.date', [$from, $to])
            ->orderBy('p.date')->get(['p.id', 'p.number', 'p.date', 'p.qty', 'p.io_declaration_id', 'fi.name as product']);
        $rows = [];
        foreach ($prods as $p) {
            $io = DB::table('io_declarations')->where('id', $p->io_declaration_id)->first(['number', 'output_qty']);
            $std = DB::table('io_declaration_inputs as x')->join('items as i', 'i.id', '=', 'x.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
                ->where('x.io_declaration_id', $p->io_declaration_id)->get(['x.item_id', 'i.name', 'u.name as unit', 'x.qty', 'x.wastage_pct'])->keyBy('item_id');
            $act = DB::table('production_lines')->where('production_id', $p->id)->groupBy('item_id')->selectRaw('item_id, SUM(qty) q')->pluck('q', 'item_id');
            foreach ($std->keys()->merge($act->keys())->unique() as $item) {
                $s = $std[$item] ?? null;
                $standard = $s ? (float) $s->qty * (1 + (float) $s->wastage_pct / 100) / max((float) $io->output_qty, 0.0001) * (float) $p->qty : 0;
                $actual = (float) ($act[$item] ?? 0);
                $name = $s->name ?? DB::table('items')->where('id', $item)->value('name');
                $rows[] = ['production' => $p->number, 'production_id' => $p->id, 'date' => substr($p->date, 0, 10), 'product' => $p->product,
                    'output' => (float) $p->qty, 'declaration' => $io->number, 'input' => $name, 'unit' => $s->unit ?? '',
                    'standard' => round($standard, 4), 'actual' => round($actual, 4), 'deviation' => round($actual - $standard, 4),
                    'deviation_pct' => $standard > 0 ? round(($actual - $standard) / $standard * 100, 2) : null];
            }
        }

        return ['rows' => $rows];
    }

    /** Stock transfers (Mushak-6.5) between locations, line by line. */
    private function transfers(string $from, string $to): array
    {
        $rows = DB::table('stock_transfer_lines as l')->join('stock_transfers as t', 't.id', '=', 'l.stock_transfer_id')
            ->join('items as i', 'i.id', '=', 'l.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->leftJoin('locations as f', 'f.id', '=', 't.from_location_id')->leftJoin('locations as d', 'd.id', '=', 't.to_location_id')
            ->where('t.company_id', auth()->user()->company_id)->where('t.status', 'approved')->whereBetween('t.date', [$from, $to])
            ->orderBy('t.date')->orderBy('t.id')
            ->get(['t.id', 't.number', 't.date', 't.vehicle_no', 'f.name as from_location', 'd.name as to_location', 'i.name as item', 'u.name as unit',
                'l.qty', 'l.rate', 'l.value', 'l.tax_amount as tax'])
            ->map(function ($x) {
                $x->date = substr($x->date, 0, 10);
                foreach (['qty', 'rate', 'value', 'tax'] as $k) $x->$k = (float) $x->$k;

                return $x;
            });

        return ['rows' => $rows];
    }

    /** Stock summary location by location and group by group: opening, inward and outward (with SD and VAT), closing. */
    private function locationStock(string $from, string $to): array
    {
        $rep = app(ReportController::class);
        $tax = $this->lines($from, $to)->groupBy('v.location_id', 'l.item_id')
            ->selectRaw("v.location_id, l.item_id,
                SUM(CASE WHEN v.vtype IN ('PURCHASE','IMPORT','CREDIT_NOTE') THEN l.sd_amount ELSE 0 END) in_sd,
                SUM(CASE WHEN v.vtype IN ('PURCHASE','IMPORT','CREDIT_NOTE') THEN l.vat_amount ELSE 0 END) in_vat,
                SUM(CASE WHEN v.vtype IN ('SALES','DEBIT_NOTE') THEN l.sd_amount ELSE 0 END) out_sd,
                SUM(CASE WHEN v.vtype IN ('SALES','DEBIT_NOTE') THEN l.vat_amount ELSE 0 END) out_vat")
            ->get()->keyBy(fn ($x) => $x->location_id.'|'.$x->item_id);
        $rows = Location::orderBy('name')->get()->flatMap(fn ($l) => collect($rep->stockSummary(new Request(['from' => $from, 'to' => $to, 'location_id' => $l->id])))
            ->filter(fn ($i) => $i['opening'] || $i['inward'] || $i['outward'] || $i['closing'])
            ->map(function ($i) use ($l, $tax) {
                $t = $tax[$l->id.'|'.$i['id']] ?? null;
                $v = fn ($q) => round($q * $i['rate'], 2);

                return ['location' => $l->name, 'group' => $i['group'], 'id' => $i['id'], 'name' => $i['name'], 'code' => $i['code'], 'unit' => $i['unit'],
                    'opening' => $i['opening'], 'opening_value' => $v($i['opening']),
                    'inward' => $i['inward'], 'inward_value' => $v($i['inward']), 'inward_sd' => round((float) ($t->in_sd ?? 0), 2), 'inward_vat' => round((float) ($t->in_vat ?? 0), 2),
                    'outward' => $i['outward'], 'outward_value' => $v($i['outward']), 'outward_sd' => round((float) ($t->out_sd ?? 0), 2), 'outward_vat' => round((float) ($t->out_vat ?? 0), 2),
                    'closing' => $i['closing'], 'value' => $i['value']];
            }))->values();

        return ['rows' => $rows];
    }

    /** Items with negative closing stock, location by location. */
    private function negativeStock(string $from, string $to): array
    {
        $rep = app(ReportController::class);
        $rows = Location::orderBy('name')->get()->flatMap(fn ($l) => collect($rep->stockSummary(new Request(['from' => $from, 'to' => $to, 'location_id' => $l->id])))
            ->filter(fn ($i) => $i['closing'] < 0)
            ->map(fn ($i) => ['location' => $l->name, 'id' => $i['id'], 'name' => $i['name'], 'unit' => $i['unit'], 'closing' => $i['closing'], 'rate' => $i['rate'],
                'value' => round($i['closing'] * $i['rate'], 2)]))->values();

        return ['rows' => $rows];
    }

    /** One input-output declaration per unit of output: raw materials with wastage, value-addition heads and the price. */
    private function declaration(int $id): array
    {
        $d = DB::table('io_declarations as d')->join('items as i', 'i.id', '=', 'd.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->where('d.id', $id)->first(['d.*', 'i.name as item', 'i.hs_code', 'u.name as unit']);
        $out = max((float) $d->output_qty, 0.0001);
        $inputs = DB::table('io_declaration_inputs as x')->join('items as i', 'i.id', '=', 'x.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->where('x.io_declaration_id', $id)->orderBy('x.sl')->get(['x.item_id', 'i.name', 'u.name as unit', 'x.qty', 'x.wastage_pct', 'x.value'])
            ->map(fn ($x) => ['item_id' => $x->item_id, 'name' => $x->name, 'unit' => $x->unit,
                'qty' => round((float) $x->qty * (1 + (float) $x->wastage_pct / 100) / $out, 6), 'value' => round((float) $x->value / $out, 6),
                'wastage' => round((float) $x->qty * (float) $x->wastage_pct / 100 / $out, 6), 'wastage_pct' => (float) $x->wastage_pct]);
        $heads = collect(json_decode($d->value_additions ?: '[]', true) ?: [])->map(fn ($h) => ['head' => $h['head'] ?? '', 'value' => round((float) ($h['amount'] ?? 0) / $out, 6)]);

        return ['id' => $d->id, 'number' => $d->number, 'date' => substr($d->date, 0, 10), 'effective_date' => $d->effective_date ? substr($d->effective_date, 0, 10) : null,
            'status' => $d->status, 'item_id' => $d->item_id, 'item' => $d->item, 'unit' => $d->unit, 'sale_price' => (float) $d->sale_price,
            'inputs' => $inputs->values(), 'heads' => $heads->values(),
            'material' => round($inputs->sum('value'), 6), 'value_addition' => round($heads->sum('value'), 6)];
    }

    /** Declarations (not cancelled) of the company's items, oldest first; optionally one item. */
    private function declarationIds(Request $r)
    {
        return DB::table('io_declarations')->where('company_id', auth()->user()->company_id)->where('status', '!=', 'cancelled')
            ->when($r->query('item_id'), fn ($q, $v) => $q->where('item_id', $v))->orderBy('item_id')->orderBy('date')->orderBy('id')->get(['id', 'item_id']);
    }

    /** Every input-output co-efficient (Mushak-4.3) submitted for an item, one after another. */
    private function coefficientHistory(Request $r): array
    {
        return ['declarations' => $this->declarationIds($r)->map(fn ($d) => $this->declaration($d->id))->values(), 'rows' => []];
    }

    /** Two co-efficients of an item side by side (the chosen ones, or the last two): inputs, value addition and the difference. */
    private function comparativeCoefficient(Request $r): array
    {
        $items = $this->declarationIds($r)->groupBy('item_id')->map(function ($g) use ($r) {
            $ids = $g->pluck('id')->values();
            $pick = fn ($k, $default) => $r->query($k) && $ids->contains((int) $r->query($k)) ? (int) $r->query($k) : $default;
            $a = $this->declaration($pick('first', $ids->count() > 1 ? $ids[$ids->count() - 2] : $ids->last()));
            $b = $this->declaration($pick('second', $ids->last()));
            $ia = collect($a['inputs'])->keyBy('item_id');
            $ib = collect($b['inputs'])->keyBy('item_id');
            $lines = $ia->keys()->merge($ib->keys())->unique()->map(function ($k) use ($ia, $ib) {
                $x = $ia[$k] ?? null;
                $y = $ib[$k] ?? null;

                return ['name' => ($x ?? $y)['name'], 'unit' => ($x ?? $y)['unit'], 'a_qty' => $x['qty'] ?? 0, 'a_value' => $x['value'] ?? 0,
                    'b_qty' => $y['qty'] ?? 0, 'b_value' => $y['value'] ?? 0, 'd_qty' => round(($y['qty'] ?? 0) - ($x['qty'] ?? 0), 6),
                    'd_value' => round(($y['value'] ?? 0) - ($x['value'] ?? 0), 6)];
            })->values();
            unset($a['inputs'], $b['inputs']);

            return ['item' => $a['item'], 'unit' => $a['unit'], 'first' => $a, 'second' => $b, 'lines' => $lines];
        })->values();

        return ['items' => $items, 'rows' => []];
    }

    /** Item-wise consumption: every input used in production, with the finished item it went into. */
    private function consumption(string $from, string $to): array
    {
        $rows = DB::table('production_lines as l')->join('productions as p', 'p.id', '=', 'l.production_id')
            ->join('items as i', 'i.id', '=', 'l.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')->join('items as f', 'f.id', '=', 'p.item_id')
            ->where('p.company_id', auth()->user()->company_id)->where('p.status', 'approved')->whereBetween('p.date', [$from, $to])
            ->orderBy('i.name')->orderBy('p.date')
            ->get(['p.id as production_id', 'p.number', 'p.date', 'i.name', 'u.name as unit', 'f.name as product', 'p.qty as output', 'l.qty', 'l.rate', 'l.amount'])
            ->map(function ($x) {
                $x->date = substr($x->date, 0, 10);
                foreach (['output', 'qty', 'rate', 'amount'] as $k) $x->$k = (float) $x->$k;

                return $x;
            });

        return ['rows' => $rows];
    }
}
