import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, Modal, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

/** Mushak-4.4 / 4.5 / 4.6 share one table and these screens; FORMS holds what differs. */
export const FORMS = {
    '4.4': {
        base: '/disposals', title: 'Unused Raw Materials', print: 'APPLICATION FOR DISPOSAL OF UNUSED / UNUSABLE INPUTS',
        subtitle: 'Purchased inputs that cannot be used. Apply to the VAT office, then record the approval; the stock is written off on the disposal date.',
        sources: { purchase: 'Purchase / Import' }, items: (i) => i.item_type !== 'service', moves: true,
        what: 'Description of Inputs', valueLabel: 'Purchase Value (Tk)', done: 'Disposed',
    },
    '4.5': {
        base: '/fg-damages', title: 'Finished Goods Damage', print: 'APPLICATION FOR DISPOSAL OF DAMAGED / UNUSABLE FINISHED GOODS',
        subtitle: 'Finished goods damaged in store, returned damaged against an invoice, or damaged in a stock transfer. Apply, record the approval; the stock is written off on the disposal date.',
        sources: { stock: 'From stock', sales: 'Sales invoice (returned goods)', transfer: 'Stock transfer' }, items: (i) => ['finished', 'trading'].includes(i.item_type), moves: true,
        what: 'Description of Finished Goods', valueLabel: 'Value (Tk)', done: 'Disposed',
    },
    '4.6': {
        base: '/wastage-settlements', title: 'Wastage Settlement', print: 'WASTAGE SETTLEMENT',
        subtitle: 'Wastage / by-products sold through a sales invoice, settled with the VAT office. A register only: the sales invoice already moved the stock.',
        sources: { sales: 'Sales invoice' }, items: (i) => i.item_type !== 'service', moves: false,
        what: 'Description of Wastage', valueLabel: 'Value (Tk)', done: 'Settled',
    },
};
const STATUS = { draft: 'Draft', applied: 'Applied', disposed: 'Disposed / Settled', cancelled: 'Cancelled' };

const PRINT = {
    '4.4': { title: 'Application form for Disposal of Unused or Unusable Materials', rule: 'See Sub-Rule (1) of Rule 24(a)' },
    '4.5': { title: 'Application form for Merit Settlement of goods damaged or destroyed in an accident', rule: 'See Clause (g) of Sub-Rule (1) of Rule 40' },
    '4.6': { title: 'Application for supply & settlement of waste or by-product', rule: 'See Clause (g) of Sub-Rule (1) of Rule 40' },
};
const INSTRUCTIONS = {
    '4.4': ['Name of the materials (column 2) shall be based on the purchase invoice; column (3) shall state the number of the purchase challan and column (4) the corresponding serial number of the purchase register.',
        'Column (5) shows the quantity (with unit) of unused or unusable materials and column (6) its value on the basis of the invoice. In column (8) write the price per unit at which it is possible to supply the material.',
        'The value added tax paid on the materials shall be written in column (7) on the basis of the invoice.',
        'Reasons of disutility of the materials shall be recorded briefly and correctly in column (9).'],
    '4.5': ['Column (4) shows the actual value of the damaged or destroyed goods and column (5) the amount recommended for settlement.',
        'Reasons of disutility shall be recorded briefly and correctly in column (6).'],
    '4.6': ['For supply of waste or by-products, the values shall be written correctly in correspondence with the market value.'],
};

