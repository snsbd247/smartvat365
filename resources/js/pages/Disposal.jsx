import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, Modal, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';
import { NbrHead } from '../components/PrintParts';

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
    '4.5': { title: 'Application form for Merit Settlement damage or Destroyed in an accident', rule: 'See Clauses (g) of Sub-Rule (1) of Rule 40' },
    '4.6': { title: 'Application for supply & settlement of waste or by-product', rule: 'See Clauses (g) of Sub-Rule (1) of Rule 40' },
};
const INSTRUCTIONS = {
    '4.4': ['1. Name of the Materials (column 2) shall be based on the purchase invoice and column (3) shall state the number of invoices on the basis of which the purchase of materials has been completed and column (4) shall mention the corresponding serial number of the purchase register.',
        '2. The amount of unused or unusable materials (with unit) in column (5) the value of the quantity (per unit) materials should be written in column (6) on the basis of invoice. In the proposed price column (8) such material (per unit) should be written at the price at which it is possible to supply (because of disutility).',
        '3. The Value added tax paid on the materials should be written in column (7) on the basis of invoice.',
        '4. Reasons of disutility of materials shall be recorded briefly & correctly in column (9).'],
    '4.5': ['The amount and value of damage must be properly recorded in the case that the product is damaged or destroyed in an accident.'],
    '4.6': ['For supply of waste or by-products, will have to write correctly the values in correspondence to market value.'],
};
const L = (w = 'w-40') => <span className={`inline-block border-b border-black ${w}`}>&nbsp;</span>;
const LINE = <div className="mt-4 border-b border-black">&nbsp;</div>;
const OFFICE = {
    '4.4': {
        head: '(To be filled by the department of divisional office)',
        items: [
            <>1. Permission is given to sale the materials at mentioned price or instructed to destroy the materials.</>,
            <>2. As the damaged materials are found to be sold at Tk. {L()} , in the ratio of sale price to actual price it is instructed to make incremental adjustment of Tk. {L('w-24')} in return submission for the month of {L()} .</>,
            <>3. Since the materials are considered completely destroyable it is instructed to make incremental adjustment of Tk. {L('w-24')} in return submission for the month of {L()} .</>,
            <>4. Since the materials are partially destroyable, the amount is worth Tk. {L()}</>,
            <>5. Your application has been rejected for the following reasons:{LINE}{LINE}</>,
        ],
    },
    '4.5': {
        head: '(To be filled by the Departmental Office)',
        items: [
            <>1. It is permitted to sell the said goods at mentioned price or ordered to destroy.</>,
            <>2. As per investigation report, goods determined to be supplyable are approved to supply at the price Tk. {L()}</>,
            <>3. According to the investigation report, instructions are given for increasing adjustment of Tk. {L()} {L()} in the month of {L('w-48')} in return submission.</>,
            <>4. All goods or goods worth Tk. {L('w-28')} are permitted to destroy in front of (Name of the officer) {L('w-36')}</>,
            <>5. Your application has been rejected for following reasons:{LINE}{LINE}</>,
        ],
    },
    '4.6': {
        head: '(Will be filled by the Departmental Office)',
        items: [
            <>1. It is ordered to destroy or the permission to sell the goods at the mentioned price.</>,
            <>2. According to the investigation report, it is approved to supply the identified deliverable products at the price fixed {L()}</>,
            <>3. According to the investigation report, instructions are given for increasing adjustment of Tk. {L()} {L()} in the month of {L('w-48')} in return submission.</>,
            <>4. All goods / {L('w-28')} / goods worth Tk. {L('w-28')} are allowed to destroy in the presence of (name of the officer) {L('w-36')}</>,
            <>5. Your application has been rejected for following reasons:{LINE}{LINE}</>,
        ],
    },
};

