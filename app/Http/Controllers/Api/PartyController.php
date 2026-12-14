<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AccountLine;
use App\Models\ContractChallan;
use App\Models\Ledger;
use App\Models\LedgerEntry;
use App\Models\SalesOrder;
use App\Models\Voucher;
use Illuminate\Http\Request;

/**
 * Customer / supplier profile: the party's details, balance and every document issued to or received from it.
 * Customer: sales invoices (Mushak-6.3), delivery challans, credit notes, sales orders, receipts, contract challans.
 * Supplier: purchase invoices, purchase challans, goods received notes, debit notes, payments, contract challans.
 */
class PartyController extends Controller
{
    private const LIMIT = 300;

    public function profile(Request $r, int $id)
    {
        $d = $r->validate(['from' => 'nullable|date', 'to' => 'nullable|date']);
        $from = $d['from'] ?? null;
        $to = $d['to'] ?? null;
        $p = Ledger::whereIn('kind', ['customer', 'supplier'])->findOrFail($id);
        $cust = $p->kind === 'customer';
        $range = fn ($q) => $q->when($from, fn ($q) => $q->where('date', '>=', $from))->when($to, fn ($q) => $q->where('date', '<=', $to));

        $lines = ['lines:id,voucher_id,sl,item_id,description,qty,rate,base_amount,sd_amount,vat_amount,net_amount', 'lines.item:id,code,name,unit_id', 'lines.item.unit:id,name'];
        $cols = ['id', 'vtype', 'number', 'date', 'party_id', 'against_id', 'supplier_challan_no', 'supplier_challan_date', 'vehicle_no', 'delivery_date',
            'destination', 'reference', 'reason', 'total_qty', 'total_value', 'total_sd', 'total_vat', 'net_amount', 'status', 'supply_type', 'sales_order_id', 'location_id'];
        $vouchers = fn (array $types) => $range(Voucher::whereIn('vtype', $types)->where('party_id', $p->id))
            ->with(array_merge($lines, ['against:id,number,date', 'location:id,name']))
            ->orderByDesc('date')->orderByDesc('id')->limit(self::LIMIT)->get($cols);

        // balance: opening + posted entries up to the end of the period (receivable = Dr, payable = Cr)
        $posted = (float) LedgerEntry::where('ledger_id', $p->id)->when($to, fn ($q) => $q->where('date', '<=', $to))->sum(\DB::raw('debit - credit'));
        $balance = round(($cust ? 1 : -1) * ($p->openingSigned() + $posted), 2);

        // money received from / paid to the party (receipt, payment and journal vouchers touching its ledger)
        $settlements = AccountLine::query()->join('vouchers as v', 'v.id', '=', 'account_lines.voucher_id')
            ->where('account_lines.ledger_id', $p->id)->where('v.company_id', $p->company_id)
            ->when($from, fn ($q) => $q->where('v.date', '>=', $from))->when($to, fn ($q) => $q->where('v.date', '<=', $to))
            ->leftJoin('vouchers as b', 'b.id', '=', 'account_lines.against_id')
            ->orderByDesc('v.date')->orderByDesc('v.id')->limit(self::LIMIT)
            ->get(['v.id', 'v.vtype', 'v.number', 'v.date', 'v.status', 'v.narration', 'account_lines.debit', 'account_lines.credit',
                'account_lines.note', 'b.number as against_number']);

        $contracts = $range(ContractChallan::where('party_id', $p->id))->with(['lines:id,contract_challan_id,sl,item_id,description,qty,rate,value', 'lines.item:id,code,name,unit_id', 'lines.item.unit:id,name'])
            ->orderByDesc('date')->orderByDesc('id')->limit(self::LIMIT)->get();

        $live = fn ($c) => $c->where('status', '!=', 'cancelled');
        $out = [
            'party' => $p->only(['id', 'name', 'kind', 'party_type', 'bin', 'tin', 'nid', 'address', 'city', 'contact_person', 'phone', 'email',
                'credit_limit', 'opening_balance', 'opening_is_debit', 'is_active']),
            'period' => ['from' => $from, 'to' => $to],
            'contract_challans' => $contracts,
            'settlements' => $settlements,
        ];

        if ($cust) {
            $sales = $vouchers([Voucher::SALES]);
            $notes = $vouchers([Voucher::CREDIT_NOTE]);
            $orders = $range(SalesOrder::where('party_id', $p->id))->orderByDesc('date')->orderByDesc('id')->limit(self::LIMIT)->get();
            $received = $settlements->where('status', '!=', 'cancelled')->sum(fn ($s) => $s->credit - $s->debit);
            $out += [
                'sales_invoices' => $sales,
                // one delivery challan per product line of each sales invoice (Mushak-6.3), quantity only
                'delivery_challans' => $sales->flatMap(fn ($v) => $v->lines->map(fn ($l) => [
                    'challan_no' => $v->number.'-DC'.$l->sl, 'voucher_id' => $v->id, 'invoice_no' => $v->number, 'sl' => $l->sl,
                    'date' => ($v->delivery_date ?? $v->date)?->toDateString(), 'invoice_date' => $v->date?->toDateString(),
                    'item' => $l->item ? ['code' => $l->item->code, 'name' => $l->item->name, 'unit' => $l->item->unit?->name] : null,
                    'description' => $l->description, 'qty' => $l->qty, 'vehicle_no' => $v->vehicle_no, 'destination' => $v->destination,
                    'location' => $v->location?->name, 'status' => $v->status,
                ]))->values(),
                'credit_notes' => $notes,
                'sales_orders' => $orders,
                'summary' => [
                    'balance' => $balance, 'balance_label' => $balance >= 0 ? 'Receivable' : 'Advance received',
                    'invoiced' => round($live($sales)->sum('net_amount'), 2), 'vat' => round($live($sales)->sum('total_vat'), 2),
                    'returned' => round($live($notes)->sum('net_amount'), 2), 'received' => round($received, 2),
                    'invoices' => $live($sales)->count(), 'orders' => $orders->count(),
                ],
            ];
        } else {
            $bills = $vouchers([Voucher::PURCHASE, Voucher::IMPORT]);
            $notes = $vouchers([Voucher::DEBIT_NOTE]);
            $paid = $settlements->where('status', '!=', 'cancelled')->sum(fn ($s) => $s->debit - $s->credit);
            $out += [
                'purchase_invoices' => $bills,
                // the supplier's own challan / bill number recorded on the purchase
                'purchase_challans' => $bills->filter(fn ($v) => $v->supplier_challan_no)->values(),
                // goods received note: printed from the purchase, which brings the goods into stock
                'goods_receipts' => $bills,
                'debit_notes' => $notes,
                'summary' => [
                    'balance' => $balance, 'balance_label' => $balance >= 0 ? 'Payable' : 'Advance paid',
                    // an import bill is owed to the supplier only for its assessable value; duties went to customs
                    'invoiced' => round($live($bills)->sum(fn ($v) => $v->vtype === Voucher::IMPORT ? $v->total_value : $v->net_amount), 2),
                    'vat' => round($live($bills)->sum('total_vat'), 2),
                    'returned' => round($live($notes)->sum('net_amount'), 2), 'paid' => round($paid, 2),
                    'invoices' => $live($bills)->count(),
                ],
            ];
        }

        return $out;
    }
}