/** Mushak-4.4 / 4.5 / 4.6 print in the official layout: identity box, item table, declaration, then the instructions and office part. */
function DisposalPrint({ x, co }) {
    const P = PRINT[x.form] || PRINT['4.4'];
    const hs = [...new Set(x.lines.map((l) => l.item.hs_code).filter(Boolean))].join(', ');
    const challan = x.against ? (x.against.supplier_challan_no || x.against.number) : x.transfer ? x.transfer.number : '';
    const reg = x.against ? x.against.number : '';
    const n = x.lines.length;
    const reason = (i) => (i === 0 ? <td rowSpan={n} className="align-top">{x.reason}</td> : null);
    const cols = x.form === '4.4'
        ? ['Name of Materials', 'SL No. of Purchase Challan', 'SL No. of Purchase Register', 'Quantity of unused or unusable Materials', 'Value', 'Value Added Tax Amount', 'Proposal Value', 'Reason for Disutility']
        : x.form === '4.5' ? ['Product Name', 'Quantity', 'Actual Value', 'Recommended Amount', 'Reason for Disutility']
            : ['Product Name', 'Quantity', 'Units', 'Actual Value', 'Recommended Amount', 'Comments'];
    return (
        <>
            <div className="relative mb-4 text-center">
                <div className="absolute top-0 right-0 border-2 border-black px-2 py-0.5 font-bold">MUSHAK-{x.form}</div>
                <div className="font-bold">Government of the People's Republic of Bangladesh</div>
                <div className="font-bold">National Board of Revenue</div>
                <div className="mt-2 text-[12px] font-semibold">{P.title}</div>
                <div className="text-[11px]">[{P.rule}]</div>
            </div>
            <table className="grid-tbl mb-4 text-[12px]"><tbody>
                <tr><td className="w-1/3 text-right">Name of the Registered / Enlisted Person :</td><td><b>{co.name}</b></td><td className="w-1/4">BIN : <b>{x.branch?.bin || co.bin}</b></td></tr>
                <tr><td className="text-right">Address :</td><td>{x.branch?.address || co.address}</td><td>HS code of the product : {hs}</td></tr>
            </tbody></table>
            <div className="mb-1 flex justify-between text-[11px]"><span>Application No : <b>{x.number}</b> · Place of storage : {x.location?.name}</span><span>{x.against ? `${x.against.vtype === 'SALES' ? 'Customer' : 'Supplier'} : ${x.against.party_name}` : ''}</span></div>
            <table className="grid-tbl">
                <thead>
                    <tr><th className="w-8">SL No</th>{cols.map((c) => <th key={c}>{c}</th>)}</tr>
                    <tr className="text-[10px]">{[...Array(cols.length + 1)].map((_, i) => <th key={i}>{i + 1}</th>)}</tr>
                </thead>
                <tbody>
                    {x.lines.map((l, i) => (
                        <tr key={l.id}>
                            <td className="text-center">{l.sl}</td>
                            <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.batch ? <div className="text-[10px]">Batch {l.batch}</div> : null}</td>
                            {x.form === '4.4' && <><td>{challan}</td><td>{reg}</td></>}
                            <td className="text-right">{qty(l.qty)}{x.form !== '4.6' ? ` ${l.item.unit?.name || ''}` : ''}</td>
                            {x.form === '4.6' && <td className="text-center">{l.item.unit?.name}</td>}
                            <td className="text-right">{money(l.value)}</td>
                            {x.form === '4.4' && <td className="text-right">{money(l.vat_amount)}</td>}
                            <td className="text-right">{money(l.recovery_amount)}</td>
                            {reason(i)}
                        </tr>
                    ))}
                    <tr className="font-semibold">
                        <td colSpan={x.form === '4.4' ? 4 : 2} className="text-right">Total</td>
                        <td className="text-right">{qty(x.total_qty)}</td>{x.form === '4.6' && <td></td>}
                        <td className="text-right">{money(x.total_value)}</td>
                        {x.form === '4.4' && <td className="text-right">{money(x.total_vat)}</td>}
                        <td className="text-right">{money(x.total_recovery)}</td><td></td>
                    </tr>
                </tbody>
            </table>
            {x.method && <div className="mt-2 text-[12px]">{x.form === '4.6' ? 'How it is supplied / settled' : 'Proposed method of disposal'} : {x.method}</div>}
            <div className="mt-2 text-[12px]">I declare that the information provided in this application is absolutely complete, true and correct.</div>
            <div className="mt-8 grid grid-cols-2 text-[12px] leading-6">
                <div>Date : {dmy(x.date)}</div>
                <div>
                    <div>Name of Organization Officer-in-charge : {co.authorized_person}</div>
                    <div>Designation : {co.authorized_designation}</div>
                    <div>Signature :</div>
                    <div>Seal :</div>
                </div>
            </div>
            <div className="break-before-page mt-8 border border-black text-[11px]">
                <div className="border-b border-black p-2 text-center font-bold">Instructions for the applicant</div>
                <ol className="list-decimal space-y-1 p-2 pl-6">{INSTRUCTIONS[x.form].map((t) => <li key={t}>{t}</li>)}</ol>
                <div className="border-t border-black p-2 text-center font-bold">(To be filled by the divisional office)</div>
                <div className="space-y-3 p-2">
                    {x.approval_no ? <div>Approval No : <b>{x.approval_no}</b> · Date : {dmy(x.approval_date)} · {x.form === '4.6' ? 'Settled' : 'Disposed'} on : {dmy(x.disposal_date)}</div> : null}
                    <div>1. Permission is given to sell the materials at the mentioned price / instructed to destroy the materials.</div>
                    <div>2. As the damaged materials are found to be sold at Tk. ____________, in the ratio of sale price to actual price it is instructed to make increasing adjustment of Tk. ____________ in the return for the month of ____________.</div>
                    <div>3. Since the materials are considered completely destroyable, it is instructed to make increasing adjustment of Tk. ____________ in the return for the month of ____________.</div>
                    <div>4. Since the materials are partially destroyable, the amount is worth Tk. ____________.</div>
                    <div>5. Your application has been rejected for the following reasons: ...............................................................................................</div>
                    <div className="flex items-end justify-between pt-8"><span>Date :</span><span className="w-56 border-t border-black pt-1 text-center">Signature of Divisional Officer<br />Name :<br />Seal :</span></div>
                </div>
            </div>
        </>
    );
}

