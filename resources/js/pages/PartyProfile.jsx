import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { dmy, money, qty } from '../lib/format';
import { Empty, Field, PageHeader, Spinner, StatusBadge } from '../components/ui';

const DIR = {
    send: 'Inputs sent to contract manufacturer', receive_back: 'Produced goods received back',
    receive: 'Inputs received from owner', return: 'Produced goods returned to owner', return_inputs: 'Unused inputs returned to owner',
};
const VSLUG = { SALES: 'sales', PURCHASE: 'purchase', IMPORT: 'import', CREDIT_NOTE: 'credit-note', DEBIT_NOTE: 'debit-note', RECEIPT: 'receipt', PAYMENT: 'payment', JOURNAL: 'journal', CONTRA: 'contra' };
const itemLabel = (i) => (i ? `${i.code} - ${i.name}` : '');

/** Voucher list with expandable product lines. */
function VoucherTable({ rows, cols, link, open, setOpen }) {
    if (!rows.length) return <Empty />;
    return (
        <table className="tbl">
            <thead><tr><th></th>{cols.map(([h, , c]) => <th key={h} className={c}>{h}</th>)}<th>Status</th><th></th></tr></thead>
            <tbody>
                {rows.map((v) => (
                    <Fragment key={v.id}>
                        <tr className={v.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                            <td><button className="text-brand-600" onClick={() => setOpen(open === v.id ? null : v.id)} title="Products">{open === v.id ? '▾' : '▸'}</button></td>
                            {cols.map(([h, f, c]) => <td key={h} className={c}>{f(v)}</td>)}
                            <td><StatusBadge status={v.status} /></td>
                            <td className="whitespace-nowrap">{link(v)}</td>
                        </tr>
                        {open === v.id && (
                            <tr><td></td><td colSpan={cols.length + 2} className="bg-slate-50">
                                <table className="w-full text-xs">
                                    <thead><tr className="text-left text-slate-500"><th>SL</th><th>Product</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Value</th><th className="text-right">VAT</th><th className="text-right">Total</th></tr></thead>
                                    <tbody>
                                        {(v.lines || []).map((l) => (
                                            <tr key={l.id}><td>{l.sl}</td><td>{itemLabel(l.item)}{l.description ? ` - ${l.description}` : ''}</td>
                                                <td className="text-right">{qty(l.qty)} {l.item?.unit?.name}</td><td className="text-right">{money(l.rate)}</td>
                                                <td className="text-right">{money(l.base_amount)}</td><td className="text-right">{money(l.vat_amount)}</td><td className="text-right">{money(l.net_amount)}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            </td></tr>
                        )}
                    </Fragment>
                ))}
            </tbody>
        </table>
    );
}

function Card({ label, value, tone = '' }) {
    return <div className="card p-3"><div className="text-xs text-slate-500">{label}</div><div className={`text-lg font-semibold ${tone}`}>{value}</div></div>;
}

export default function PartyProfile() {
    const { id } = useParams();
    const [f, setF] = useState({ from: '', to: '' });
    const [d, setD] = useState(null);
    const [err, setErr] = useState('');
    const [tab, setTab] = useState(null);
    const [open, setOpen] = useState(null);

    useEffect(() => {
        setD(null); setErr('');
        api.get(`/parties/${id}/profile`, { params: f }).then((r) => setD(r.data)).catch((x) => setErr(errorOf(x).message));
    }, [id, f]);

    if (err) return <Empty text={err} />;
    if (!d) return <Spinner />;
    const p = d.party;
    const cust = p.kind === 'customer';
    const s = d.summary;

    const view = (slug, v, label = 'View') => <Link to={`/vouchers/${slug}/${v.id}`}>{label}</Link>;
    const amount = (v) => money(v.vtype === 'IMPORT' ? v.total_value : v.net_amount);
    const billCols = [['No', (v) => v.number], ['Date', (v) => dmy(v.date)], ['Qty', (v) => qty(v.total_qty), 'num'], ['Value', (v) => money(v.total_value), 'num'],
        ['VAT', (v) => money(v.total_vat), 'num'], ['Amount', amount, 'num']];

    const settlementTable = (
        d.settlements.length === 0 ? <Empty /> : (
            <table className="tbl">
                <thead><tr><th>No</th><th>Date</th><th>Type</th><th>Against Bill</th><th>Note</th><th className="num">{cust ? 'Received' : 'Paid'}</th><th>Status</th></tr></thead>
                <tbody>
                    {d.settlements.map((x, i) => (
                        <tr key={i} className={x.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                            <td><Link to={`/vouchers/${VSLUG[x.vtype]}/${x.id}`}>{x.number}</Link></td><td>{dmy(x.date)}</td><td>{x.vtype}</td>
                            <td>{x.against_number}</td><td>{x.note || x.narration}</td>
                            <td className="num">{money(cust ? x.credit - x.debit : x.debit - x.credit)}</td><td><StatusBadge status={x.status} /></td>
                        </tr>
                    ))}
                </tbody>
            </table>
        )
    );

    const contractTable = (
        d.contract_challans.length === 0 ? <Empty /> : (
            <table className="tbl">
                <thead><tr><th>Challan No</th><th>Date</th><th>Type</th><th>Their Challan</th><th>Contract No</th><th>Products</th><th className="num">Qty</th><th>Status</th></tr></thead>
                <tbody>
                    {d.contract_challans.map((c) => (
                        <tr key={c.id} className={c.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                            <td><Link to={`/contract-challans/${c.id}`}>{c.number}</Link></td><td>{dmy(c.date)}</td><td>{DIR[c.direction]}</td>
                            <td>{c.party_challan_no}</td><td>{c.contract_no}</td>
                            <td className="text-xs">{c.lines.map((l) => `${l.item?.name} ${qty(l.qty)} ${l.item?.unit?.name || ''}`).join('; ')}</td>
                            <td className="num">{qty(c.total_qty)}</td><td><StatusBadge status={c.status} /></td>
                        </tr>
                    ))}
                </tbody>
            </table>
        )
    );

    const tabs = cust ? [
        ['sales', `Sales Invoices (${d.sales_invoices.length})`, <VoucherTable key="s" rows={d.sales_invoices} open={open} setOpen={setOpen}
            cols={[...billCols.slice(0, 2), ['Sales Order / PO', (v) => v.reference], ...billCols.slice(2)]}
            link={(v) => <>{view('sales', v, 'Mushak-6.3')}</>} />],
        ['challans', `Delivery Challans (${d.delivery_challans.length})`, d.delivery_challans.length === 0 ? <Empty key="c" /> : (
            <table key="c" className="tbl">
                <thead><tr><th>Challan No</th><th>Date</th><th>Tax Invoice (6.3)</th><th>Product</th><th className="num">Quantity</th><th>Vehicle</th><th>Deliver to</th><th>Status</th><th></th></tr></thead>
                <tbody>
                    {d.delivery_challans.map((c) => (
                        <tr key={c.challan_no} className={c.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                            <td>{c.challan_no}</td><td>{dmy(c.date)}</td><td><Link to={`/vouchers/sales/${c.voucher_id}`}>{c.invoice_no}</Link></td>
                            <td>{itemLabel(c.item)}{c.description ? ` - ${c.description}` : ''}</td><td className="num">{qty(c.qty)} {c.item?.unit}</td>
                            <td>{c.vehicle_no}</td><td>{c.destination}</td><td><StatusBadge status={c.status} /></td>
                            <td><Link to={`/vouchers/sales/${c.voucher_id}?doc=challan&line=${c.sl}`}>Print</Link></td>
                        </tr>
                    ))}
                </tbody>
            </table>
        )],
        ['notes', `Credit Notes (${d.credit_notes.length})`, <VoucherTable key="n" rows={d.credit_notes} open={open} setOpen={setOpen}
            cols={[...billCols.slice(0, 2), ['Against Invoice', (v) => v.against?.number], ['Reason', (v) => v.reason], ...billCols.slice(2)]} link={(v) => view('credit-note', v)} />],
        ['orders', `Sales Orders (${d.sales_orders.length})`, d.sales_orders.length === 0 ? <Empty key="o" /> : (
            <table key="o" className="tbl">
                <thead><tr><th>Order No</th><th>Date</th><th>Customer PO</th><th>Delivery</th><th className="num">Amount</th><th>Status</th></tr></thead>
                <tbody>{d.sales_orders.map((o) => (
                    <tr key={o.id}><td><Link to={`/sales-orders/${o.id}`}>{o.number}</Link></td><td>{dmy(o.date)}</td><td>{o.reference}</td><td>{dmy(o.delivery_date)}</td>
                        <td className="num">{money(o.total_amount ?? o.net_amount)}</td><td><StatusBadge status={o.status} /></td></tr>
                ))}</tbody>
            </table>
        )],
        ['money', `Receipts (${d.settlements.length})`, settlementTable],
        ['contract', `Contract Challans (${d.contract_challans.length})`, contractTable],
    ] : [
        ['purchase', `Purchase Invoices (${d.purchase_invoices.length})`, <VoucherTable key="p" rows={d.purchase_invoices} open={open} setOpen={setOpen}
            cols={[...billCols.slice(0, 2), ['Type', (v) => (v.vtype === 'IMPORT' ? 'Import' : 'Local')], ...billCols.slice(2)]} link={(v) => view(VSLUG[v.vtype], v)} />],
        ['challans', `Purchase Challans (${d.purchase_challans.length})`, <VoucherTable key="c" rows={d.purchase_challans} open={open} setOpen={setOpen}
            cols={[['Supplier Challan / BE No', (v) => v.supplier_challan_no], ['Challan Date', (v) => dmy(v.supplier_challan_date)], ['Purchase No', (v) => v.number],
                ['Purchase Date', (v) => dmy(v.date)], ['Qty', (v) => qty(v.total_qty), 'num'], ['Amount', amount, 'num']]}
            link={(v) => view(VSLUG[v.vtype], v)} />],
        ['grn', `Goods Received Notes (${d.goods_receipts.length})`, <VoucherTable key="g" rows={d.goods_receipts} open={open} setOpen={setOpen}
            cols={[['GRN No', (v) => v.number], ['Date', (v) => dmy(v.date)], ['Supplier Challan', (v) => v.supplier_challan_no], ['Received at', (v) => v.location?.name],
                ['Qty', (v) => qty(v.total_qty), 'num']]}
            link={(v) => <Link to={`/vouchers/${VSLUG[v.vtype]}/${v.id}?doc=grn`}>Print GRN</Link>} />],
        ['notes', `Debit Notes (${d.debit_notes.length})`, <VoucherTable key="n" rows={d.debit_notes} open={open} setOpen={setOpen}
            cols={[...billCols.slice(0, 2), ['Against Bill', (v) => v.against?.number], ['Reason', (v) => v.reason], ...billCols.slice(2)]} link={(v) => view('debit-note', v)} />],
        ['money', `Payments (${d.settlements.length})`, settlementTable],
        ['contract', `Contract Challans (${d.contract_challans.length})`, contractTable],
    ];
    const cur = tabs.find(([k]) => k === tab) || tabs[0];

    return (
        <>
            <PageHeader title={p.name} subtitle={`${cust ? 'Customer' : 'Supplier'} profile${p.is_active ? '' : ' (inactive)'}`}>
                <Link className="btn-light" to={`/masters/${cust ? 'customers' : 'suppliers'}`}>{cust ? 'Customers' : 'Suppliers'}</Link>
                <Link className="btn-light" to={`/reports/ledger?ledger_id=${p.id}`}>Ledger</Link>
                <Link className="btn-primary" to={`/vouchers/${cust ? 'sales' : 'purchase'}/new`}>{cust ? '+ Sales Invoice' : '+ Purchase'}</Link>
            </PageHeader>
            <div className="mb-3 grid gap-3 lg:grid-cols-[2fr_3fr]">
                <div className="card grid grid-cols-2 gap-x-4 gap-y-1 p-4 text-sm">
                    <div>BIN: <b>{p.bin || '-'}</b></div><div>TIN: {p.tin || '-'}</div>
                    <div>Type: {p.party_type}</div><div>NID: {p.nid || '-'}</div>
                    <div>Phone: {p.phone || '-'}</div><div>Email: {p.email || '-'}</div>
                    <div>Contact: {p.contact_person || '-'}</div><div>Credit limit: {money(p.credit_limit)}</div>
                    <div className="col-span-2">Address: {[p.address, p.city].filter(Boolean).join(', ') || '-'}</div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Card label={s.balance_label} value={money(Math.abs(s.balance))} tone={s.balance >= 0 ? 'text-rose-700' : 'text-emerald-700'} />
                    <Card label={cust ? 'Invoiced' : 'Purchased'} value={money(s.invoiced)} />
                    <Card label={cust ? 'Received' : 'Paid'} value={money(cust ? s.received : s.paid)} />
                    <Card label={cust ? 'Returned (credit notes)' : 'Returned (debit notes)'} value={money(s.returned)} />
                </div>
            </div>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
                {(f.from || f.to) && <button className="btn-light" onClick={() => setF({ from: '', to: '' })}>All dates</button>}
                <div className="ml-auto text-xs text-slate-500">Balance is as on {f.to ? dmy(f.to) : 'today'}; lists show the latest 300 of each.</div>
            </div>
            <div className="mb-2 flex flex-wrap gap-1">
                {tabs.map(([k, label]) => (
                    <button key={k} onClick={() => { setTab(k); setOpen(null); }}
                        className={`rounded-md px-3 py-1.5 text-sm ${cur[0] === k ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`}>{label}</button>
                ))}
            </div>
            <div className="card overflow-x-auto">{cur[2]}</div>
        </>
    );
}
