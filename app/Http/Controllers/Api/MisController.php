<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Location;
use App\Models\Production;
use App\Models\Voucher;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * MIS statements (management reports): line-wise sales / purchase / service statements, month-wise comparative
 * statements, rebate and payable statements, and stock MIS (reconciliation, deviation, transfers, production).
 */
class MisController extends Controller
{
    /** Line-wise statements: [voucher types, supply type, service items?] */
    private const STATEMENTS = [
        'local-sales' => [['SALES'], 'local', false],
        'direct-export' => [['SALES'], 'export', false],
        'deemed-export' => [['SALES'], 'deemed_export', false],
        'local-purchase' => [['PURCHASE'], null, false],
        'import-purchase' => [['IMPORT'], null, false],
        'lc-purchase' => [['IMPORT'], null, null],
        'local-service' => [['PURCHASE'], null, true],
        'import-service' => [['IMPORT'], null, true],
    ];

    /** Comparative (month-wise) statements: [voucher types counted +, voucher types counted -, service items?] */
    private const COMPARATIVE = [
        'sales' => [['SALES'], ['CREDIT_NOTE'], false],
        'purchase' => [['PURCHASE', 'IMPORT'], ['DEBIT_NOTE'], false],
        'service' => [['PURCHASE', 'IMPORT'], [], true],
    ];

    private function range(Request $r): array
    {
        $r->validate(['from' => 'required|date', 'to' => 'required|date|after_or_equal:from']);

        return [$r->query('from'), $r->query('to')];
    }

    /** Approved voucher lines of this company with voucher, item, unit and location. */
    private function lines(string $from, string $to)
    {
        return DB::table('voucher_lines as l')
            ->join('vouchers as v', 'v.id', '=', 'l.voucher_id')
            ->join('items as i', 'i.id', '=', 'l.item_id')
            ->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->leftJoin('locations as loc', 'loc.id', '=', 'v.location_id')
            ->where('v.company_id', auth()->user()->company_id)->where('v.status', 'approved')
            ->whereBetween('v.date', [$from, $to]);
    }

    public function show(Request $r, string $key)
    {
        [$from, $to] = $this->range($r);
        $data = match (true) {
            isset(self::STATEMENTS[$key]) => $this->statement($key, $from, $to),
            str_starts_with($key, 'comparative-') && isset(self::COMPARATIVE[substr($key, 12)]) => $this->comparative(substr($key, 12), $from, $to),
            $key === 'sales-payable' => $this->salesPayable($from, $to),
            $key === 'rebate-adjustment' => $this->rebate($from, $to),
            $key === 'revenue' => $this->revenue($from, $to),
            $key === 'reconciliation' => $this->reconciliation($from, $to, false),
            $key === 'group-reconciliation' => $this->reconciliation($from, $to, true),
            $key === 'deviation' => $this->deviation($from, $to),
            $key === 'stock-transfer' => $this->transfers($from, $to),
            $key === 'location-stock' => $this->locationStock($from, $to),
            $key === 'negative-stock' => $this->negativeStock($from, $to),
            $key === 'comparative-production' => $this->comparativeProduction($from, $to),
            $key === 'coefficient-history' => $this->coefficientHistory($from, $to),
            $key === 'consumption-history' => $this->consumption($from, $to),
            default => abort(404),
        };

        return ['from' => $from, 'to' => $to, 'key' => $key] + $data;
    }

