import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

const q4 = (v) => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 4 });
const DEFAULT_HEADS = ['Labour / wages', 'Utility (power, gas, water)', 'Factory overhead', 'Administrative overhead', 'Selling & distribution', 'Profit'];

/* ---------------- List ---------------- */
export function IoList() {
    const { can } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', status: '' });
    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/io-declarations', { params: f }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [f]);

    return (
        <>
            <PageHeader title="Input-Output Coefficient (Mushak-4.3)" subtitle="Price declaration of a produced item: raw materials with wastage, value additions and the proposed price.">
                {rows?.length > 0 && <ExportBtn name="mushak-4.3" />}
                {can('operator') && <Link className="btn-primary" to="/io-declarations/new">+ New Declaration</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="No / item" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="Status">
                    <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                        <option value="">All</option><option value="draft">Draft</option><option value="submitted">Submitted</option><option value="cancelled">Cancelled</option>
                    </select>
                </Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>No</th><th>Date</th><th>Effective From</th><th>Item</th><th>HS Code</th><th className="num">Per Qty</th><th className="num">Material Cost</th><th className="num">Value Addition</th><th className="num">Declared Price</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((t) => (
                                <tr key={t.id} className={t.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`/io-declarations/${t.id}`}>{t.number}</Link></td><td>{dmy(t.date)}</td><td>{dmy(t.effective_date)}</td>
                                    <td>{t.item.code} - {t.item.name}</td><td>{t.item.hs_code}</td>
                                    <td className="num">{q4(t.output_qty)} {t.item.unit?.name}</td>
                                    <td className="num">{money(t.material_cost)}</td><td className="num">{money(t.value_addition)}</td><td className="num">{money(t.sale_price)}</td>
                                    <td><StatusBadge status={t.status} /></td>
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
const blankIn = () => ({ item_id: '', qty: '', wastage_pct: '0', rate: '' });

export function IoForm() {
    const { id } = useParams();
    const nav = useNavigate();
    const toast = useToast();
    const [lk, setLk] = useState(null);
    const [h, setH] = useState({ date: today(), effective_date: today(), item_id: '', output_qty: '1', sale_price: '', note: '' });
    const [ins, setIns] = useState([blankIn()]);
    const [va, setVa] = useState(DEFAULT_HEADS.map((head) => ({ head, amount: '' })));
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.get('/lookups').then((r) => setLk(r.data));
        if (id) {
            api.get(`/io-declarations/${id}`).then(({ data: t }) => {
                setH({ date: t.date, effective_date: t.effective_date, item_id: t.item_id, output_qty: t.output_qty, sale_price: t.sale_price, note: t.note || '' });
                setIns(t.inputs.map((l) => ({ item_id: l.item_id, qty: l.qty, wastage_pct: l.wastage_pct, rate: l.rate })));
                setVa((t.value_additions || []).map((x) => ({ head: x.head, amount: x.amount })));
            });
        }
    }, [id]);

    const items = lk?.items || [];
    const outOpts = useMemo(() => items.filter((i) => ['finished', 'service'].includes(i.item_type)).map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code })), [items]);
    const inOpts = useMemo(() => items.filter((i) => i.item_type !== 'service' && i.id !== Number(h.item_id)).map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code })), [items, h.item_id]);
    if (!lk) return <Spinner />;

    const itemOf = (iid) => items.find((i) => i.id === Number(iid));
    const val = (l) => round2(Number(l.qty || 0) * (1 + Number(l.wastage_pct || 0) / 100) * Number(l.rate || 0));
    const mat = ins.reduce((a, l) => a + val(l), 0);
    const add = va.reduce((a, x) => a + Number(x.amount || 0), 0);
    const per = Number(h.output_qty || 0) > 0 ? (mat + add) / Number(h.output_qty) : 0;
    const out = itemOf(h.item_id);

    const save = async () => {
        setBusy(true); setErrs({});
        const body = { ...h, inputs: ins.filter((l) => l.item_id), value_additions: va.filter((x) => x.head && x.amount !== '') };
        try {
            const { data } = id ? await api.put(`/io-declarations/${id}`, body) : await api.post('/io-declarations', body);
            toast('Saved'); nav(`/io-declarations/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };
    const setIn = (i, p) => setIns(ins.map((l, k) => (k === i ? { ...l, ...p } : l)));
    const setV = (i, p) => setVa(va.map((l, k) => (k === i ? { ...l, ...p } : l)));

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} Input-Output Coefficient (Mushak-4.3)`} subtitle="Enter the raw materials and costs for the quantity produced. Submit when final; a submitted declaration cannot be changed (make a new one).">
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
            </PageHeader>
            <div className="card mb-3 grid gap-3 p-4 md:grid-cols-3">
                <Field label="Produced Item / Service" required error={errs.item_id}><SearchSelect options={outOpts} value={h.item_id} onChange={(v) => setH({ ...h, item_id: v, sale_price: h.sale_price || itemOf(v)?.sale_price || '' })} /></Field>
                <Field label={`Output Quantity${out ? ` (${out.unit?.name})` : ''}`} required error={errs.output_qty}><input type="number" min="0" className="input" value={h.output_qty} onChange={(e) => setH({ ...h, output_qty: e.target.value })} /></Field>
                <Field label="Proposed Price per Unit (excl. SD & VAT)" required error={errs.sale_price}><input type="number" min="0" className="input" value={h.sale_price} onChange={(e) => setH({ ...h, sale_price: e.target.value })} /></Field>
                <Field label="Submission Date" required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                <Field label="Effective From (first supply)" required error={errs.effective_date}><input type="date" className="input" value={h.effective_date} onChange={(e) => setH({ ...h, effective_date: e.target.value })} /></Field>
                <Field label="Note"><input className="input" value={h.note} onChange={(e) => setH({ ...h, note: e.target.value })} /></Field>
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
                <div className="card overflow-x-auto lg:col-span-2">
                    <div className="border-b px-4 py-2 font-semibold">Raw materials / inputs used</div>
                    <table className="tbl">
                        <thead><tr><th>#</th><th className="min-w-56">Input</th><th className="num">Net Qty</th><th className="num">Wastage %</th><th className="num">Rate</th><th className="num">Value</th><th></th></tr></thead>
                        <tbody>
                            {ins.map((l, i) => (
                                <tr key={i}>
                                    <td>{i + 1}</td>
                                    <td><SearchSelect options={inOpts} value={l.item_id} onChange={(v) => setIn(i, { item_id: v, rate: l.rate || itemOf(v)?.purchase_price || '' })} placeholder="Select input…" />
                                        {errs[`inputs.${i}.item_id`] && <div className="text-xs text-rose-600">{errs[`inputs.${i}.item_id`]}</div>}</td>
                                    <td><input type="number" min="0" className="input w-24 text-right" value={l.qty} onChange={(e) => setIn(i, { qty: e.target.value })} /> <span className="text-xs text-slate-500">{itemOf(l.item_id)?.unit?.name}</span></td>
                                    <td><input type="number" min="0" className="input w-20 text-right" value={l.wastage_pct} onChange={(e) => setIn(i, { wastage_pct: e.target.value })} /></td>
                                    <td><input type="number" min="0" className="input w-24 text-right" value={l.rate} onChange={(e) => setIn(i, { rate: e.target.value })} /></td>
                                    <td className="num">{money(val(l))}</td>
                                    <td>{ins.length > 1 && <button className="text-rose-600" onClick={() => setIns(ins.filter((_, k) => k !== i))}>✕</button>}</td>
                                </tr>
                            ))}
                            <tr className="font-semibold"><td colSpan="5"><button className="btn-light" onClick={() => setIns([...ins, blankIn()])}>+ Add input</button></td><td className="num">{money(mat)}</td><td></td></tr>
                        </tbody>
                    </table>
                </div>
                <div className="card overflow-x-auto">
                    <div className="border-b px-4 py-2 font-semibold">Value additions</div>
                    <table className="tbl">
                        <tbody>
                            {va.map((x, i) => (
                                <tr key={i}>
                                    <td><input className="input" value={x.head} onChange={(e) => setV(i, { head: e.target.value })} /></td>
                                    <td><input type="number" min="0" className="input w-28 text-right" value={x.amount} onChange={(e) => setV(i, { amount: e.target.value })} /></td>
                                    <td><button className="text-rose-600" onClick={() => setVa(va.filter((_, k) => k !== i))}>✕</button></td>
                                </tr>
                            ))}
                            <tr className="font-semibold"><td><button className="btn-light" onClick={() => setVa([...va, { head: '', amount: '' }])}>+ Add</button></td><td className="num">{money(add)}</td><td></td></tr>
                        </tbody>
                    </table>
                    <div className="space-y-1 border-t p-4 text-sm">
                        <div className="flex justify-between"><span>Cost per unit</span><b>{money(per)}</b></div>
                        <div className="flex justify-between"><span>Proposed price per unit</span><b>{money(h.sale_price)}</b></div>
                        {Number(h.sale_price) > 0 && Number(h.sale_price) + 0.005 < per && <div className="text-rose-600">Price is below cost; it cannot be submitted.</div>}
                    </div>
                </div>
            </div>
        </>
    );
}