/** Mushak-4.4 / 4.5 / 4.6 print, same layout as the NBR form: page 1 the application, page 2 the instructions and the office part. */
function DisposalPrint({ x, co }) {
    const P = PRINT[x.form] || PRINT['4.4'];
    const O = OFFICE[x.form] || OFFICE['4.4'];
    const hs = [...new Set(x.lines.map((l) => l.item.hs_code).filter(Boolean))].join(', ');
    const challan = x.against ? (x.against.supplier_challan_no || x.against.number) : x.transfer ? x.transfer.number : '';
    const reg = x.against ? x.against.number : '';
    const n = x.lines.length;
    const reason = (i) => (i === 0 ? <td rowSpan={n} className="align-top">{x.reason}</td> : null);
    const cols = x.form === '4.4'
        ? ['Name of Materials', 'SL No. of Purchase Challan', 'SL No. of Purchase Register', 'Quantity of unused or unusable Materials', 'Value', 'Value Added Tax Amount', 'Proposal Value', 'Reason for Disutility']
        : x.form === '4.5' ? ['Product Name', 'Quantity', 'Accurate Value', 'Recommended Amount', 'Reason for Disutility']
            : ['Product Name', 'Quantity', 'Units', 'Accurate Value', 'Recommended Amount', 'Comments'];
    const declare = x.form === '4.4'
        ? 'I declare that information provided in this application are absolutely complete, true and correct.'
        : 'I declare that the information provided in this application is absolute complete, true and accurate';
    return (
        <div className="text-[12px]">
            <NbrHead form={x.form} title={P.title} sub={`[${P.rule}]`} small />
            <table className="grid-tbl mt-6 mb-8"><tbody>
                <tr><td className="w-[200px] text-right">Name of the Registered/ Enlisted Person :</td><td>{co.name}</td><td className="w-[170px]">BIN : {x.branch?.bin || co.bin}</td></tr>
                <tr><td className="h-7 text-right">Address:</td><td>{x.branch?.address || co.address}</td><td>HS code of the product : {hs}</td></tr>
            </tbody></table>
            <table className="grid-tbl">
                <thead>
                    <tr className="font-normal">{['SL No.', ...cols].map((c) => <th key={c} className="align-top">{c}</th>)}</tr>
                    <tr>{[...Array(cols.length + 1)].map((_, i) => <th key={i}>{i + 1}</th>)}</tr>
                </thead>
                <tbody>
                    {x.lines.map((l, i) => (
                        <tr key={l.id}>
                            <td className="text-center">{l.sl}</td>
                            <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.batch ? <div className="text-[10px]">Batch {l.batch}</div> : null}</td>
                            {x.form === '4.4' && <><td className="text-center">{challan}</td><td className="text-center">{reg}</td></>}
                            <td className="text-right">{qty(l.qty)}{x.form !== '4.6' ? ` ${l.item.unit?.name || ''}` : ''}</td>
                            {x.form === '4.6' && <td className="text-center">{l.item.unit?.name}</td>}
                            <td className="text-right">{money(l.value)}</td>
                            {x.form === '4.4' && <td className="text-right">{money(l.vat_amount)}</td>}
                            <td className="text-right">{money(l.recovery_amount)}</td>
                            {reason(i)}
                        </tr>
                    ))}
                </tbody>
            </table>
            <div className="mt-4">{declare}</div>
            <div className="mt-14 grid grid-cols-2 leading-6">
                <div>Date : {dmy(x.date).replace(/\//g, '-')}</div>
                <div>
                    <div>Name of organization Officer Incharge: {co.authorized_person}</div>
                    <div>Designation: {co.authorized_designation}</div>
                    <div>Signature:</div>
                    <div>Seal:</div>
                </div>
            </div>
            <div className="mt-10 text-center"><span className="border border-black px-1 font-bold">See other pages</span></div>

            <div className="break-before-page mt-10 border border-black">
                <div className="p-2 text-center font-bold">Instructions for the applicant</div>
                <div className={`space-y-2 px-2 pb-4 ${x.form === '4.4' ? 'text-[11px]' : 'text-center text-[13px]'}`}>{INSTRUCTIONS[x.form].map((t) => <div key={t}>{t}</div>)}</div>
                <div className="border-t border-black p-2 pt-4 text-center font-bold">{O.head}</div>
                <div className="space-y-4 px-2 pt-2 text-[11px]">{O.items.map((t, i) => <div key={i}>{t}</div>)}</div>
                <div className="flex items-end justify-between px-4 pt-12 pb-6 text-[12px]">
                    <span>Date:</span>
                    <span className="w-56 leading-6"><div className="border-t border-black pt-1">Signature of Divisional Officer</div><div>Name:</div><div>Seal:</div></span>
                </div>
            </div>
        </div>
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
            <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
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