    /** One row per invoice line: date, challan, location, party, destination, vehicle, item, qty, rate, value and taxes. */
    private function statement(string $key, string $from, string $to): array
    {
        [$types, $supply, $service] = self::STATEMENTS[$key];
        $rows = $this->lines($from, $to)->whereIn('v.vtype', $types)
            ->when($supply, fn ($q) => $q->where('v.supply_type', $supply))
            ->when($service === true, fn ($q) => $q->where('i.item_type', 'service'))
            ->when($service === false, fn ($q) => $q->where('i.item_type', '!=', 'service'))
            ->orderBy('v.date')->orderBy('v.id')->orderBy('l.sl')
            ->get(['v.id as voucher_id', 'v.vtype', 'v.date', 'v.number', 'v.supplier_challan_no', 'v.party_name', 'v.party_bin', 'v.destination', 'v.vehicle_no',
                'v.meta', 'loc.name as location', 'i.name as item', 'i.hs_code', 'u.name as unit', 'l.qty', 'l.rate', 'l.base_amount as value',
                'l.cd_amount as cd', 'l.rd_amount as rd', 'l.sd_amount as sd', 'l.vat_amount as vat', 'l.at_amount as at', 'l.ait_amount as ait',
                'l.rebate_amount as rebate', 'l.net_amount as net'])
            ->map(function ($x) {
                $m = json_decode($x->meta ?: '{}', true) ?: [];
                unset($x->meta);
                $x->lc_no = $m['lc_no'] ?? '';
                $x->lc_date = $m['lc_date'] ?? '';
                $x->bill_of_entry = $m['release_order_no'] ?? '';
                foreach (['qty', 'rate', 'value', 'cd', 'rd', 'sd', 'vat', 'at', 'ait', 'rebate', 'net'] as $k) $x->$k = (float) $x->$k;
                $x->date = substr($x->date, 0, 10);

                return $x;
            });

        return ['rows' => $rows->values()];
    }

    /** Month-wise totals (returns netted off). */
    private function comparative(string $kind, string $from, string $to): array
    {
        [$plus, $minus, $service] = self::COMPARATIVE[$kind];
        $rows = $this->lines($from, $to)->whereIn('v.vtype', array_merge($plus, $minus))
            ->where('i.item_type', $service ? '=' : '!=', 'service')
            ->get(['v.date', 'v.vtype', 'l.qty', 'l.base_amount', 'l.sd_amount', 'l.vat_amount', 'l.rebate_amount'])
            ->groupBy(fn ($x) => substr($x->date, 0, 7))
            ->map(function ($g, $ym) use ($minus) {
                $s = fn ($k) => round($g->sum(fn ($x) => (float) $x->$k * (in_array($x->vtype, $minus, true) ? -1 : 1)), 2);

                return ['month' => $ym, 'invoices' => $g->count(), 'qty' => $s('qty'), 'value' => $s('base_amount'), 'sd' => $s('sd_amount'),
                    'vat' => $s('vat_amount'), 'rebate' => $s('rebate_amount')];
            })->sortKeys()->values();

        return ['rows' => $rows];
    }