/* ---------------- View + Mushak-4.3 print ---------------- */
export function IoView() {
    const { id } = useParams();
    const { can, me } = useAuth();
    const toast = useToast();
    const nav = useNavigate();
    const [t, setT] = useState(null);
    useEffect(() => { api.get(`/io-declarations/${id}`).then((r) => setT(r.data)); }, [id]);
    if (!t) return <Spinner />;
    const co = me.company || {};
    const act = async (what) => {
        if (what === 'cancel' && !confirm('Cancel this declaration?')) return;
        if (what === 'submit' && !confirm('Submit this declaration? It cannot be edited afterwards.')) return;
        try { const { data } = await api.post(`/io-declarations/${id}/${what}`); setT(data); toast(what === 'submit' ? 'Submitted' : 'Cancelled'); } catch (x) { toast(errorOf(x).message, 'error'); }
    };
    const va = t.value_additions || [];
    const rows = Math.max(t.inputs.length, va.length, 1);
    const per = (Number(t.material_cost) + Number(t.value_addition)) / Number(t.output_qty);

    return (
        <>
            <PageHeader title={`Mushak-4.3 ${t.number}`} subtitle={<StatusBadge status={t.status} />}>
                <Link className="btn-light" to="/io-declarations">List</Link>
                {t.status === 'draft' && can('operator') && <Link className="btn-light" to={`/io-declarations/${id}/edit`}>Edit</Link>}
                {t.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('submit')}>Submit</button>}
                {t.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            {t.status === 'draft' && <div className="no-print mb-3 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-800">Draft: submit it when the figures are final.</div>}
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <div className="relative mb-3 text-center">
                    <div className="absolute top-0 right-0 rounded border border-black px-2 py-0.5 font-semibold">MUSHAK-4.3</div>
                    <div>Government of the People's Republic of Bangladesh</div>
                    <div>National Board of Revenue</div>
                    <div className="mt-1 text-lg font-bold">INPUT-OUTPUT COEFFICIENT (PRICE DECLARATION)</div>
                    <div className="text-xs">[See rule 21]</div>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-x-10">
                    <div>
                        <div>Name of Registered Person: <b>{co.name}</b></div>
                        <div>BIN: <b>{co.bin}</b></div>
                        <div>Address: {co.address}</div>
                    </div>
                    <div>
                        <div>Declaration No: <b>{t.number}</b></div>
                        <div>Date of Submission: {dmy(t.date)}</div>
                        <div>Date of First Supply: {dmy(t.effective_date)}</div>
                    </div>
                </div>
                <table className="grid-tbl">
                    <thead>
                        <tr>
                            <th rowSpan="2">SL</th><th rowSpan="2">HS Code / Service Code</th><th rowSpan="2">Name and Description of Goods / Services Supplied</th><th rowSpan="2">Unit of Supply</th>
                            <th colSpan="5">Raw materials / packing materials used (with wastage)</th>
                            <th colSpan="2">Value addition</th><th rowSpan="2">Remarks</th>
                        </tr>
                        <tr><th>Description</th><th>Quantity incl. Wastage</th><th>Wastage %</th><th>Purchase Price</th><th>Value (Tk)</th><th>Head</th><th>Amount (Tk)</th></tr>
                        <tr className="text-[10px]">{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <th key={n}>({n})</th>)}</tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: rows }).map((_, i) => {
                            const l = t.inputs[i]; const x = va[i];
                            return (
                                <tr key={i}>
                                    {i === 0 && <>
                                        <td rowSpan={rows} className="text-center align-top">1</td>
                                        <td rowSpan={rows} className="align-top">{t.item.hs_code}</td>
                                        <td rowSpan={rows} className="align-top">{t.item.name}</td>
                                        <td rowSpan={rows} className="align-top">{q4(t.output_qty)} {t.item.unit?.name}</td>
                                    </>}
                                    <td>{l ? `${l.item.name}${l.item.hs_code ? ` (HS ${l.item.hs_code})` : ''}` : ''}</td>
                                    <td className="text-right">{l ? `${q4(Number(l.qty) * (1 + Number(l.wastage_pct) / 100))} ${l.item.unit?.name || ''}` : ''}</td>
                                    <td className="text-right">{l ? `${Number(l.wastage_pct)}%` : ''}</td>
                                    <td className="text-right">{l ? money(l.rate) : ''}</td>
                                    <td className="text-right">{l ? money(l.value) : ''}</td>
                                    <td>{x?.head}</td><td className="text-right">{x ? money(x.amount) : ''}</td>
                                    {i === 0 && <td rowSpan={rows} className="align-top">{t.note}</td>}
                                </tr>
                            );
                        })}
                        <tr className="font-semibold"><td colSpan="8" className="text-right">Total</td><td className="text-right">{money(t.material_cost)}</td><td></td><td className="text-right">{money(t.value_addition)}</td><td></td></tr>
                    </tbody>
                </table>
                <table className="grid-tbl mt-3 w-auto">
                    <tbody>
                        <tr><td>Total cost for {q4(t.output_qty)} {t.item.unit?.name}</td><td className="text-right">{money(Number(t.material_cost) + Number(t.value_addition))}</td></tr>
                        <tr><td>Cost per unit</td><td className="text-right">{money(per)}</td></tr>
                        <tr className="font-semibold"><td>Declared price per unit (excl. SD and VAT)</td><td className="text-right">{money(t.sale_price)}</td></tr>
                    </tbody>
                </table>
                <div className="mt-10 flex items-end justify-between">
                    <div className="text-xs">
                        <div>Name of the authorized person: {co.authorized_person}</div>
                        <div>Designation: {co.authorized_designation}</div>
                    </div>
                    <div className="w-56 border-t border-black pt-1 text-center text-xs">Signature &amp; Seal</div>
                </div>
            </div></div>
        </>
    );
}
