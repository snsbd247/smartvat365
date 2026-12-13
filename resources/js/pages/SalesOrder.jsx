import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

/* ---------------- List ---------------- */
export function OrderList() {
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', status: '', from: '', to: '' });
    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/sales-orders', { params: f }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [f, me.year_id]);

    return (
        <>
            <PageHeader title="Sales Orders" subtitle="Customer orders. Invoice them fully or in parts from Sales Invoice → From Sales Order. No stock or ledger effect.">
                {rows?.length > 0 && <ExportBtn name="sales-orders" />}
                {can('operator') && <Link className="btn-primary" to="/sales-orders/new">+ New Order</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="No / customer / PO" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
                <Field label="Status">
                    <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                        <option value="">All</option><option value="draft">Draft</option><option value="approved">Approved</option><option value="closed">Closed</option><option value="cancelled">Cancelled</option>
                    </select>
                </Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>Order No</th><th>Date</th><th>Customer</th><th>Customer PO</th><th>Delivery</th><th className="num">Ordered</th><th className="num">Invoiced</th><th className="num">Pending</th><th className="num">Amount</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((o) => (
                                <tr key={o.id} className={o.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`/sales-orders/${o.id}`}>{o.number}</Link></td><td>{dmy(o.date)}</td><td>{o.party_name}</td><td>{o.reference}</td><td>{dmy(o.delivery_date)}</td>
                                    <td className="num">{qty(o.total_qty)}</td><td className="num">{qty(o.invoiced_qty)}</td>
                                    <td className={`num ${o.pending_qty > 0 && o.status === 'approved' ? 'font-semibold text-amber-700' : ''}`}>{qty(o.pending_qty)}</td>
                                    <td className="num">{money(o.net_amount)}</td><td><StatusBadge status={o.status} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </>
    );
}

/* ---------------- Form ---------------- */
const blank = () => ({ item_id: '', description: '', qty: '', rate: '' });

export function OrderForm() {
    const { id } = useParams();
    const nav = useNavigate();
    const toast = useToast();
    const { me } = useAuth();
    const [lk, setLk] = useState(null);
    const [h, setH] = useState(null);
    const [lines, setLines] = useState([blank()]);
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.get('/lookups').then(({ data: L }) => {
            setLk(L);
            if (!id) setH({ date: today(), branch_id: me.user.branch_id || L.branches[0]?.id, party_id: '', party_address: '', reference: '', delivery_date: '', destination: '', narration: '' });
        });
        if (id) {
            api.get(`/sales-orders/${id}`).then(({ data: o }) => {
                setH({ date: o.date, branch_id: o.branch_id, party_id: o.party_id, party_address: o.party_address || '', reference: o.reference || '', delivery_date: o.delivery_date || '', destination: o.destination || '', narration: o.narration || '' });
                setLines(o.lines.map((l) => ({ item_id: l.item_id, description: l.description || '', qty: l.qty, rate: l.rate })));
            });
        }
    }, [id]);

    const items = lk?.items || [];
    const opts = useMemo(() => items.filter((i) => i.item_type !== 'raw').map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code })), [items]);
    const custs = useMemo(() => (lk?.customers || []).map((p) => ({ value: p.id, label: p.name, sub: [p.bin && `BIN ${p.bin}`, p.address].filter(Boolean).join(' · '), p })), [lk]);
    if (!lk || !h) return <Spinner />;

    const itemOf = (iid) => items.find((i) => i.id === Number(iid));
    const calc = (l) => {
        const it = itemOf(l.item_id);
        const v = round2(Number(l.qty || 0) * Number(l.rate || 0));
        const sd = round2(v * Number(it?.sd_rate || 0) / 100);
        const vat = round2((v + sd) * Number(it?.vat_rate || 0) / 100);
        return { v, sd, vat, amt: round2(v + sd + vat) };
    };
    const tot = lines.reduce((a, l) => { const c = calc(l); return { q: a.q + Number(l.qty || 0), v: a.v + c.v, sd: a.sd + c.sd, vat: a.vat + c.vat, amt: a.amt + c.amt }; }, { q: 0, v: 0, sd: 0, vat: 0, amt: 0 });
    const setLine = (i, p) => setLines(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));

    const save = async () => {
        setBusy(true); setErrs({});
        try {
            const body = { ...h, lines: lines.filter((l) => l.item_id) };
            const { data } = id ? await api.put(`/sales-orders/${id}`, body) : await api.post('/sales-orders', body);
            toast(`Order ${data.number} saved`); nav(`/sales-orders/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} Sales Order`}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
            </PageHeader>
            <div className="card mb-3 grid gap-3 p-4 md:grid-cols-4">
                <Field label="Date" required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                <Field label="Branch" required error={errs.branch_id}>
                    <select className="input" value={h.branch_id} onChange={(e) => setH({ ...h, branch_id: e.target.value })}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Customer" required error={errs.party_id} className="md:col-span-2">
                    <SearchSelect options={custs} value={h.party_id} onChange={(v, o) => setH({ ...h, party_id: v, party_address: [o.p.address, o.p.city].filter(Boolean).join(', ') })} />
                </Field>
                <Field label="Customer PO / Work Order No"><input className="input" value={h.reference} onChange={(e) => setH({ ...h, reference: e.target.value })} /></Field>
                <Field label="Delivery Date" error={errs.delivery_date}><input type="date" className="input" value={h.delivery_date} onChange={(e) => setH({ ...h, delivery_date: e.target.value })} /></Field>
                <Field label="Delivery Address / Destination" className="md:col-span-2"><input className="input" value={h.destination} onChange={(e) => setH({ ...h, destination: e.target.value })} /></Field>
                <Field label="Narration" className="md:col-span-4"><input className="input" value={h.narration} onChange={(e) => setH({ ...h, narration: e.target.value })} /></Field>
            </div>
            <div className="card overflow-x-auto">
                <table className="tbl">
                    <thead><tr><th>#</th><th className="min-w-64">Item</th><th>Description</th><th className="num">Quantity</th><th className="num">Rate</th><th className="num">Value</th><th className="num">SD</th><th className="num">VAT</th><th className="num">Amount</th><th></th></tr></thead>
                    <tbody>
                        {lines.map((l, i) => {
                            const c = calc(l);
                            return (
                                <tr key={i}>
                                    <td>{i + 1}</td>
                                    <td><SearchSelect options={opts} value={l.item_id} onChange={(v) => setLine(i, { item_id: v, rate: l.rate || itemOf(v)?.sale_price || '' })} placeholder="Select item…" />
                                        {errs[`lines.${i}.item_id`] && <div className="text-xs text-rose-600">{errs[`lines.${i}.item_id`]}</div>}</td>
                                    <td><input className="input" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} /></td>
                                    <td><input type="number" min="0" className="input w-24 text-right" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /> <span className="text-xs text-slate-500">{itemOf(l.item_id)?.unit?.name}</span></td>
                                    <td><input type="number" min="0" className="input w-28 text-right" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} /></td>
                                    <td className="num">{money(c.v)}</td><td className="num">{money(c.sd)}</td><td className="num">{money(c.vat)}</td><td className="num">{money(c.amt)}</td>
                                    <td>{lines.length > 1 && <button className="text-rose-600" onClick={() => setLines(lines.filter((_, k) => k !== i))}>✕</button>}</td>
                                </tr>
                            );
                        })}
                        <tr className="font-semibold"><td colSpan="3"><button className="btn-light" onClick={() => setLines([...lines, blank()])}>+ Add line</button></td>
                            <td className="num">{qty(tot.q)}</td><td></td><td className="num">{money(tot.v)}</td><td className="num">{money(tot.sd)}</td><td className="num">{money(tot.vat)}</td><td className="num">{money(tot.amt)}</td><td></td></tr>
                    </tbody>
                </table>
            </div>
        </>
    );
}