    /** Statement of sales payable: item-wise quantity, value, SD and VAT on sales less credit notes. */
    private function salesPayable(string $from, string $to): array
    {
        $rows = $this->lines($from, $to)->whereIn('v.vtype', ['SALES', 'CREDIT_NOTE'])
            ->groupBy('i.id', 'i.name', 'i.hs_code', 'u.name')
            ->selectRaw("i.id, i.name as item, i.hs_code, u.name as unit,
                SUM(CASE WHEN v.vtype='SALES' THEN l.qty ELSE -l.qty END) qty,
                SUM(CASE WHEN v.vtype='SALES' THEN l.base_amount ELSE -l.base_amount END) value,
                SUM(CASE WHEN v.vtype='SALES' THEN l.sd_amount ELSE -l.sd_amount END) sd,
                SUM(CASE WHEN v.vtype='SALES' THEN l.vat_amount ELSE -l.vat_amount END) vat")
            ->orderBy('i.name')->get()
            ->map(fn ($x) => ['id' => $x->id, 'item' => $x->item, 'hs_code' => $x->hs_code, 'unit' => $x->unit, 'qty' => (float) $x->qty,
                'value' => round((float) $x->value, 2), 'sd' => round((float) $x->sd, 2), 'vat' => round((float) $x->vat, 2),
                'payable' => round((float) $x->sd + (float) $x->vat, 2)]);

        return ['rows' => $rows];
    }

    /** Statement of rebate adjustment: input VAT taken as rebate (purchases, imports) and given back (debit notes). */
    private function rebate(string $from, string $to): array
    {
        $rows = $this->lines($from, $to)->whereIn('v.vtype', ['PURCHASE', 'IMPORT', 'DEBIT_NOTE'])->where('l.vat_amount', '>', 0)
            ->orderBy('v.date')->orderBy('v.id')
            ->get(['v.id as voucher_id', 'v.vtype', 'v.date', 'v.number', 'v.supplier_challan_no', 'v.party_name', 'v.party_bin', 'i.name as item',
                'l.base_amount as value', 'l.vat_amount as vat', 'l.rebatable', 'l.rebate_amount as rebate', 'l.at_amount as at'])
            ->map(function ($x) {
                $k = $x->vtype === 'DEBIT_NOTE' ? -1 : 1;
                foreach (['value', 'vat', 'rebate', 'at'] as $f) $x->$f = round((float) $x->$f * $k, 2);
                $x->date = substr($x->date, 0, 10);
                $x->not_taken = round($x->vat - $x->rebate, 2);

                return $x;
            });

        return ['rows' => $rows];
    }

    /** Revenue statement: month-wise output VAT and SD, input rebate, net payable and treasury deposits. */
    private function revenue(string $from, string $to): array
    {
        $m = $this->lines($from, $to)->whereIn('v.vtype', ['SALES', 'CREDIT_NOTE', 'PURCHASE', 'IMPORT', 'DEBIT_NOTE'])
            ->get(['v.date', 'v.vtype', 'l.base_amount', 'l.sd_amount', 'l.vat_amount', 'l.rebate_amount'])
            ->groupBy(fn ($x) => substr($x->date, 0, 7));
        $dep = DB::table('treasury_challans as t')->join('vouchers as v', 'v.id', '=', 't.voucher_id')
            ->where('t.company_id', auth()->user()->company_id)->where('v.status', 'approved')
            ->whereBetween('t.date', [$from, $to])
            ->selectRaw("DATE_FORMAT(t.date, '%Y-%m') ym, t.purpose, SUM(t.amount) a")->groupBy('ym', 't.purpose')->get()->groupBy('ym');
        $months = collect($m->keys())->merge($dep->keys())->unique()->sort()->values();

        $rows = $months->map(function ($ym) use ($m, $dep) {
            $g = $m[$ym] ?? collect();
            $s = fn ($types, $k) => (float) $g->whereIn('vtype', $types)->sum($k);
            $sales = $s(['SALES'], 'base_amount') - $s(['CREDIT_NOTE'], 'base_amount');
            $vat = $s(['SALES'], 'vat_amount') - $s(['CREDIT_NOTE'], 'vat_amount');
            $sd = $s(['SALES'], 'sd_amount') - $s(['CREDIT_NOTE'], 'sd_amount');
            $rebate = $s(['PURCHASE', 'IMPORT'], 'rebate_amount') - $s(['DEBIT_NOTE'], 'rebate_amount');
            $d = $dep[$ym] ?? collect();

            return ['month' => $ym, 'sales' => round($sales, 2), 'output_vat' => round($vat, 2), 'sd' => round($sd, 2), 'rebate' => round($rebate, 2),
                'net_vat' => round($vat - $rebate, 2), 'vat_deposit' => round((float) $d->where('purpose', 'vat')->sum('a'), 2),
                'sd_deposit' => round((float) $d->where('purpose', 'sd')->sum('a'), 2), 'other_deposit' => round((float) $d->whereNotIn('purpose', ['vat', 'sd'])->sum('a'), 2)];
        });

        return ['rows' => $rows];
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

        $rows = $summary->map(function ($s) use ($v, $pm, $disp) {
            $q = fn ($t) => (float) (($v[$s['id']] ?? collect())->firstWhere('vtype', $t)->q ?? 0);
            $r = ['id' => $s['id'], 'name' => $s['name'], 'group' => $s['group'], 'unit' => $s['unit'], 'opening' => $s['opening'],
                'purchase' => $q('PURCHASE') + $q('IMPORT'), 'production' => (float) ($pm[$s['id']]->made ?? 0), 'sales_return' => $q('CREDIT_NOTE'),
                'sales' => $q('SALES'), 'consumption' => (float) ($pm[$s['id']]->used ?? 0), 'purchase_return' => $q('DEBIT_NOTE'),
                'disposal' => (float) ($disp[$s['id']] ?? 0), 'closing' => $s['closing'], 'value' => $s['value']];
            $r['received'] = $r['purchase'] + $r['production'] + $r['sales_return'];
            $r['issued'] = $r['sales'] + $r['consumption'] + $r['purchase_return'] + $r['disposal'];
            $r['difference'] = round($r['opening'] + $r['received'] - $r['issued'] - $r['closing'], 3);

            return $r;
        })->filter(fn ($r) => $r['opening'] || $r['received'] || $r['issued'] || $r['closing'])->values();

        if ($byGroup) {
            $keys = ['opening', 'purchase', 'production', 'sales_return', 'received', 'sales', 'consumption', 'purchase_return', 'disposal', 'issued', 'closing', 'value', 'difference'];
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

    /** Location-wise stock transfers (Mushak-6.5), line by line. */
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

    /** Closing stock of each item at each location (one column per location). */
    private function locationStock(string $from, string $to): array
    {
        $rep = app(ReportController::class);
        $locs = Location::orderBy('name')->get(['id', 'name']);
        $all = collect($rep->stockSummary(new Request(['from' => $from, 'to' => $to])));
        $per = $locs->mapWithKeys(fn ($l) => [$l->id => collect($rep->stockSummary(new Request(['from' => $from, 'to' => $to, 'location_id' => $l->id])))->keyBy('id')]);
        $rows = $all->map(fn ($i) => ['id' => $i['id'], 'name' => $i['name'], 'group' => $i['group'], 'unit' => $i['unit'],
            'locations' => $locs->mapWithKeys(fn ($l) => [$l->id => $per[$l->id][$i['id']]['closing'] ?? 0])->all(),
            'closing' => $i['closing'], 'rate' => $i['rate'], 'value' => $i['value']])
            ->filter(fn ($x) => $x['closing'] || collect($x['locations'])->filter()->isNotEmpty())->values();

        return ['locations' => $locs, 'rows' => $rows];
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

    /** Month-wise production quantity and cost of each finished item. */
    private function comparativeProduction(string $from, string $to): array
    {
        $rows = DB::table('productions as p')->join('items as i', 'i.id', '=', 'p.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->where('p.company_id', auth()->user()->company_id)->where('p.status', 'approved')->whereBetween('p.date', [$from, $to])
            ->groupBy('i.id', 'i.name', 'u.name', DB::raw("DATE_FORMAT(p.date, '%Y-%m')"))
            ->selectRaw("i.id, i.name, u.name as unit, DATE_FORMAT(p.date, '%Y-%m') as month, SUM(p.qty) qty, SUM(p.total_cost) cost, COUNT(*) runs")
            ->orderBy('i.name')->orderBy('month')->get()
            ->map(fn ($x) => ['id' => $x->id, 'name' => $x->name, 'unit' => $x->unit, 'month' => $x->month, 'runs' => (int) $x->runs,
                'qty' => (float) $x->qty, 'cost' => round((float) $x->cost, 2), 'unit_cost' => $x->qty > 0 ? round($x->cost / $x->qty, 2) : 0]);

        return ['rows' => $rows];
    }

    /** Every input-output coefficient (Mushak-4.3) declared for each item, with per-unit cost and price. */
    private function coefficientHistory(string $from, string $to): array
    {
        $rows = DB::table('io_declarations as d')->join('items as i', 'i.id', '=', 'd.item_id')->leftJoin('units as u', 'u.id', '=', 'i.unit_id')
            ->where('d.company_id', auth()->user()->company_id)->whereBetween('d.date', [$from, $to])
            ->orderBy('i.name')->orderBy('d.date')
            ->get(['d.id', 'd.number', 'd.date', 'd.effective_date', 'd.status', 'i.name', 'i.hs_code', 'u.name as unit', 'd.output_qty', 'd.material_cost', 'd.value_addition', 'd.sale_price'])
            ->map(function ($x) {
                $q = max((float) $x->output_qty, 0.0001);

                return ['id' => $x->id, 'number' => $x->number, 'date' => substr($x->date, 0, 10), 'effective_date' => $x->effective_date ? substr($x->effective_date, 0, 10) : null,
                    'status' => $x->status, 'name' => $x->name, 'hs_code' => $x->hs_code, 'unit' => $x->unit,
                    'material' => round($x->material_cost / $q, 4), 'value_addition' => round($x->value_addition / $q, 4),
                    'cost' => round(($x->material_cost + $x->value_addition) / $q, 4), 'sale_price' => (float) $x->sale_price];
            });

        return ['rows' => $rows];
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