/* ---------------- List ---------------- */
export function DisposalList({ form = '4.4' }) {
    const F = FORMS[form];
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', status: '' });
    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/disposals', { params: { ...f, form } }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [f, me.year_id, form]);

    return (
        <>
            <PageHeader title={`${F.title} (Mushak-${form})`} subtitle={F.subtitle}>
                {rows?.length > 0 && <ExportBtn name={`mushak-${form}`} />}
                {can('operator') && <Link className="btn-primary" to={`${F.base}/new`}>+ New</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="No / reason / approval" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="Status">
                    <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                        <option value="">All</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                </Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>No</th><th>Date</th><th>Location</th><th>Source</th><th>Reason</th><th className="num">Quantity</th><th className="num">Value</th><th className="num">VAT</th><th>Approval</th><th>{F.done}</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((x) => (
                                <tr key={x.id} className={x.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`${F.base}/${x.id}`}>{x.number}</Link></td><td>{dmy(x.date)}</td><td>{x.location?.name}</td>
                                    <td>{x.against?.number || x.transfer?.number || F.sources[x.source] || ''}</td>
                                    <td className="max-w-64 truncate">{x.reason}</td><td className="num">{qty(x.total_qty)}</td><td className="num">{money(x.total_value)}</td><td className="num">{money(x.total_vat)}</td>
                                    <td>{x.approval_no}</td><td>{dmy(x.disposal_date)}</td><td><StatusBadge status={x.status} /></td>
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
const blank = () => ({ item_id: '', description: '', batch: '', qty: '', rate: '', recovery_amount: '' });

export function DisposalForm({ form = '4.4' }) {
    const F = FORMS[form];
    const { id } = useParams();
    const nav = useNavigate();
    const toast = useToast();
    const { me } = useAuth();
    const [lk, setLk] = useState(null);
    const [docs, setDocs] = useState({ purchase: [], sales: [], transfer: [] });
    const [h, setH] = useState(null);
    const [lines, setLines] = useState([blank()]);
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.get('/lookups').then(({ data: L }) => {
            setLk(L);
            if (!id) {
                const b = me.user.branch_id || L.branches[0]?.id;
                setH({ source: Object.keys(F.sources)[0], date: today(), branch_id: b, location_id: Math.min(...L.locations.map((l) => l.id)), against_id: '', transfer_id: '', reason: '', method: '' });
            }
        });
        const p = { params: { status: 'approved' } };
        if (F.sources.purchase) Promise.all(['purchase', 'import'].map((s) => api.get(`/vouchers/${s}`, p))).then((rs) => setDocs((d) => ({ ...d, purchase: rs.flatMap((r) => r.data) })));
        if (F.sources.sales) api.get('/vouchers/sales', p).then((r) => setDocs((d) => ({ ...d, sales: r.data })));
        if (F.sources.transfer) api.get('/stock-transfers', p).then((r) => setDocs((d) => ({ ...d, transfer: r.data })));
        if (id) {
            api.get(`/disposals/${id}`).then(({ data: x }) => {
                setH({ source: x.source, date: x.date, branch_id: x.branch_id, location_id: x.location_id, against_id: x.against_id || '', transfer_id: x.transfer_id || '', reason: x.reason, method: x.method || '' });
                setLines(x.lines.map((l) => ({ item_id: l.item_id, description: l.description || '', batch: l.batch || '', qty: l.qty, rate: l.rate, recovery_amount: l.recovery_amount })));
            });
        }
    }, [id, form]);

    const items = lk?.items || [];
    const opts = useMemo(() => items.filter(F.items).map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code })), [items, form]);
    if (!lk || !h) return <Spinner />;

    const itemOf = (iid) => items.find((i) => i.id === Number(iid));
    const setLine = (i, p) => setLines(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));
    // picking the source document fills the lines with its items and rates
    const pickDoc = async (key, did) => {
        setH((x) => ({ ...x, [key]: did }));
        if (!did) return;
        if (key === 'transfer_id') {
            const { data: t } = await api.get(`/stock-transfers/${did}`);
            setH((x) => ({ ...x, transfer_id: did, location_id: t.to_location_id }));
            setLines(t.lines.map((l) => ({ ...blank(), item_id: l.item_id, rate: l.rate })));
            return;
        }
        const src = [...docs.purchase, ...docs.sales].find((b) => String(b.id) === String(did));
        const slug = src?.vtype === 'IMPORT' ? 'import' : src?.vtype === 'SALES' ? 'sales' : 'purchase';
        const { data: v } = await api.get(`/vouchers/${slug}/${did}`);
        setLines(v.lines.map((l) => ({ ...blank(), item_id: l.item_id, rate: round2(Number(l.base_amount) / Number(l.qty)), qty: '' })));
    };
    const tot = lines.reduce((a, l) => ({ q: a.q + Number(l.qty || 0), v: a.v + round2(Number(l.qty || 0) * Number(l.rate || 0)), r: a.r + Number(l.recovery_amount || 0) }), { q: 0, v: 0, r: 0 });

    const save = async () => {
        setBusy(true); setErrs({});
        try {
            const body = { ...h, form, lines: lines.filter((l) => l.item_id && l.qty !== '') };
            const { data } = id ? await api.put(`/disposals/${id}`, body) : await api.post('/disposals', body);
            toast(`${data.number} saved`); nav(`${F.base}/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };
    const docOpts = (list) => [{ value: '', label: 'Not linked' }, ...list.map((v) => ({ value: v.id, label: v.number, sub: [v.party_name, v.supplier_challan_no].filter(Boolean).join(' · ') }))];

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} ${F.title} (Mushak-${form})`}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
            </PageHeader>
            <div className="card mb-3 grid gap-3 p-4 md:grid-cols-4">
                {Object.keys(F.sources).length > 1 && (
                    <Field label="Source" error={errs.source}>
                        <select className="input" value={h.source} disabled={!!id} onChange={(e) => { setH({ ...h, source: e.target.value, against_id: '', transfer_id: '' }); setLines([blank()]); }}>
                            {Object.entries(F.sources).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                    </Field>
                )}
                <Field label="Date" required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                <Field label="Branch" required error={errs.branch_id}>
                    <select className="input" value={h.branch_id} onChange={(e) => setH({ ...h, branch_id: e.target.value })}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Location / Store" required error={errs.location_id}>
                    <select className="input" value={h.location_id} onChange={(e) => setH({ ...h, location_id: e.target.value })}>{lk.locations.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                {h.source === 'purchase' && <Field label="Purchase / Import (optional)" error={errs.against_id}><SearchSelect value={h.against_id} onChange={(v) => pickDoc('against_id', v)} options={docOpts(docs.purchase)} /></Field>}
                {h.source === 'sales' && <Field label="Sales Invoice" required error={errs.against_id}><SearchSelect value={h.against_id} onChange={(v) => pickDoc('against_id', v)} options={docOpts(docs.sales)} /></Field>}
                {h.source === 'transfer' && <Field label="Stock Transfer" required error={errs.transfer_id}><SearchSelect value={h.transfer_id} onChange={(v) => pickDoc('transfer_id', v)} options={docOpts(docs.transfer)} /></Field>}
                <Field label={form === '4.6' ? 'Description of the wastage / how it arose' : 'Reason the goods cannot be used'} required error={errs.reason} className="md:col-span-2"><input className="input" value={h.reason} onChange={(e) => setH({ ...h, reason: e.target.value })} /></Field>
                <Field label={form === '4.6' ? 'How it was settled' : 'Proposed method of disposal'} className="md:col-span-2"><input className="input" placeholder={form === '4.6' ? 'e.g. sold as scrap' : 'e.g. destroy / sell as scrap'} value={h.method} onChange={(e) => setH({ ...h, method: e.target.value })} /></Field>
            </div>
            {errs.lines && <div className="mb-2 text-sm text-rose-600">{errs.lines}</div>}
            <div className="card overflow-x-auto">
                <table className="tbl">
                    <thead><tr><th>#</th><th className="min-w-64">Item</th><th>Description</th><th>Batch</th><th className="num">Quantity</th><th className="num">Rate</th><th className="num">Value</th><th className="num">{form === '4.6' ? 'Sale Value' : 'Scrap / Recovery'}</th><th></th></tr></thead>
                    <tbody>
                        {lines.map((l, i) => (
                            <tr key={i}>
                                <td>{i + 1}</td>
                                <td><SearchSelect options={opts} value={l.item_id} onChange={(v) => setLine(i, { item_id: v, rate: l.rate || itemOf(v)?.purchase_price || itemOf(v)?.sale_price || '' })} placeholder="Select item…" />
                                    {errs[`lines.${i}.item_id`] && <div className="text-xs text-rose-600">{errs[`lines.${i}.item_id`]}</div>}</td>
                                <td><input className="input" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} /></td>
                                <td><input className="input w-24" value={l.batch} onChange={(e) => setLine(i, { batch: e.target.value })} /></td>
                                <td><input type="number" min="0" className="input w-24 text-right" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /> <span className="text-xs text-slate-500">{itemOf(l.item_id)?.unit?.name}</span></td>
                                <td><input type="number" min="0" className="input w-28 text-right" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} /></td>
                                <td className="num">{money(round2(Number(l.qty || 0) * Number(l.rate || 0)))}</td>
                                <td><input type="number" min="0" className="input w-28 text-right" value={l.recovery_amount} onChange={(e) => setLine(i, { recovery_amount: e.target.value })} /></td>
                                <td>{lines.length > 1 && <button className="text-rose-600" onClick={() => setLines(lines.filter((_, k) => k !== i))}>✕</button>}</td>
                            </tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="4"><button className="btn-light" onClick={() => setLines([...lines, blank()])}>+ Add line</button></td>
                            <td className="num">{qty(tot.q)}</td><td></td><td className="num">{money(tot.v)}</td><td className="num">{money(tot.r)}</td><td></td></tr>
                    </tbody>
                </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">VAT is worked out at the source document's VAT rate (or the item's rate when not linked). Lines without a quantity are left out.</p>
        </>
    );
}

/* ---------------- View + print ---------------- */
export function DisposalView({ form = '4.4' }) {
    const F0 = FORMS[form];
    const { id } = useParams();
    const { can, me } = useAuth();
    const toast = useToast();
    const [x, setX] = useState(null);
    const [ask, setAsk] = useState(null);
    const [errs, setErrs] = useState({});
    useEffect(() => { api.get(`/disposals/${id}`).then((r) => setX(r.data)); }, [id]);
    if (!x) return <Spinner />;
    const F = FORMS[x.form] || F0;
    const co = me.company || {};
    const act = async (what, body) => {
        if (what === 'cancel' && !confirm(x.status === 'disposed' && F.moves ? 'Cancel? The written-off stock comes back.' : 'Cancel this record?')) return;
        try { const { data } = await api.post(`/disposals/${id}/${what}`, body); setX(data); setAsk(null); toast('Done'); }
        catch (e) { const er = errorOf(e); setErrs(er.fields || {}); toast(er.message, 'error'); }
    };
    const src = x.against ? `${x.against.vtype === 'SALES' ? 'Sales invoice' : 'Purchase'}: ${x.against.number}${x.against.supplier_challan_no ? ` (${[x.against.supplier_challan_no, dmy(x.against.supplier_challan_date)].filter(Boolean).join(', ')})` : ''}`
        : x.transfer ? `Stock transfer: ${x.transfer.number} (${dmy(x.transfer.date)})` : F.sources[x.source] || '';

    return (
        <>
            <PageHeader title={`Mushak-${x.form} ${x.number}`} subtitle={<StatusBadge status={x.status} />}>
                <Link className="btn-light" to={F.base}>List</Link>
                {x.status === 'draft' && can('operator') && <Link className="btn-light" to={`${F.base}/${id}/edit`}>Edit</Link>}
                {x.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('apply')}>Mark Applied</button>}
                {x.status === 'applied' && can('manager') && <button className="btn-primary" onClick={() => { setErrs({}); setAsk({ approval_no: '', approval_date: today(), disposal_date: today() }); }}>Record {F.done}</button>}
                {x.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            {x.status === 'disposed' && <div className="no-print mb-3 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{F.done} on {dmy(x.disposal_date)} under approval {x.approval_no} ({dmy(x.approval_date)}).{F.moves ? ` Stock was written off from ${x.location?.name}.` : ''}</div>}
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <DisposalPrint x={x} co={co} />
            </div></div>
            {ask && (
                <Modal title={`Record ${F.done.toLowerCase()}`} onClose={() => setAsk(null)}>
                    <div className="grid gap-3">
                        <Field label="VAT office approval no" required error={errs.approval_no}><input className="input" value={ask.approval_no} onChange={(e) => setAsk({ ...ask, approval_no: e.target.value })} /></Field>
                        <Field label="Approval date" required error={errs.approval_date}><input type="date" className="input" value={ask.approval_date} onChange={(e) => setAsk({ ...ask, approval_date: e.target.value })} /></Field>
                        <Field label={F.moves ? 'Disposal date (stock leaves on this date)' : `${F.done} date`} required error={errs.disposal_date}><input type="date" className="input" value={ask.disposal_date} onChange={(e) => setAsk({ ...ask, disposal_date: e.target.value })} /></Field>
                        <div className="flex justify-end gap-2"><button className="btn-light" onClick={() => setAsk(null)}>Close</button><button className="btn-primary" onClick={() => act('dispose', ask)}>Save</button></div>
                    </div>
                </Modal>
            )}
        </>
    );
}
