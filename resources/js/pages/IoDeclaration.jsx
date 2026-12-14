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
const q6 = (v) => Number(v || 0).toFixed(6);
const q8 = (v) => Number(v || 0).toFixed(8);
function Head43() {
    return (
        <div className="relative text-center">
            <div className="absolute top-0 right-0 border-2 border-black px-2 py-0.5 font-bold">Mushak-4.3</div>
            <div className="text-[14px] font-bold">Government of the People's Republic of Bangladesh</div>
            <div className="text-[14px] font-bold">National Board of Revenue</div>
            <div className="text-[11px]">Input-Output Coefficient Declaration</div>
            <div className="text-[11px]">[See rule 21]</div>
        </div>
    );
}
function Box({ title, rows, wide }) {
    return (
        <div className="mt-3 border border-black">
            <div className="border-b border-black px-1 font-bold">{title}</div>
            <table className="w-full [&_tr:last-child_td]:border-b-0"><tbody>
                {rows.map(([k, v]) => (
                    <tr key={k}><td className={`${wide ? 'w-1/2' : 'w-1/4'} border-b border-black px-1`}>{k}</td><td className="w-4 border-b border-black text-center">:</td><td className="border-b border-black px-1">{v}</td></tr>
                ))}
            </tbody></table>
        </div>
    );
}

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
    const out = Number(t.output_qty) || 1;
    const per = (Number(t.material_cost) + Number(t.value_addition)) / out;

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
            <div className="overflow-x-auto"><div className="print-sheet portrait text-[12px]">
                <Head43 />
                <Box title="Part-1: Taxpayer's Information" rows={[
                    ['Name of the taxpayer', co.name], ['Address', co.address], ['BIN', co.bin], ['Date of submission', dmy(t.date)]]} />
                <Box title="Part-2: Supply Information" wide rows={[
                    ['a. Date of first supply as per the declared coefficient', dmy(t.effective_date)],
                    ['b. H.S. code of the goods *', t.item.hs_code],
                    ['c. Commercial description of the goods *', t.item.description],
                    ['d. Name and description of the goods / service to be supplied (brand name where applicable) *', t.item.name],
                    ['e. Code of the goods (where applicable)', t.item.code],
                    ['f. Unit of supply *', t.item.unit?.name],
                    ['g. Unit price (BDT) *', money(per)],
                    ['h. Proposed sale price * (where applicable)', money(t.sale_price)]]} />
                <Box title="Part-3: Coefficient Information" rows={[
                    ['a. Details of raw materials *', 'See Sub-form Part-3(a)'],
                    ['b. Total raw materials', q6(Number(t.material_cost) / out)],
                    ['c. Value addition heads *', 'See Sub-form Part-3(c)'],
                    ['d. Total value addition', q6(Number(t.value_addition) / out)]]} />
                <div className="mt-3 border border-black">
                    <div className="border-b border-black px-1 font-bold">Part-4: Declaration</div>
                    <table className="w-full [&_tr:last-child_td]:border-b-0"><tbody>
                        {[['Name *', co.authorized_person], ['Designation *', co.authorized_designation], ['Mobile number *', co.phone], ['National ID number', ''], ['Email', co.email]].map(([k, v]) => (
                            <tr key={k}><td className="w-1/4 border-b border-black px-1">{k}</td><td className="w-4 border-b border-black text-center">:</td><td className="border-b border-black px-1">{v}</td></tr>
                        ))}
                    </tbody></table>
                    <p className="px-1 py-1">I hereby declare that the information provided in this declaration is complete, true and accurate. If any information is found to be untrue or incomplete, I may be subject to penal action under the Value Added Tax and Supplementary Duty Act, 2012 or any other law in force.</p>
                </div>
                <div className="mt-4 border border-black px-1 py-1 text-[11px]">
                    <div className="font-bold">Special instructions:</div>
                    <div>1) For goods / services supplied for the first time, or when the input-output coefficient declared earlier changes, a declaration must be submitted to the divisional office before the first supply.</div>
                    <div>2) Fields marked * are mandatory.</div>
                    <div>3) If the total price of inputs / raw materials changes by more than 7.5%, a new declaration must be submitted.</div>
                    <div>4) Copies of the bill of entry or tax invoices must be attached as proof of purchase of the inputs.</div>
                </div>

                <div style={{ breakBefore: 'page' }} className="pt-6">
                    <Head43 />
                    <div className="mt-4 font-bold">Sub-form Part-3(a): Details of raw materials</div>
                    <table className="grid-tbl text-[10px]">
                        <thead><tr>
                            <th>H.S. code / service code</th><th>Commercial description of goods / service</th><th>Description (brand name where applicable)</th>
                            <th>Quantity of input (with wastage) *</th><th>Unit of supply *</th><th>Purchase price</th><th>Wastage quantity *</th><th>Wastage rate (%)</th><th>Remarks</th>
                        </tr></thead>
                        <tbody>
                            {t.inputs.map((l) => {
                                const net = Number(l.qty) / out, w = Number(l.wastage_pct);
                                return (
                                    <tr key={l.id}>
                                        <td>{l.item.hs_code}</td><td>{l.item.description}</td><td>{l.item.name}</td>
                                        <td className="text-right">{q8(net * (1 + w / 100))}</td><td className="text-center">{l.item.unit?.name}</td>
                                        <td className="text-right">{q6(Number(l.value) / out)}</td><td className="text-right">{q8(net * w / 100)}</td>
                                        <td className="text-right">{w.toFixed(2)}%</td><td></td>
                                    </tr>
                                );
                            })}
                            <tr className="font-semibold"><td colSpan="3" className="text-right">Total :</td>
                                <td className="text-right">{q8(t.inputs.reduce((a, l) => a + Number(l.qty) * (1 + Number(l.wastage_pct) / 100), 0) / out)}</td><td></td>
                                <td className="text-right">{money(Number(t.material_cost) / out)}</td>
                                <td className="text-right">{q8(t.inputs.reduce((a, l) => a + Number(l.qty) * Number(l.wastage_pct) / 100, 0) / out)}</td><td></td><td></td></tr>
                        </tbody>
                    </table>
                    <div className="mt-5 font-bold">Sub-form Part-3(c): Value addition heads</div>
                    <table className="grid-tbl w-4/5 text-[11px]">
                        <thead><tr><th>Value addition head *</th><th className="w-32">Value *</th><th className="w-40">Remarks</th></tr></thead>
                        <tbody>
                            {va.map((x, i) => <tr key={i}><td>{x.head}</td><td className="text-right">{money(Number(x.amount) / out)}</td><td></td></tr>)}
                            <tr className="font-semibold"><td className="text-right">Total :</td><td className="text-right">{money(Number(t.value_addition) / out)}</td><td></td></tr>
                        </tbody>
                    </table>
                    {t.note && <div className="mt-3">Note: {t.note}</div>}
                </div>
            </div></div>
        </>
    );
}