/* ---------------- View ---------------- */
export function OrderView() {
    const { id } = useParams();
    const { can, me } = useAuth();
    const toast = useToast();
    const [o, setO] = useState(null);
    useEffect(() => { api.get(`/sales-orders/${id}`).then((r) => setO(r.data)); }, [id]);
    if (!o) return <Spinner />;
    const co = me.company || {};
    const act = async (what, q = '') => {
        if (what === 'cancel' && !confirm('Cancel this sales order?')) return;
        try { const { data } = await api.post(`/sales-orders/${id}/${what}${q}`); setO(data); toast('Done'); } catch (x) { toast(errorOf(x).message, 'error'); }
    };

    return (
        <>
            <PageHeader title={`Sales Order ${o.number}`} subtitle={<StatusBadge status={o.status} />}>
                <Link className="btn-light" to="/sales-orders">List</Link>
                {o.status === 'draft' && can('operator') && <Link className="btn-light" to={`/sales-orders/${id}/edit`}>Edit</Link>}
                {o.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('approve')}>Approve</button>}
                {o.status === 'approved' && o.pending_qty > 0 && can('operator') && <Link className="btn-primary" to={`/vouchers/sales/new?order=${o.id}`}>Make Invoice</Link>}
                {o.status === 'approved' && can('manager') && <button className="btn-light" onClick={() => act('close')}>Close</button>}
                {o.status === 'closed' && can('manager') && <button className="btn-light" onClick={() => act('close', '?reopen=1')}>Reopen</button>}
                {['draft', 'approved'].includes(o.status) && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <div className="mb-4 text-center">
                    <div className="text-lg font-bold">{co.name}</div>
                    <div>{co.address}</div>
                    <div>BIN: {co.bin}</div>
                    <div className="mt-2 text-base font-bold underline">SALES ORDER</div>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-x-10">
                    <div>
                        <div>Customer: <b>{o.party_name}</b></div>
                        <div>Address: {o.party_address}</div>
                        <div>BIN: {o.party_bin}</div>
                    </div>
                    <div className="text-right">
                        <div>Order No: <b>{o.number}</b></div>
                        <div>Date: {dmy(o.date)}</div>
                        {o.reference && <div>Customer PO: {o.reference}</div>}
                        {o.delivery_date && <div>Delivery Date: {dmy(o.delivery_date)}</div>}
                        {o.destination && <div>Deliver to: {o.destination}</div>}
                    </div>
                </div>
                <table className="grid-tbl">
                    <thead><tr><th>SL</th><th>Description</th><th>Unit</th><th>Quantity</th><th>Rate</th><th>Value</th><th>SD</th><th>VAT</th><th>Amount</th><th className="no-print">Invoiced</th><th className="no-print">Pending</th></tr></thead>
                    <tbody>
                        {o.lines.map((l) => (
                            <tr key={l.id}>
                                <td className="text-center">{l.sl}</td><td>{l.item.name}{l.description ? ` - ${l.description}` : ''}</td><td>{l.item.unit?.name}</td>
                                <td className="text-right">{qty(l.qty)}</td><td className="text-right">{money(l.rate)}</td><td className="text-right">{money(l.value)}</td>
                                <td className="text-right">{money(l.sd_amount)}</td><td className="text-right">{money(l.vat_amount)}</td><td className="text-right">{money(l.amount)}</td>
                                <td className="no-print text-right">{qty(l.invoiced)}</td><td className="no-print text-right">{qty(l.pending)}</td>
                            </tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="3" className="text-right">Total</td><td className="text-right">{qty(o.total_qty)}</td><td></td>
                            <td className="text-right">{money(o.total_value)}</td><td className="text-right">{money(o.total_sd)}</td><td className="text-right">{money(o.total_vat)}</td><td className="text-right">{money(o.net_amount)}</td>
                            <td className="no-print text-right">{qty(o.invoiced_qty)}</td><td className="no-print text-right">{qty(o.pending_qty)}</td></tr>
                    </tbody>
                </table>
                {o.narration && <div className="mt-2">Note: {o.narration}</div>}
                <div className="mt-12 flex justify-between text-xs">
                    <div className="w-48 border-t border-black pt-1 text-center">Prepared by</div>
                    <div className="w-48 border-t border-black pt-1 text-center">Authorized Signature</div>
                </div>
            </div></div>
            {o.invoices?.length > 0 && (
                <div className="no-print card mt-4 overflow-x-auto">
                    <div className="border-b px-4 py-2 font-semibold">Invoices made from this order</div>
                    <table className="tbl">
                        <thead><tr><th>Invoice</th><th>Date</th><th className="num">Quantity</th><th className="num">Amount</th><th>Status</th></tr></thead>
                        <tbody>{o.invoices.map((v) => (
                            <tr key={v.id}><td><Link to={`/vouchers/sales/${v.id}`}>{v.number}</Link></td><td>{dmy(v.date)}</td><td className="num">{qty(v.total_qty)}</td><td className="num">{money(v.net_amount)}</td><td><StatusBadge status={v.status} /></td></tr>
                        ))}</tbody>
                    </table>
                </div>
            )}
        </>
    );
}
