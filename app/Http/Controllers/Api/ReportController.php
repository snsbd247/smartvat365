<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AccountGroup;
use App\Models\Disposal;
use App\Models\Item;
use App\Models\StockTransfer;
use App\Models\Location;
use App\Models\Production;
use App\Models\Ledger;
use App\Models\LedgerEntry;
use App\Models\Voucher;
use App\Models\VoucherLine;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReportController extends Controller
{
    private function range(Request $r): array
    {
        $r->validate(['from' => 'required|date', 'to' => 'required|date|after_or_equal:from']);

        return [$r->query('from'), $r->query('to')];
    }

    /** Lines of non-cancelled vouchers of this company. */
    private function lines()
    {
        return VoucherLine::query()
            ->join('vouchers as v', 'v.id', '=', 'voucher_lines.voucher_id')
            ->where('v.company_id', auth()->user()->company_id)
            ->where('v.status', '!=', 'cancelled');
    }

    public function dashboard(Request $r)
    {
        $from = now()->startOfMonth()->toDateString();
        $to = now()->toDateString();
        $sum = fn ($type, $col) => (float) Voucher::where('vtype', $type)->where('status', '!=', 'cancelled')
            ->whereBetween('date', [$from, $to])->sum($col);
        $outVat = $sum(Voucher::SALES, 'total_vat') - $sum(Voucher::CREDIT_NOTE, 'total_vat');
        $sd = $sum(Voucher::SALES, 'total_sd') - $sum(Voucher::CREDIT_NOTE, 'total_sd');
        $inVat = $sum(Voucher::PURCHASE, 'total_rebate') + $sum(Voucher::IMPORT, 'total_rebate') - $sum(Voucher::DEBIT_NOTE, 'total_rebate');

        return [
            'period' => [$from, $to],
            'sales' => $sum(Voucher::SALES, 'net_amount'),
            'purchase' => $sum(Voucher::PURCHASE, 'net_amount') + $sum(Voucher::IMPORT, 'net_amount'),
            'output_vat' => $outVat,
            'sd' => $sd,
            'input_vat' => $inVat,
            'net_payable' => $outVat + $sd - $inVat,
            'drafts' => Voucher::where('status', 'draft')->count(),
            'recent' => Voucher::with('branch:id,name')->latest('id')->limit(8)
                ->get(['id', 'vtype', 'number', 'date', 'party_name', 'net_amount', 'status', 'branch_id']),
        ];
    }

    public function stockSummary(Request $r)
    {
        [$from, $to] = $this->range($r);
        $loc = $r->query('location_id');
        $mov = fn () => $this->lines()->when($loc, fn ($q) => $q->where('v.location_id', $loc))
            ->groupBy('voucher_lines.item_id')->select('voucher_lines.item_id');

        $before = $mov()->where('v.date', '<', $from)->selectRaw('SUM(stock_qty) q')->pluck('q', 'item_id');
        $in = $mov()->whereBetween('v.date', [$from, $to])->where('stock_qty', '>', 0)
            ->selectRaw("SUM(stock_qty) q, SUM(CASE WHEN v.vtype IN ('PURCHASE','IMPORT') THEN stock_qty ELSE 0 END) pq,
                SUM(CASE WHEN v.vtype IN ('PURCHASE','IMPORT') THEN base_amount + cd_amount + rd_amount ELSE 0 END) val")->get()->keyBy('item_id');
        $out = $mov()->whereBetween('v.date', [$from, $to])->where('stock_qty', '<', 0)
            ->selectRaw('SUM(-stock_qty) q')->pluck('q', 'item_id');
        // a location also gains / loses stock by Mushak-6.5 transfers; the home location holds opening stock
        $trBefore = $loc ? StockTransfer::netByItem((int) $loc, $from, null, true) : [];
        $trIn = $loc ? StockTransfer::netByItem((int) $loc, $from, $to) : [];
        $home = $loc ? (int) $loc === Location::homeId() : true;
        // Mushak-4.4 disposals are outward movements
        $disp = fn () => Disposal::outLines()->when($loc, fn ($q) => $q->where('d.location_id', $loc))
            ->groupBy('disposal_lines.item_id')->selectRaw('disposal_lines.item_id, SUM(disposal_lines.qty) q');
        $dispBefore = $disp()->where('d.disposal_date', '<', $from)->pluck('q', 'item_id');
        $dispIn = $disp()->whereBetween('d.disposal_date', [$from, $to])->pluck('q', 'item_id');
        // production: made (+, at production cost) and consumed (-)
        $pm = fn () => Production::movements()->when($loc, fn ($q) => $q->where('pm.location_id', $loc))->groupBy('pm.item_id')->select('pm.item_id');
        $prBefore = $pm()->where('pm.date', '<', $from)->selectRaw('SUM(pm.qty) q')->pluck('q', 'item_id');
        $prIn = $pm()->whereBetween('pm.date', [$from, $to])->where('pm.qty', '>', 0)->selectRaw('SUM(pm.qty) q, SUM(pm.value) val')->get()->keyBy('item_id');
        $prOut = $pm()->whereBetween('pm.date', [$from, $to])->where('pm.qty', '<', 0)->selectRaw('SUM(-pm.qty) q')->pluck('q', 'item_id');
        // contract manufacturing challans with a store: the owner's goods in / out (they do not change our average cost)
        $cm = fn () => \App\Models\ContractChallan::stockMovements()->when($loc, fn ($q) => $q->where('cm.location_id', $loc))->groupBy('cm.item_id')->select('cm.item_id');
        $cmBefore = $cm()->where('cm.date', '<', $from)->selectRaw('SUM(cm.qty) q')->pluck('q', 'item_id');
        $cmIn = $cm()->whereBetween('cm.date', [$from, $to])->where('cm.qty', '>', 0)->selectRaw('SUM(cm.qty) q')->pluck('q', 'item_id');
        $cmOut = $cm()->whereBetween('cm.date', [$from, $to])->where('cm.qty', '<', 0)->selectRaw('SUM(-cm.qty) q')->pluck('q', 'item_id');

        return Item::with('unit:id,name', 'group:id,name')->where('item_type', '!=', 'service')->orderBy('name')->get()
            ->map(function ($i) use ($before, $in, $out, $trBefore, $trIn, $home, $dispBefore, $dispIn, $prBefore, $prIn, $prOut, $cmBefore, $cmIn, $cmOut) {
                $tb = $trBefore[$i->id] ?? ['in' => 0, 'out' => 0];
                $open = ($home ? (float) $i->opening_qty : 0) + (float) ($before[$i->id] ?? 0) + $tb['in'] - $tb['out'] - (float) ($dispBefore[$i->id] ?? 0) + (float) ($prBefore[$i->id] ?? 0) + (float) ($cmBefore[$i->id] ?? 0);
                $inQ = (float) ($in[$i->id]->q ?? 0) + ($trIn[$i->id]['in'] ?? 0) + (float) ($prIn[$i->id]->q ?? 0) + (float) ($cmIn[$i->id] ?? 0);
                $outQ = (float) ($out[$i->id] ?? 0) + ($trIn[$i->id]['out'] ?? 0) + (float) ($dispIn[$i->id] ?? 0) + (float) ($prOut[$i->id] ?? 0) + (float) ($cmOut[$i->id] ?? 0);
                $close = $open + $inQ - $outQ;
                // weighted average cost: opening + purchases + production made (returns don't change cost)
                $costQty = (float) $i->opening_qty + (float) ($in[$i->id]->pq ?? 0) + (float) ($prIn[$i->id]->q ?? 0);
                $costVal = (float) $i->opening_qty * (float) $i->opening_rate + (float) ($in[$i->id]->val ?? 0) + (float) ($prIn[$i->id]->val ?? 0);
                $rate = $costQty > 0 ? $costVal / $costQty : (float) $i->opening_rate;

                return [
                    'id' => $i->id, 'code' => $i->code, 'name' => $i->name, 'unit' => $i->unit->name, 'group' => $i->group?->name ?? 'Primary',
                    'opening' => $open, 'inward' => $inQ, 'outward' => $outQ, 'closing' => $close,
                    'rate' => round($rate, 2), 'value' => round($close * $rate, 2),
                    'low' => $i->reorder_level > 0 && $close <= (float) $i->reorder_level,
                ];
            });
    }

    /** Stock movement: inward and outward quantity / value of each item, location by location. */
    public function stockMovement(Request $r)
    {
        [$from, $to] = $this->range($r);

        return Location::orderBy('name')->get()->map(fn ($l) => ['location' => $l->name,
            'items' => collect($this->stockSummary(new Request(['from' => $from, 'to' => $to, 'location_id' => $l->id])))
                ->filter(fn ($i) => $i['inward'] || $i['outward'])
                ->map(fn ($i) => $i + ['inward_value' => round($i['inward'] * $i['rate'], 2), 'outward_value' => round($i['outward'] * $i['rate'], 2)])->values()])
            ->filter(fn ($x) => $x['items']->isNotEmpty())->values();
    }

    /**
     * Item-wise purchase book (Mushak-6.1), sales book (Mushak-6.2) or purchase-sales book (Mushak-6.2.1, traders):
     * opening stock, each purchase / sale with party & tax, running stock qty and value (weighted average cost).
     */
    public function itemBook(Request $r, string $form)
    {
        [$from, $to] = $this->range($r);
        $r->validate(['item_id' => 'nullable|integer']);
        if ($r->filled('item_id')) {
            return $this->bookFor(Item::with('unit')->findOrFail($r->query('item_id')), $form, $from, $to);
        }
        // all goods items, as the printed register lists them one after another
        $books = Item::with('unit')->where('item_type', '!=', 'service')->orderBy('name')->get()
            ->map(fn ($i) => $this->bookFor($i, $form, $from, $to))
            ->filter(fn ($b) => collect($b['rows'])->contains('in_book', true))->values();

        return ['all' => true, 'books' => $books];
    }

    private function bookFor(Item $item, string $form, string $from, string $to): array
    {
        $types = match ($form) {
            '6.1' => [Voucher::PURCHASE, Voucher::IMPORT, Voucher::DEBIT_NOTE],
            '6.2' => [Voucher::SALES, Voucher::CREDIT_NOTE],
            default => [Voucher::PURCHASE, Voucher::IMPORT, Voucher::DEBIT_NOTE, Voucher::SALES, Voucher::CREDIT_NOTE],
        };

        // every movement up to the end date: earlier ones only build the opening qty / value
        $rows = $this->lines()->where('voucher_lines.item_id', $item->id)
            ->where('v.date', '<=', $to)
            ->orderBy('v.date')->orderBy('v.id')
            ->get(['v.id as voucher_id', 'v.vtype', 'v.number', 'v.date', 'v.party_name', 'v.party_address', 'v.party_bin',
                'v.supplier_challan_no', 'v.supplier_challan_date', 'voucher_lines.description', 'voucher_lines.qty',
                'voucher_lines.base_amount', 'voucher_lines.sd_amount', 'voucher_lines.vat_amount', 'voucher_lines.cd_amount', 'voucher_lines.rd_amount',
                'voucher_lines.rebate_amount', 'voucher_lines.stock_qty']);
        // Mushak-4.4 disposals of this item are outward rows too (kept in date order; on the same date after vouchers)
        $disp = Disposal::outLines()->where('disposal_lines.item_id', $item->id)->where('d.disposal_date', '<=', $to)
            ->get(['d.id as voucher_id', 'd.number', 'd.disposal_date as date', 'disposal_lines.qty'])
            ->map(fn ($x) => (object) ['voucher_id' => $x->voucher_id, 'vtype' => 'DISPOSAL', 'number' => $x->number, 'date' => $x->date,
                'party_name' => null, 'party_address' => null, 'party_bin' => null, 'supplier_challan_no' => null, 'supplier_challan_date' => null,
                'description' => null, 'qty' => $x->qty, 'base_amount' => 0, 'sd_amount' => 0, 'vat_amount' => 0, 'cd_amount' => 0, 'rd_amount' => 0,
                'rebate_amount' => 0, 'stock_qty' => -(float) $x->qty]);
        $prod = Production::movements()->where('pm.item_id', $item->id)->where('pm.date', '<=', $to)->get()
            ->map(fn ($x) => (object) ['voucher_id' => $x->id, 'vtype' => 'PRODUCTION', 'number' => $x->number, 'date' => $x->date,
                'party_name' => null, 'party_address' => null, 'party_bin' => null, 'supplier_challan_no' => null, 'supplier_challan_date' => null,
                'description' => null, 'qty' => abs((float) $x->qty), 'base_amount' => (float) $x->value, 'sd_amount' => 0, 'vat_amount' => 0, 'cd_amount' => 0, 'rd_amount' => 0,
                'rebate_amount' => 0, 'stock_qty' => (float) $x->qty]);
        // contract manufacturing challans with a store (owner's goods in / out), moved at average cost
        $cmr = \App\Models\ContractChallan::stockMovements()->where('cm.item_id', $item->id)->where('cm.date', '<=', $to)->get()
            ->map(fn ($x) => (object) ['voucher_id' => $x->id, 'vtype' => 'CONTRACT', 'number' => $x->number, 'date' => $x->date,
                'party_name' => $x->party_name, 'party_address' => null, 'party_bin' => $x->party_bin, 'supplier_challan_no' => null, 'supplier_challan_date' => null,
                'description' => null, 'qty' => abs((float) $x->qty), 'base_amount' => 0, 'sd_amount' => 0, 'vat_amount' => 0, 'cd_amount' => 0, 'rd_amount' => 0,
                'rebate_amount' => 0, 'stock_qty' => (float) $x->qty]);
        // same date: goods produced first (so they can be sold that day at their cost), vouchers, inputs used in production, disposals last
        $rows = $rows->concat($disp)->concat($prod)->concat($cmr)->sortBy(fn ($x) => substr($x->date, 0, 10).($x->vtype === 'DISPOSAL' ? '3' : ($x->vtype === 'PRODUCTION' ? ($x->stock_qty > 0 ? '0' : '2') : '1')))->values();

        $bal = (float) $item->opening_qty;
        $val = $bal * (float) $item->opening_rate;
        $openQty = $openVal = null;
        $out = [];
        foreach ($rows as $x) {
            $date = substr($x->date, 0, 10);
            if ($openQty === null && $date >= $from) {
                $openQty = $bal; $openVal = $val;
            }
            $q = (float) $x->stock_qty;
            $avg = $bal > 0 ? $val / $bal : (float) $item->opening_rate;
            // purchases add their cost (value + CD + RD); every other movement moves at average cost
            $cost = in_array($x->vtype, [Voucher::PURCHASE, Voucher::IMPORT], true)
                ? (float) $x->base_amount + (float) $x->cd_amount + (float) $x->rd_amount
                : ($x->vtype === 'PRODUCTION' && $q > 0 ? (float) $x->base_amount : $q * $avg);
            $preQ = $bal; $preV = $val;
            $bal += $q;
            $val = $bal > 0.0005 ? $val + $cost : 0;
            if ($date < $from) continue;
            $out[] = [
                'open_qty' => $preQ, 'open_value' => round($preV, 2), 'move_value' => round($val - $preV, 2),
                'date' => $date, 'number' => $x->number, 'vtype' => $x->vtype, 'voucher_id' => $x->voucher_id,
                'in_book' => in_array($x->vtype, $types, true),
                'party_name' => $x->party_name, 'party_address' => $x->party_address, 'party_bin' => $x->party_bin,
                'challan_no' => $x->supplier_challan_no ?: $x->number,
                'challan_date' => $x->supplier_challan_date ? substr($x->supplier_challan_date, 0, 10) : $date,
                'qty' => $q, 'value' => (float) $x->base_amount, 'sd' => (float) $x->sd_amount,
                'vat' => (float) $x->vat_amount, 'rebate' => (float) $x->rebate_amount, 'balance' => $bal,
                'stock_value' => round($val, 2),
            ];
        }
        if ($openQty === null) {
            $openQty = $bal; $openVal = $val;
        }

        return ['item' => $item, 'opening_qty' => $openQty, 'opening_value' => round($openVal, 2), 'rows' => $out,
            'closing_qty' => $bal, 'closing_value' => round($val, 2)];
    }

    /** Working figures for the monthly return (Mushak-9.1 main parts). */
    public function vatSummary(Request $r)
    {
        [$from, $to] = $this->range($r);
        $base = fn ($type) => Voucher::where('vtype', $type)->where('status', '!=', 'cancelled')->whereBetween('date', [$from, $to]);
        $agg = fn ($type) => $base($type)->selectRaw('COUNT(*) n, COALESCE(SUM(total_value),0) value, COALESCE(SUM(total_sd),0) sd,
            COALESCE(SUM(total_vat),0) vat, COALESCE(SUM(total_rebate),0) rebate')->first();

        // sales split by VAT rate (standard 15%, reduced, zero)
        $salesByRate = $this->lines()->where('v.vtype', Voucher::SALES)->whereBetween('v.date', [$from, $to])
            ->groupBy('voucher_lines.vat_rate')->orderByDesc('voucher_lines.vat_rate')
            ->selectRaw('voucher_lines.vat_rate rate, SUM(base_amount) value, SUM(sd_amount) sd, SUM(vat_amount) vat')->get();
        $purchByRate = $this->lines()->whereIn('v.vtype', [Voucher::PURCHASE, Voucher::IMPORT])->whereBetween('v.date', [$from, $to])
            ->groupBy('voucher_lines.vat_rate', 'voucher_lines.rebatable')->orderByDesc('voucher_lines.vat_rate')
            ->selectRaw('voucher_lines.vat_rate rate, voucher_lines.rebatable, SUM(base_amount) value, SUM(sd_amount) sd, SUM(vat_amount) vat, SUM(rebate_amount) rebate')->get();

        $s = $agg(Voucher::SALES);
        $cn = $agg(Voucher::CREDIT_NOTE);
        $p = $agg(Voucher::PURCHASE);
        $dn = $agg(Voucher::DEBIT_NOTE);
        $outputVat = $s->vat;
        $sd = $s->sd - $cn->sd;
        $imp = $agg(Voucher::IMPORT);
        $input = $p->rebate + $imp->rebate;
        $increase = $dn->rebate;     // debit note: input VAT given back
        $decrease = $cn->vat;        // credit note: output VAT reduced
        $netVat = $outputVat - $input + $increase - $decrease;

        return [
            'from' => $from, 'to' => $to,
            'sales' => $s, 'credit_notes' => $cn, 'purchase' => $p, 'imports' => $imp, 'debit_notes' => $dn,
            'sales_by_rate' => $salesByRate, 'purchase_by_rate' => $purchByRate,
            'calc' => [
                'output_vat' => (float) $outputVat, 'input_vat' => (float) $input,
                'increasing_adjustment' => (float) $increase, 'decreasing_adjustment' => (float) $decrease,
                'net_vat_payable' => round($netVat, 2), 'sd_payable' => round($sd, 2),
                'total_payable' => round($netVat + $sd, 2),
            ],
        ];
    }

    /** Sales register (invoices + credit notes) or purchase register (local, import + debit notes), voucher-wise. */
    public function register(Request $r, string $kind)
    {
        [$from, $to] = $this->range($r);
        $types = $kind === 'sales' ? [Voucher::SALES, Voucher::CREDIT_NOTE] : [Voucher::PURCHASE, Voucher::IMPORT, Voucher::DEBIT_NOTE];
        $back = [Voucher::CREDIT_NOTE, Voucher::DEBIT_NOTE];
        $rows = Voucher::whereIn('vtype', $types)->where('status', '!=', 'cancelled')->whereBetween('date', [$from, $to])
            ->when($r->filled('party_id'), fn ($q) => $q->where('party_id', $r->query('party_id')))
            ->orderBy('date')->orderBy('id')->get()
            ->map(function ($v) use ($back) {
                $k = in_array($v->vtype, $back, true) ? -1 : 1;
                $f = fn ($x) => $k * (float) $x;

                return ['voucher_id' => $v->id, 'vtype' => $v->vtype, 'number' => $v->number, 'date' => $v->date->toDateString(),
                    'challan_no' => $v->supplier_challan_no, 'party_name' => $v->party_name, 'party_bin' => $v->party_bin,
                    'qty' => $f($v->total_qty), 'value' => $f($v->total_value), 'cd' => $f($v->total_cd), 'rd' => $f($v->total_rd),
                    'sd' => $f($v->total_sd), 'vat' => $f($v->total_vat), 'rebate' => $f($v->total_rebate),
                    'at' => $f($v->total_at), 'ait' => $f($v->total_ait), 'total' => $f($v->total_amount)];
            });

        return ['from' => $from, 'to' => $to, 'kind' => $kind, 'rows' => $rows];
    }

    /** Day book: every voucher of the period with its debit total and the ledgers it touched. */
    public function dayBook(Request $r)
    {
        [$from, $to] = $this->range($r);
        $rows = Voucher::where('status', '!=', 'cancelled')->whereBetween('date', [$from, $to])
            ->when($r->filled('vtype'), fn ($q) => $q->where('vtype', $r->query('vtype')))
            ->with(['entries' => fn ($q) => $q->with('ledger:id,name')])
            ->orderBy('date')->orderBy('id')->get()
            ->map(fn ($v) => ['voucher_id' => $v->id, 'vtype' => $v->vtype, 'number' => $v->number, 'date' => $v->date->toDateString(),
                'party_name' => $v->party_name, 'narration' => $v->narration,
                'entries' => $v->entries->map(fn ($e) => ['ledger' => $e->ledger->name, 'debit' => (float) $e->debit, 'credit' => (float) $e->credit])->values(),
                'amount' => round((float) $v->entries->sum('debit'), 2)]);

        return ['from' => $from, 'to' => $to, 'rows' => $rows];
    }

    /** Cash book / bank book: every cash (or bank) ledger with opening, entries (against which ledgers) and closing. */
    public function cashBook(Request $r, string $kind)
    {
        [$from, $to] = $this->range($r);
        $books = Ledger::where('kind', $kind === 'bank' ? 'bank' : 'cash')->orderBy('name')->get()->map(function ($l) use ($from, $to) {
            $prior = LedgerEntry::where('ledger_id', $l->id)->where('date', '<', $from)->selectRaw('COALESCE(SUM(debit - credit),0) b')->value('b');
            $open = $l->openingSigned() + (float) $prior;
            $bal = $open;
            $entries = LedgerEntry::where('ledger_id', $l->id)->whereBetween('date', [$from, $to])
                ->with('voucher:id,vtype,number,party_name,narration')->orderBy('date')->orderBy('id')->get();
            // the other ledgers of each voucher, for the "particulars" column
            $others = LedgerEntry::whereIn('voucher_id', $entries->pluck('voucher_id'))->where('ledger_id', '!=', $l->id)
                ->with('ledger:id,name')->get()->groupBy('voucher_id');
            $rows = $entries->map(function ($e) use (&$bal, $others) {
                $bal += (float) $e->debit - (float) $e->credit;

                return ['date' => $e->date->toDateString(), 'number' => $e->voucher->number, 'vtype' => $e->voucher->vtype, 'voucher_id' => $e->voucher_id,
                    'particulars' => ($others[$e->voucher_id] ?? collect())->pluck('ledger.name')->unique()->implode(', '),
                    'narration' => $e->voucher->narration,
                    'debit' => (float) $e->debit, 'credit' => (float) $e->credit, 'balance' => round($bal, 2)];
            });

            return ['ledger' => ['id' => $l->id, 'name' => $l->name], 'opening' => round($open, 2), 'rows' => $rows, 'closing' => round($bal, 2)];
        })->filter(fn ($b) => $b['opening'] != 0 || count($b['rows']))->values();

        return ['from' => $from, 'to' => $to, 'kind' => $kind, 'books' => $books];
    }

    public function ledgerStatement(Request $r)
    {
        [$from, $to] = $this->range($r);
        $r->validate(['ledger_id' => 'required|integer']);
        $l = Ledger::with('group')->findOrFail($r->query('ledger_id'));
        $prior = LedgerEntry::where('ledger_id', $l->id)->where('date', '<', $from)
            ->selectRaw('COALESCE(SUM(debit - credit),0) b')->value('b');
        $open = $l->openingSigned() + (float) $prior;
        $bal = $open;
        $rows = LedgerEntry::where('ledger_id', $l->id)->whereBetween('date', [$from, $to])
            ->with('voucher:id,vtype,number,party_name,narration')->orderBy('date')->orderBy('id')->get()
            ->map(function ($e) use (&$bal) {
                $bal += (float) $e->debit - (float) $e->credit;

                return ['date' => $e->date->toDateString(), 'number' => $e->voucher->number, 'vtype' => $e->voucher->vtype,
                    'voucher_id' => $e->voucher_id, 'particulars' => $e->voucher->party_name,
                    'debit' => (float) $e->debit, 'credit' => (float) $e->credit, 'balance' => round($bal, 2)];
            });

        return ['ledger' => $l, 'opening' => round($open, 2), 'rows' => $rows, 'closing' => round($bal, 2)];
    }

    /** Top-level group of every account group, keyed by group id. */
    private function groupRoots()
    {
        $groups = AccountGroup::get(['id', 'name', 'parent_id', 'nature'])->keyBy('id');

        return $groups->map(function ($g) use ($groups) {
            $r = $g;
            for ($i = 0; $r->parent_id && $i < 20; $i++) $r = $groups[$r->parent_id];

            return ['group' => $g->name, 'root' => $r->name, 'nature' => $r->nature];
        });
    }

    /**
     * Trial balance for a period: every ledger with opening balance, debit / credit movement and closing balance,
     * with its group and top-level group (for group-wise and group summary views).
     * `debit` / `credit` hold the closing balance on its side.
     */
    public function trialBalance(Request $r)
    {
        $d = $r->validate(['from' => 'nullable|date', 'to' => 'required|date']);
        $to = $d['to'];
        $from = $d['from'] ?? null;
        if (! $from) {
            $fy = \App\Models\FinancialYear::where('start_date', '<=', $to)->where('end_date', '>=', $to)->first();
            $from = $fy ? $fy->start_date->toDateString() : $to;
        }
        $sum = fn ($q) => $q->groupBy('ledger_id')->select('ledger_id', DB::raw('SUM(debit) dr'), DB::raw('SUM(credit) cr'))->get()->keyBy('ledger_id');
        $before = $sum(LedgerEntry::where('date', '<', $from));
        $within = $sum(LedgerEntry::whereBetween('date', [$from, $to]));
        $roots = $this->groupRoots();

        $rows = Ledger::orderBy('name')->get()->map(function ($l) use ($before, $within, $roots) {
            $open = $l->openingSigned() + (float) ($before[$l->id]->dr ?? 0) - (float) ($before[$l->id]->cr ?? 0);
            $dr = (float) ($within[$l->id]->dr ?? 0);
            $cr = (float) ($within[$l->id]->cr ?? 0);
            $b = $open + $dr - $cr;
            $g = $roots[$l->account_group_id];

            return ['id' => $l->id, 'name' => $l->name, 'group' => $g['group'], 'root' => $g['root'], 'nature' => $g['nature'],
                'opening' => round($open, 2), 'period_debit' => round($dr, 2), 'period_credit' => round($cr, 2), 'closing' => round($b, 2),
                'debit' => $b > 0 ? round($b, 2) : 0, 'credit' => $b < 0 ? round(-$b, 2) : 0];
        })->filter(fn ($x) => $x['opening'] || $x['period_debit'] || $x['period_credit'] || $x['closing'])->values();

        return ['from' => $from, 'to' => $to, 'rows' => $rows,
            'total_debit' => round($rows->sum('debit'), 2), 'total_credit' => round($rows->sum('credit'), 2)];
    }

    /** Cash and bank money received from / paid to each ledger in a period (transfers between cash and bank left out). */
    private function cashMoves(string $from, string $to)
    {
        $cash = Ledger::whereIn('kind', ['cash', 'bank'])->pluck('id');
        $vids = LedgerEntry::whereIn('ledger_id', $cash)->whereBetween('date', [$from, $to])->distinct()->pluck('voucher_id');
        $roots = $this->groupRoots();
        $out = [];
        LedgerEntry::whereIn('voucher_id', $vids)->with('ledger:id,name,account_group_id')->get()->groupBy('voucher_id')
            ->each(function ($es) use ($cash, $roots, &$out) {
                $net = $es->whereIn('ledger_id', $cash)->sum(fn ($e) => (float) $e->debit - (float) $e->credit);
                if (abs($net) < 0.005) return;   // contra: cash <-> bank
                // only the ledgers on the other side of the cash movement, scaled to the cash actually moved
                // (e.g. a supplier paid 100 with 5 VAT deducted at source shows a payment of 95)
                $side = $es->whereNotIn('ledger_id', $cash)->filter(fn ($e) => ((float) $e->credit - (float) $e->debit) * $net > 0);
                $gross = $side->sum(fn ($e) => abs((float) $e->credit - (float) $e->debit));
                foreach ($side as $e) {
                    $amt = ((float) $e->credit - (float) $e->debit) * abs($net) / $gross;   // + money came in from this ledger
                    if (abs($amt) < 0.005) continue;
                    $k = $e->ledger_id;
                    $out[$k] ??= ['id' => $k, 'name' => $e->ledger->name] + $roots[$e->ledger->account_group_id] + ['receipt' => 0, 'payment' => 0];
                    if ($amt > 0) $out[$k]['receipt'] += $amt; else $out[$k]['payment'] -= $amt;
                }
            });

        return collect($out)->map(fn ($x) => ['receipt' => round($x['receipt'], 2), 'payment' => round($x['payment'], 2)] + $x)->sortBy('name')->values();
    }

    /** Opening / closing balance of all cash and bank ledgers, one row each. */
    private function cashBalances(string $from, string $to)
    {
        return Ledger::whereIn('kind', ['cash', 'bank'])->orderBy('kind')->orderBy('name')->get()->map(function ($l) use ($from, $to) {
            $at = fn ($op, $d) => (float) LedgerEntry::where('ledger_id', $l->id)->where('date', $op, $d)->selectRaw('COALESCE(SUM(debit - credit),0) b')->value('b');

            return ['id' => $l->id, 'name' => $l->name, 'kind' => $l->kind,
                'opening' => round($l->openingSigned() + $at('<', $from), 2), 'closing' => round($l->openingSigned() + $at('<=', $to), 2)];
        })->filter(fn ($x) => $x['opening'] || $x['closing'])->values();
    }

    /** Receipt and payment account: cash / bank opening, receipts and payments by ledger, closing. */
    public function receiptPayment(Request $r)
    {
        [$from, $to] = $this->range($r);
        $moves = $this->cashMoves($from, $to);
        $bal = $this->cashBalances($from, $to);

        return ['from' => $from, 'to' => $to, 'balances' => $bal,
            'receipts' => $moves->where('receipt', '>', 0)->map(fn ($x) => ['id' => $x['id'], 'name' => $x['name'], 'group' => $x['group'], 'amount' => $x['receipt']])->values(),
            'payments' => $moves->where('payment', '>', 0)->map(fn ($x) => ['id' => $x['id'], 'name' => $x['name'], 'group' => $x['group'], 'amount' => $x['payment']])->values(),
            'opening' => round($bal->sum('opening'), 2), 'closing' => round($bal->sum('closing'), 2)];
    }

    /** Cash flow statement (direct method): cash and bank movement split into operating, investing and financing activities. */
    public function cashFlow(Request $r)
    {
        [$from, $to] = $this->range($r);
        $bal = $this->cashBalances($from, $to);
        $kind = fn ($x) => $x['root'] === 'Fixed Assets' || $x['root'] === 'Investments' ? 'investing'
            : (in_array($x['root'], ['Capital Account', 'Loans (Liability)']) ? 'financing' : 'operating');
        $sections = $this->cashMoves($from, $to)->groupBy($kind)->map(fn ($g) => [
            'lines' => $g->map(fn ($x) => ['id' => $x['id'], 'name' => $x['name'], 'group' => $x['group'], 'amount' => round($x['receipt'] - $x['payment'], 2)])
                ->filter(fn ($x) => $x['amount'] != 0)->values(),
            'net' => round($g->sum('receipt') - $g->sum('payment'), 2),
        ]);
        $empty = ['lines' => [], 'net' => 0];

        return ['from' => $from, 'to' => $to,
            'operating' => $sections['operating'] ?? $empty, 'investing' => $sections['investing'] ?? $empty, 'financing' => $sections['financing'] ?? $empty,
            'opening' => round($bal->sum('opening'), 2), 'closing' => round($bal->sum('closing'), 2)];
    }

    /** Value of all stock on a date (weighted average cost, as the stock summary). */
    private function stockValueAt(string $date): float
    {
        if ($date < '1900-01-01') {   // before any movement: item opening stock
            return round(Item::where('item_type', '!=', 'service')->get()->sum(fn ($i) => (float) $i->opening_qty * (float) $i->opening_rate), 2);
        }

        return round(collect($this->stockSummary(new Request(['from' => '1900-01-01', 'to' => $date])))->sum('value'), 2);
    }

    /** Ledgers with their top-level group (section) and movement / balance. */
    private function ledgerBalances(?string $from, string $to)
    {
        $sums = LedgerEntry::where('date', '<=', $to)->when($from, fn ($q) => $q->where('date', '>=', $from))->groupBy('ledger_id')
            ->select('ledger_id', DB::raw('SUM(debit) dr'), DB::raw('SUM(credit) cr'))->get()->keyBy('ledger_id');
        $groups = AccountGroup::get(['id', 'name', 'parent_id', 'nature'])->keyBy('id');
        $root = function ($id) use ($groups) {
            $g = $groups[$id];
            for ($i = 0; $g->parent_id && $i < 20; $i++) $g = $groups[$g->parent_id];

            return $g;
        };

        return Ledger::orderBy('name')->get()->map(function ($l) use ($sums, $groups, $root, $from) {
            // opening balances belong to the balance sheet; a P&L period only counts movement
            $b = ($from ? 0 : $l->openingSigned()) + (float) ($sums[$l->id]->dr ?? 0) - (float) ($sums[$l->id]->cr ?? 0);
            $r = $root($l->account_group_id);

            return ['id' => $l->id, 'name' => $l->name, 'group' => $groups[$l->account_group_id]->name, 'root' => $r->name,
                'nature' => $r->nature, 'balance' => round($b, 2)];
        })->filter(fn ($x) => abs($x['balance']) >= 0.005)->values();
    }

    /** Trading and profit & loss figures for a period. */
    private function pl(string $from, string $to): array
    {
        $rows = $this->ledgerBalances($from, $to)->whereIn('nature', ['income', 'expense']);
        $pick = fn ($fn) => $rows->filter($fn)->map(fn ($x) => ['id' => $x['id'], 'name' => $x['name'], 'group' => $x['group'],
            'amount' => $x['nature'] === 'income' ? -$x['balance'] : $x['balance']])->values();
        $sales = $pick(fn ($x) => $x['root'] === 'Sales Accounts');
        $purchases = $pick(fn ($x) => $x['root'] === 'Purchase Accounts');
        $direct = $pick(fn ($x) => $x['root'] === 'Direct Expenses');
        $directInc = $pick(fn ($x) => $x['root'] === 'Direct Incomes');
        $indirectExp = $pick(fn ($x) => $x['nature'] === 'expense' && ! in_array($x['root'], ['Purchase Accounts', 'Direct Expenses']));
        $indirectInc = $pick(fn ($x) => $x['nature'] === 'income' && ! in_array($x['root'], ['Sales Accounts', 'Direct Incomes']));

        $opening = $this->stockValueAt(\Illuminate\Support\Carbon::parse($from)->subDay()->toDateString());
        $closing = $this->stockValueAt($to);
        $gross = round($sales->sum('amount') + $directInc->sum('amount') + $closing - $opening - $purchases->sum('amount') - $direct->sum('amount'), 2);
        $net = round($gross + $indirectInc->sum('amount') - $indirectExp->sum('amount'), 2);

        return compact('from', 'to', 'opening', 'closing', 'sales', 'purchases', 'direct', 'directInc', 'indirectExp', 'indirectInc', 'gross', 'net')
            + ['opening_stock' => $opening, 'closing_stock' => $closing];
    }

    public function profitLoss(Request $r)
    {
        [$from, $to] = $this->range($r);
        $p = $this->pl($from, $to);
        unset($p['opening'], $p['closing']);

        return $p;
    }

    /**
     * Balance sheet as on a date: asset / liability ledgers by top-level group, closing stock, profit & loss
     * (this fiscal year and earlier years) and the difference left in opening balances (opening stock is part of it).
     */
    public function balanceSheet(Request $r)
    {
        $to = $r->validate(['to' => 'required|date'])['to'];
        $fy = \App\Models\FinancialYear::where('start_date', '<=', $to)->where('end_date', '>=', $to)->first();
        $fyStart = $fy ? $fy->start_date->toDateString() : $to;

        $rows = $this->ledgerBalances(null, $to);
        $side = function ($nature, $sign) use ($rows) {
            return $rows->where('nature', $nature)->groupBy('root')->map(fn ($g, $root) => [
                'group' => $root, 'total' => round($g->sum('balance') * $sign, 2),
                'ledgers' => $g->map(fn ($x) => ['id' => $x['id'], 'name' => $x['name'], 'amount' => round($x['balance'] * $sign, 2)])->values(),
            ])->values();
        };
        $assets = $side('asset', 1);
        $liabilities = $side('liability', -1);

        $closingStock = $this->stockValueAt($to);
        $profitAll = $this->pl('1900-01-01', $to)['net'];
        $profitYear = $this->pl($fyStart, $to)['net'];
        $openingStock = $this->stockValueAt('1899-12-31');
        $openDiff = round(Ledger::get()->sum(fn ($l) => $l->openingSigned()) + $openingStock, 2);

        $totalA = round($assets->sum('total') + $closingStock + ($openDiff < 0 ? -$openDiff : 0), 2);
        $totalL = round($liabilities->sum('total') + $profitAll + ($openDiff > 0 ? $openDiff : 0), 2);

        return ['to' => $to, 'fy_start' => $fyStart, 'assets' => $assets, 'liabilities' => $liabilities, 'closing_stock' => $closingStock,
            'profit_year' => $profitYear, 'profit_before' => round($profitAll - $profitYear, 2), 'opening_difference' => $openDiff,
            'total_assets' => $totalA, 'total_liabilities' => $totalL];
    }

    /** Income and expense booked to each cost centre in a period, ledger by ledger. */
    public function costCentres(Request $r)
    {
        [$from, $to] = $this->range($r);
        $rows = DB::table('ledger_entries as e')->join('ledgers as l', 'l.id', '=', 'e.ledger_id')
            ->join('account_groups as g', 'g.id', '=', 'l.account_group_id')
            ->where('e.company_id', $r->user()->company_id)->whereNotNull('e.cost_centre_id')->whereBetween('e.date', [$from, $to])
            ->groupBy('e.cost_centre_id', 'l.id', 'l.name', 'g.nature')
            ->selectRaw('e.cost_centre_id, l.id ledger_id, l.name, g.nature, SUM(e.debit) dr, SUM(e.credit) cr')->get();
        $centres = \App\Models\CostCentre::orderBy('name')->get(['id', 'name', 'category']);

        return $centres->map(function ($c) use ($rows) {
            $mine = $rows->where('cost_centre_id', $c->id);
            $ledgers = $mine->map(fn ($x) => ['id' => $x->ledger_id, 'name' => $x->name, 'nature' => $x->nature,
                'amount' => round($x->nature === 'income' ? $x->cr - $x->dr : $x->dr - $x->cr, 2)])->values();
            $income = round($ledgers->where('nature', 'income')->sum('amount'), 2);
            $expense = round($ledgers->where('nature', '!=', 'income')->sum('amount'), 2);

            return ['id' => $c->id, 'name' => $c->name, 'category' => $c->category, 'income' => $income, 'expense' => $expense,
                'net' => round($income - $expense, 2), 'ledgers' => $ledgers];
        })->filter(fn ($c) => $c['ledgers']->isNotEmpty())->values();
    }

    /** Batch-wise stock with expiry: expired, expiring within `days`, or all with stock. */
    public function batches(Request $r)
    {
        $d = $r->validate(['days' => 'nullable|integer|min:0|max:3650', 'show' => 'nullable|in:all,expiring,expired', 'as_on' => 'nullable|date']);
        $asOn = $d['as_on'] ?? now()->toDateString();
        $days = (int) ($d['days'] ?? 90);
        $qty = DB::table('voucher_lines as l')->join('vouchers as v', 'v.id', '=', 'l.voucher_id')
            ->where('v.company_id', $r->user()->company_id)->where('v.status', '!=', 'cancelled')->whereNotNull('l.batch_id')
            ->where('v.date', '<=', $asOn)->groupBy('l.batch_id')->selectRaw('l.batch_id, SUM(l.stock_qty) q')->pluck('q', 'batch_id');

        return \App\Models\Batch::with('item:id,code,name,unit_id', 'item.unit:id,name')->orderByRaw('expiry_date IS NULL')->orderBy('expiry_date')->get()
            ->map(function ($b) use ($qty, $asOn) {
                $left = $b->expiry_date ? (int) \Illuminate\Support\Carbon::parse($asOn)->diffInDays($b->expiry_date, false) : null;

                return ['id' => $b->id, 'item' => $b->item->name, 'code' => $b->item->code, 'unit' => $b->item->unit?->name, 'batch_no' => $b->batch_no,
                    'mfg_date' => $b->mfg_date?->toDateString(), 'expiry_date' => $b->expiry_date?->toDateString(), 'status' => $b->status,
                    'stock' => round((float) ($qty[$b->id] ?? 0), 3), 'days_left' => $left];
            })
            ->filter(fn ($x) => match ($d['show'] ?? 'all') {
                'expired' => $x['days_left'] !== null && $x['days_left'] < 0 && $x['stock'] > 0,
                'expiring' => $x['days_left'] !== null && $x['days_left'] >= 0 && $x['days_left'] <= $days && $x['stock'] > 0,
                default => true,
            })->values();
    }

    /** Ageing buckets in days from the bill date. */
    public const AGEING = [['0-30', 0, 30], ['31-60', 31, 60], ['61-90', 61, 90], ['91-180', 91, 180], ['180+', 181, PHP_INT_MAX]];

    /**
     * Party outstanding as on a date: ledger balance, bill-wise dues (bill - credit/debit notes - payments
     * made against it) aged by bill date, and the part not tied to a bill (opening / on-account).
     */
    public function outstanding(Request $r)
    {
        $d = $r->validate(['type' => 'required|in:customer,supplier', 'as_on' => 'required|date',
            'party_id' => 'nullable|integer', 'all' => 'nullable|boolean']);
        $asOn = $d['as_on'];
        $cust = $d['type'] === 'customer';
        $sign = $cust ? 1 : -1;   // receivable = Dr balance, payable = Cr balance

        $parties = Ledger::where('kind', $d['type'])->when($d['party_id'] ?? null, fn ($q, $id) => $q->whereKey($id))
            ->orderBy('name')->get(['id', 'name', 'bin', 'phone', 'city', 'credit_limit', 'opening_balance', 'opening_is_debit']);
        $ids = $parties->pluck('id');
        $sums = LedgerEntry::whereIn('ledger_id', $ids)->where('date', '<=', $asOn)->groupBy('ledger_id')
            ->selectRaw('ledger_id, SUM(debit - credit) b')->pluck('b', 'ledger_id');

        $billTypes = $cust ? [Voucher::SALES] : [Voucher::PURCHASE, Voucher::IMPORT];
        $noteType = $cust ? Voucher::CREDIT_NOTE : Voucher::DEBIT_NOTE;
        $bills = Voucher::whereIn('vtype', $billTypes)->whereIn('party_id', $ids)->where('status', '!=', 'cancelled')
            ->where('date', '<=', $asOn)->orderBy('date')->orderBy('id')
            ->get(['id', 'vtype', 'number', 'date', 'party_id', 'net_amount', 'total_value', 'supplier_challan_no']);
        $billIds = $bills->pluck('id');
        // credit / debit notes reduce the invoice they are issued against
        $notes = Voucher::where('vtype', $noteType)->whereIn('against_id', $billIds)->where('status', '!=', 'cancelled')
            ->where('date', '<=', $asOn)->groupBy('against_id')
            // an import debit note gives back only the assessable value to the supplier
            ->selectRaw("against_id, SUM(CASE WHEN supply_type = 'import' THEN total_value + add_amount - less_amount ELSE net_amount END) a")->pluck('a', 'against_id');
        $settled = \App\Models\AccountLine::query()->join('vouchers as v', 'v.id', '=', 'account_lines.voucher_id')
            ->where('v.status', '!=', 'cancelled')->where('v.date', '<=', $asOn)->whereIn('account_lines.against_id', $billIds)
            ->groupBy('account_lines.against_id')
            ->selectRaw('account_lines.against_id, SUM(account_lines.debit) dr, SUM(account_lines.credit) cr')->get()->keyBy('against_id');

        $asOnDate = \Illuminate\Support\Carbon::parse($asOn);
        $byParty = $bills->groupBy('party_id');
        $rows = $parties->map(function ($p) use ($sums, $sign, $byParty, $notes, $settled, $cust, $asOnDate) {
            $balance = round($sign * ($p->openingSigned() + (float) ($sums[$p->id] ?? 0)), 2);
            $buckets = array_fill_keys(array_column(self::AGEING, 0), 0.0);
            $open = [];
            foreach ($byParty[$p->id] ?? [] as $b) {
                // an import bill is owed to the supplier only for its assessable value; duties went elsewhere
                $amount = $b->vtype === Voucher::IMPORT ? (float) $b->total_value : (float) $b->net_amount;
                $s = $settled[$b->id] ?? null;
                $paid = $s ? ($cust ? $s->cr - $s->dr : $s->dr - $s->cr) : 0;
                $note = (float) ($notes[$b->id] ?? 0);
                $due = round($amount - $note - $paid, 2);
                if (abs($due) < 0.005) continue;
                $days = (int) $b->date->diffInDays($asOnDate);
                // an over-settled bill is an advance, not an overdue amount
                foreach (self::AGEING as [$k, $lo, $hi]) {
                    if ($due > 0 && $days >= $lo && $days <= $hi) $buckets[$k] += $due;
                }
                $open[] = ['id' => $b->id, 'vtype' => $b->vtype, 'number' => $b->number, 'date' => $b->date->toDateString(),
                    'ref' => $b->supplier_challan_no, 'amount' => round($amount, 2), 'notes' => round($note, 2),
                    'settled' => round((float) $paid, 2), 'due' => $due, 'days' => $days];
            }
            $billsDue = round(array_sum(array_filter(array_column($open, 'due'), fn ($x) => $x > 0)), 2);

            return ['party_id' => $p->id, 'name' => $p->name, 'bin' => $p->bin, 'phone' => $p->phone, 'city' => $p->city,
                'credit_limit' => (float) $p->credit_limit, 'balance' => $balance, 'bills_due' => $billsDue,
                // opening balance, on-account payments, advances and over-settled bills
                'unallocated' => round($balance - $billsDue, 2),
                'buckets' => array_map(fn ($v) => round($v, 2), $buckets),
                'oldest_days' => ($pos = array_filter($open, fn ($x) => $x['due'] > 0)) ? max(array_column($pos, 'days')) : null,
                'over_limit' => $cust && $p->credit_limit > 0 && $balance > $p->credit_limit,
                'bills' => $open];
        });
        if (empty($d['all'])) $rows = $rows->filter(fn ($x) => abs($x['balance']) >= 0.005 || $x['bills'])->values();

        $tot = ['balance' => 0, 'bills_due' => 0, 'unallocated' => 0, 'buckets' => array_fill_keys(array_column(self::AGEING, 0), 0)];
        foreach ($rows as $x) {
            foreach (['balance', 'bills_due', 'unallocated'] as $k) $tot[$k] = round($tot[$k] + $x[$k], 2);
            foreach ($x['buckets'] as $k => $v) $tot['buckets'][$k] = round($tot['buckets'][$k] + $v, 2);
        }

        return ['type' => $d['type'], 'as_on' => $asOn, 'buckets' => array_column(self::AGEING, 0), 'rows' => $rows, 'total' => $tot];
    }

    /**
     * Mushak-6.10: purchase and sale invoices of a period whose single-invoice value is above the
     * threshold (Tk 2,00,000 by default). Value tested = invoice total including SD and VAT.
     */
    public function mushak610(Request $r)
    {
        [$from, $to] = $this->range($r);
        $limit = (float) ($r->validate(['threshold' => 'nullable|numeric|min:0'])['threshold'] ?? 200000);
        $pick = fn (array $types) => Voucher::whereIn('vtype', $types)->where('status', 'approved')
            ->whereBetween('date', [$from, $to])->where('net_amount', '>', $limit)
            ->orderBy('date')->orderBy('id')
            ->get(['id', 'vtype', 'number', 'date', 'party_name', 'party_bin', 'party_nid', 'party_address', 'supplier_challan_no', 'supplier_challan_date',
                'total_value', 'total_sd', 'total_vat', 'net_amount'])
            ->map(fn ($v) => [
                'voucher_id' => $v->id, 'vtype' => $v->vtype, 'number' => $v->number,
                // a purchase is identified by the seller's own invoice / challan number
                'invoice_no' => $v->vtype === Voucher::SALES ? $v->number : ($v->supplier_challan_no ?: $v->number),
                'invoice_date' => ($v->vtype === Voucher::SALES ? $v->date : ($v->supplier_challan_date ?? $v->date))->toDateString(),
                'party_name' => $v->party_name, 'party_bin' => $v->party_bin ?: $v->party_nid, 'party_address' => $v->party_address,
                'value' => (float) $v->total_value + (float) $v->total_sd, 'vat' => (float) $v->total_vat, 'total' => (float) $v->net_amount,
            ])->values();

        return ['from' => $from, 'to' => $to, 'threshold' => $limit,
            'purchases' => $pick([Voucher::PURCHASE]), 'sales' => $pick([Voucher::SALES])];
    }
    /**
     * Chak forms of rule 7 and the input / output statements, as NBR lays them out:
     * ka = goods transferred between units (Mushak-6.5), kha = supplies of each unit with their taxes (Mushak-6.3),
     * 1 = purchase and use of inputs, 2 = production and supply. 1 and 2 are company-wide: stock value is kept per company.
     */
    public function chak(Request $r, string $form)
    {
        abort_unless(in_array($form, ['ka', 'kha', '1', '2'], true), 404);
        [$from, $to] = $this->range($r);
        $branch = $r->validate(['branch_id' => 'nullable|integer'])['branch_id'] ?? null;
        $branches = \App\Models\Branch::orderByDesc('is_head_office')->orderBy('name')->get(['id', 'name', 'address'])->keyBy('id');
        $rows = match ($form) {
            'ka' => $this->chakTransfers($from, $to, $branch, $branches),
            'kha' => $this->chakSupplies($from, $to, $branch, $branches),
            '1' => $this->chakInputs($from, $to),
            '2' => $this->chakOutputs($from, $to),
        };

        return ['form' => $form, 'from' => $from, 'to' => $to, 'branch_id' => $branch, 'branches' => $branches->values(), 'rows' => $rows];
    }

    /** Chak-Ka: every line of the approved transfers whose two locations belong to different units. */
    private function chakTransfers(string $from, string $to, $branch, $branches)
    {
        $unit = fn ($l) => ['name' => $branches[$l->branch_id]->name ?? $l->name, 'address' => $branches[$l->branch_id]->address ?? null];

        return \App\Models\StockTransfer::with('fromLocation:id,name,branch_id', 'toLocation:id,name,branch_id', 'lines.item:id,name,unit_id', 'lines.item.unit:id,name')
            ->where('status', 'approved')->whereBetween('date', [$from, $to])->orderBy('date')->orderBy('id')->get()
            ->filter(fn ($t) => $t->fromLocation->branch_id !== $t->toLocation->branch_id
                && (! $branch || in_array((int) $branch, [$t->fromLocation->branch_id, $t->toLocation->branch_id], true)))
            ->flatMap(fn ($t) => $t->lines->map(fn ($l) => [
                'id' => $t->id, 'number' => $t->number, 'date' => $t->date->toDateString(),
                'from_unit' => $unit($t->fromLocation), 'to_unit' => $unit($t->toLocation),
                'item' => $l->item->name, 'unit' => $l->item->unit?->name, 'qty' => (float) $l->qty,
                'value' => (float) $l->value, 'tax' => (float) $l->tax_amount,
            ]))->values();
    }

    /** Chak-Kha: every line of the approved sales invoices and (as minus) credit notes, with the supplying unit. */
    private function chakSupplies(string $from, string $to, $branch, $branches)
    {
        return Voucher::with('lines.item:id,name,unit_id', 'lines.item.unit:id,name')->whereIn('vtype', [Voucher::SALES, Voucher::CREDIT_NOTE])
            ->where('status', 'approved')->whereBetween('date', [$from, $to])->when($branch, fn ($q) => $q->where('branch_id', $branch))
            ->orderBy('date')->orderBy('id')->get()
            ->flatMap(function ($v) use ($branches) {
                $s = $v->vtype === Voucher::CREDIT_NOTE ? -1 : 1;
                $b = $branches[$v->branch_id] ?? null;

                return $v->lines->map(function ($l) use ($v, $s, $b) {
                    $specific = $l->vat_type === 'specific';
                    $vat = $s * (float) $l->vat_amount; $sd = $s * (float) $l->sd_amount;

                    return ['voucher_id' => $v->id, 'vtype' => $v->vtype, 'number' => $v->number, 'date' => $v->date->toDateString(),
                        'unit_name' => $b?->name, 'unit_address' => $b?->address, 'branch_id' => $v->branch_id,
                        'item' => $l->item->name, 'unit' => $l->item->unit?->name, 'qty' => $s * (float) $l->qty, 'value' => $s * (float) $l->base_amount,
                        'vat' => $specific ? 0 : $vat, 'sd' => $sd, 'specific' => $specific ? $vat : 0, 'tax' => round($vat + $sd, 2)];
                });
            })->values();
    }

    /** supply_type of the bills behind some register rows: [voucher id => type] (a note keeps the type of its invoice). */
    private function supplyTypes(array $books): array
    {
        $ids = collect($books)->flatMap(fn ($b) => collect($b['rows'])->whereNotIn('vtype', ['DISPOSAL', 'PRODUCTION', 'CONTRACT'])->pluck('voucher_id'))->unique();

        return Voucher::whereIn('id', $ids)->pluck('supply_type', 'id')->all();
    }

    private function chakBooks(array $types, string $from, string $to): array
    {
        return Item::with('unit')->whereIn('item_type', $types)->orderBy('name')->get()->map(fn ($i) => $this->bookFor($i, '6.2.1', $from, $to))->all();
    }

    /** Chak-1: inputs - opening, purchases (import / local registered / local unregistered, less returns), total, used, closing. */
    private function chakInputs(string $from, string $to): array
    {
        $books = $this->chakBooks(['raw'], $from, $to);
        $type = $this->supplyTypes($books);
        $out = [];
        foreach ($books as $b) {
            $c = array_fill_keys(['import', 'registered', 'unregistered'], ['qty' => 0.0, 'value' => 0.0]);
            $used = $other = ['qty' => 0.0, 'value' => 0.0];
            foreach ($b['rows'] as $x) {
                $buy = in_array($x['vtype'], [Voucher::PURCHASE, Voucher::IMPORT, Voucher::DEBIT_NOTE], true) || $x['qty'] > 0;
                if ($buy) {
                    $import = $x['vtype'] === Voucher::IMPORT || ($x['vtype'] === Voucher::DEBIT_NOTE && ($type[$x['voucher_id']] ?? '') === 'import');
                    $k = $import ? 'import' : ($x['party_bin'] ? 'registered' : 'unregistered');
                    $c[$k]['qty'] += $x['qty'];
                    $c[$k]['value'] += $x['move_value'];
                    continue;
                }
                $used['qty'] -= $x['qty'];
                $used['value'] -= $x['move_value'];
                if ($x['vtype'] !== 'PRODUCTION') $other['qty'] -= $x['qty'];
            }
            $open = ['qty' => $b['opening_qty'], 'value' => $b['opening_value']];
            $total = ['qty' => $open['qty'], 'value' => $open['value']];
            foreach ($c as $x) { $total['qty'] += $x['qty']; $total['value'] += $x['value']; }
            $out[] = $this->chakRow($b, ['opening' => $open] + $c + ['total' => $total, 'used' => $used], $other['qty']);
        }

        return array_values(array_filter($out));
    }

    /** Chak-2: goods - opening, production (and other receipts), total, supply local / export at sale value, total supply, closing. */
    private function chakOutputs(string $from, string $to): array
    {
        $books = $this->chakBooks(['finished', 'trading'], $from, $to);
        $type = $this->supplyTypes($books);
        $out = [];
        foreach ($books as $b) {
            $in = $local = $export = ['qty' => 0.0, 'value' => 0.0];
            $other = 0.0;
            foreach ($b['rows'] as $x) {
                if (in_array($x['vtype'], [Voucher::SALES, Voucher::CREDIT_NOTE], true)) {
                    $s = $x['vtype'] === Voucher::CREDIT_NOTE ? -1 : 1;
                    $to2 = in_array($type[$x['voucher_id']] ?? 'local', ['export', 'deemed_export'], true) ? 'export' : 'local';
                    $$to2['qty'] -= $x['qty'];
                    $$to2['value'] += $s * $x['value'];
                } elseif ($x['qty'] > 0 || $x['vtype'] === Voucher::DEBIT_NOTE) {
                    $in['qty'] += $x['qty'];
                    $in['value'] += $x['move_value'];
                } else {
                    $other -= $x['qty'];
                }
            }
            $open = ['qty' => $b['opening_qty'], 'value' => $b['opening_value']];
            $out[] = $this->chakRow($b, ['opening' => $open, 'production' => $in,
                'total' => ['qty' => $open['qty'] + $in['qty'], 'value' => $open['value'] + $in['value']],
                'local' => $local, 'export' => $export,
                'supply' => ['qty' => $local['qty'] + $export['qty'], 'value' => $local['value'] + $export['value']]], $other);
        }

        return array_values(array_filter($out));
    }

    /** One item row of Chak-1 / 2; null when nothing was in stock and nothing moved. */
    private function chakRow(array $b, array $cols, float $other): ?array
    {
        $cols['closing'] = ['qty' => $b['closing_qty'], 'value' => $b['closing_value']];
        $cols = array_map(fn ($c) => ['qty' => round($c['qty'], 3), 'value' => round($c['value'], 2)], $cols);
        if (! count($b['rows']) && ! $cols['opening']['qty']) return null;

        return ['item_id' => $b['item']->id, 'item' => $b['item']->name, 'unit' => $b['item']->unit?->name, 'cols' => $cols, 'other_qty' => round($other, 3)];
    }

    /** Mushak-7.1 (rule 45): imports on which supplementary duty was paid and the exports the adjustment is claimed for. */
    public function mushak71(Request $r)
    {
        [$from, $to] = $this->range($r);
        $pick = fn ($q) => $q->where('status', 'approved')->whereBetween('date', [$from, $to])->orderBy('date')->orderBy('id')->with('lines.item.unit')->get()
            ->map(fn ($v) => [
                'id' => $v->id, 'vtype' => $v->vtype, 'number' => $v->number, 'party_name' => $v->party_name,
                // an import is known by its Bill of Entry, an export by the Bill of Export number kept in the reference
                'bill_no' => ($v->vtype === Voucher::SALES ? $v->reference : $v->supplier_challan_no) ?: $v->number,
                'bill_date' => ($v->vtype === Voucher::SALES ? $v->date : ($v->supplier_challan_date ?? $v->date))->toDateString(),
                'sd' => (float) $v->total_sd,
                'lines' => $v->lines->filter(fn ($l) => $v->vtype === Voucher::SALES || $l->sd_amount > 0)->map(fn ($l) => [
                    'id' => $l->id, 'hs_code' => $l->item?->hs_code, 'item' => $l->item?->name ?: $l->description,
                    'qty' => (float) $l->qty, 'unit' => $l->item?->unit?->name, 'sd' => (float) $l->sd_amount])->values(),
            ])->values();

        return ['from' => $from, 'to' => $to,
            'imports' => $pick(Voucher::where('vtype', Voucher::IMPORT)->where('total_sd', '>', 0)),
            'exports' => $pick(Voucher::where('vtype', Voucher::SALES)->whereIn('supply_type', ['export', 'deemed_export']))];
    }
}
