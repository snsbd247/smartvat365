import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

const locName = (l) => (l ? `${l.name}${l.branch ? ` (${l.branch.name})` : ''}` : '');

/* ---------------- List ---------------- */
export function TransferList() {
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', from: '', to: '', status: '' });
    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/stock-transfers', { params: f }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [f, me.year_id]);

    return (
        <>
            <PageHeader title="Stock Transfer (Mushak-6.5)" subtitle="Goods moved between stores / branches of the company. No sale and no ledger posting; stock moves on approval.">
                {rows?.length > 0 && <ExportBtn name="stock-transfers" />}
                {can('operator') && <Link className="btn-primary" to="/stock-transfers/new">+ New Transfer</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="TC no / vehicle" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
                <Field label="Status">
                    <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                        <option value="">All</option><option value="draft">Draft</option><option value="approved">Approved</option><option value="cancelled">Cancelled</option>
                    </select>
                </Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>Challan No</th><th>Date</th><th>From</th><th>To</th><th>Vehicle</th><th className="num">Quantity</th><th className="num">Value</th><th className="num">Tax</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((t) => (
                                <tr key={t.id} className={t.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`/stock-transfers/${t.id}`}>{t.number}</Link></td><td>{dmy(t.date)}</td>
                                    <td>{locName(t.from_location)}</td><td>{locName(t.to_location)}</td><td>{t.vehicle_no}</td>
                                    <td className="num">{qty(t.total_qty)}</td><td className="num">{money(t.total_value)}</td><td className="num">{money(t.total_tax)}</td>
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
const blank = () => ({ item_id: '', description: '', qty: '', rate: '', remarks: '' });

export function TransferForm() {
    const { id } = useParams();
    const nav = useNavigate();
    const toast = useToast();
    const [lk, setLk] = useState(null);
    const [h, setH] = useState({ date: today(), issue_time: '', from_location_id: '', to_location_id: '', vehicle_no: '', note: '' });
    const [lines, setLines] = useState([blank()]);
    const [stock, setStock] = useState({});
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.get('/lookups').then((r) => {
            setLk(r.data);
            if (!id && r.data.locations.length) setH((x) => ({ ...x, from_location_id: x.from_location_id || Math.min(...r.data.locations.map((l) => l.id)) }));
        });
        if (id) {
            api.get(`/stock-transfers/${id}`).then(({ data: t }) => {
                setH({ date: t.date, issue_time: t.issue_time || '', from_location_id: t.from_location_id, to_location_id: t.to_location_id, vehicle_no: t.vehicle_no || '', note: t.note || '' });
                setLines(t.lines.map((l) => ({ item_id: l.item_id, description: l.description || '', qty: l.qty, rate: l.rate, remarks: l.remarks || '' })));
            });
        }
    }, [id]);

    // stock at the sending location on the transfer date, per item
    const ids = lines.map((l) => l.item_id).filter(Boolean).join(',');
    useEffect(() => {
        if (!h.from_location_id) return;
        [...new Set(ids.split(',').filter(Boolean))].forEach((iid) =>
            api.get('/stock-transfers/stock', { params: { item_id: iid, location_id: h.from_location_id, date: h.date } })
                .then((r) => setStock((s) => ({ ...s, [iid]: r.data.stock }))));
    }, [ids, h.from_location_id, h.date]);

    const items = useMemo(() => (lk?.items || []).filter((i) => i.item_type !== 'service'), [lk]);
    const opts = useMemo(() => items.map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code })), [items]);
    const locOpts = useMemo(() => (lk?.locations || []).map((l) => {
        const b = lk.branches.find((x) => x.id === l.branch_id);
        return { value: l.id, label: `${l.name}${b ? ` (${b.name})` : ''}` };
    }), [lk]);
    if (!lk) return <Spinner />;

    const itemOf = (iid) => items.find((i) => i.id === Number(iid));
    const setLine = (i, patch) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
    const pick = (i, iid) => {
        const it = itemOf(iid);
        setLine(i, { item_id: iid, rate: it?.purchase_price || '', description: it?.description || '' });
    };
    const calc = (l) => {
        const it = itemOf(l.item_id);
        const value = round2(Number(l.qty || 0) * Number(l.rate || 0));
        const sd = round2(value * Number(it?.sd_rate || 0) / 100);
        return { value, tax: round2(sd + round2((value + sd) * Number(it?.vat_rate || 0) / 100)) };
    };
    const tot = lines.reduce((a, l) => { const c = calc(l); return { q: a.q + Number(l.qty || 0), v: a.v + c.value, t: a.t + c.tax }; }, { q: 0, v: 0, t: 0 });

    const save = async () => {
        setBusy(true); setErrs({});
        const body = { ...h, lines: lines.filter((l) => l.item_id) };
        try {
            const { data } = id ? await api.put(`/stock-transfers/${id}`, body) : await api.post('/stock-transfers', body);
            toast('Saved'); nav(`/stock-transfers/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} Stock Transfer (Mushak-6.5)`} subtitle="Save as draft, then approve. On approval the stock leaves the sending location and arrives at the receiving one.">
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
            </PageHeader>
            <div className="card mb-3 grid gap-3 p-4 md:grid-cols-3">
                <Field label="Date" required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                <Field label="Issue Time"><input type="time" className="input" value={h.issue_time} onChange={(e) => setH({ ...h, issue_time: e.target.value })} /></Field>
                <Field label="Type and No. of Vehicle"><input className="input" value={h.vehicle_no} onChange={(e) => setH({ ...h, vehicle_no: e.target.value })} /></Field>
                <Field label="Transfer From" required error={errs.from_location_id}><SearchSelect options={locOpts} value={h.from_location_id} onChange={(v) => setH({ ...h, from_location_id: v })} /></Field>
                <Field label="Transfer To" required error={errs.to_location_id}><SearchSelect options={locOpts.filter((o) => o.value !== Number(h.from_location_id))} value={h.to_location_id} onChange={(v) => setH({ ...h, to_location_id: v })} /></Field>
                <Field label="Note"><input className="input" value={h.note} onChange={(e) => setH({ ...h, note: e.target.value })} /></Field>
            </div>
            {locOpts.length < 2 && <div className="mb-3 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-800">Only one location exists. Add another under Masters → Locations / Stores first.</div>}
            <div className="card overflow-x-auto">
                <table className="tbl">
                    <thead><tr><th className="w-8">#</th><th className="min-w-64">Item</th><th>Description</th><th className="num">Available</th><th className="num">Quantity</th><th className="num">Rate (cost)</th><th className="num">Value</th><th className="num">Tax (SD+VAT)</th><th>Remarks</th><th></th></tr></thead>
                    <tbody>
                        {lines.map((l, i) => {
                            const c = calc(l);
                            const it = itemOf(l.item_id);
                            const av = stock[l.item_id];
                            const short = av !== undefined && Number(l.qty || 0) > av + 0.0005;
                            return (
                                <tr key={i}>
                                    <td>{i + 1}</td>
                                    <td><SearchSelect options={opts} value={l.item_id} onChange={(v) => pick(i, v)} placeholder="Select item…" />{errs[`lines.${i}.item_id`] && <div className="text-xs text-rose-600">{errs[`lines.${i}.item_id`]}</div>}</td>
                                    <td><input className="input" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} /></td>
                                    <td className={`num ${short ? 'text-rose-600' : 'text-slate-500'}`}>{av === undefined ? '' : `${qty(av)} ${it?.unit?.name || ''}`}</td>
                                    <td><input type="number" min="0" className="input w-28 text-right" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /></td>
                                    <td><input type="number" min="0" className="input w-28 text-right" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} /></td>
                                    <td className="num">{money(c.value)}</td><td className="num">{money(c.tax)}</td>
                                    <td><input className="input w-36" value={l.remarks} onChange={(e) => setLine(i, { remarks: e.target.value })} /></td>
                                    <td>{lines.length > 1 && <button className="text-rose-600" onClick={() => setLines(lines.filter((_, k) => k !== i))}>✕</button>}</td>
                                </tr>
                            );
                        })}
                        <tr className="font-semibold"><td colSpan="4"><button className="btn-light" onClick={() => setLines([...lines, blank()])}>+ Add line</button></td>
                            <td className="num">{qty(tot.q)}</td><td></td><td className="num">{money(tot.v)}</td><td className="num">{money(tot.t)}</td><td colSpan="2"></td></tr>
                    </tbody>
                </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">Tax is shown on Mushak-6.5 for information; a transfer is not a supply and is not in the VAT return.</p>
        </>
    );
}

/* ---------------- View + Mushak-6.5 print ---------------- */
export function TransferView() {
    const { id } = useParams();
    const { can, me } = useAuth();
    const toast = useToast();
    const [t, setT] = useState(null);
    useEffect(() => { api.get(`/stock-transfers/${id}`).then((r) => setT(r.data)); }, [id]);
    if (!t) return <Spinner />;
    const co = me.company || {};
    const act = async (what) => {
        if (what === 'cancel' && !confirm('Cancel this transfer? The stock goes back to the sending location.')) return;
        try { const { data } = await api.post(`/stock-transfers/${id}/${what}`); setT(data); toast(what === 'approve' ? 'Approved' : 'Cancelled'); } catch (x) { toast(errorOf(x).message, 'error'); }
    };
    const fb = t.from_location.branch; const tb = t.to_location.branch;

    return (
        <>
            <PageHeader title={`Stock Transfer ${t.number}`} subtitle={<StatusBadge status={t.status} />}>
                <Link className="btn-light" to="/stock-transfers">List</Link>
                {t.status === 'draft' && can('operator') && <Link className="btn-light" to={`/stock-transfers/${id}/edit`}>Edit</Link>}
                {t.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('approve')}>Approve</button>}
                {t.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            {t.status === 'cancelled' && <div className="no-print mb-3 rounded-md bg-rose-50 px-4 py-2 text-sm text-rose-700">This transfer is cancelled; no stock moved.</div>}
            {t.status === 'draft' && <div className="no-print mb-3 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-800">Draft: stock has not moved yet. Approve to move it.</div>}
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <div className="relative mb-3 text-center">
                    <div className="absolute top-0 right-0 rounded border border-black px-2 py-0.5 font-semibold">MUSHAK-6.5</div>
                    <div>Government of the People's Republic of Bangladesh</div>
                    <div>National Board of Revenue</div>
                    <div className="mt-1 text-lg font-bold">TRANSFER CHALLAN FOR GOODS TRANSFERRED FROM CENTRAL REGISTERED UNIT TO BRANCH / WAREHOUSE</div>
                    <div className="text-xs">[See clause (e) of sub-rule (1) of rule 40]</div>
                </div>
                <div className="mb-3 text-center">
                    <div>Name of Registered Person: <b>{co.name}</b></div>
                    <div>BIN: <b>{co.bin}</b></div>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-x-10">
                    <div>
                        <div>Name of Sending Branch / Store: <b>{t.from_location.name}{fb ? `, ${fb.name}` : ''}</b></div>
                        <div>Address: {fb?.address}</div>
                        {fb?.bin && <div>Branch BIN: {fb.bin}</div>}
                    </div>
                    <div>
                        <div>Challan No: <b>{t.number}</b></div>
                        <div>Date of Issue: {dmy(t.date)}</div>
                        <div>Time of Issue: {t.issue_time}</div>
                    </div>
                    <div className="mt-2">
                        <div>Name of Receiving Branch / Store: <b>{t.to_location.name}{tb ? `, ${tb.name}` : ''}</b></div>
                        <div>Address: {tb?.address}</div>
                        {tb?.bin && <div>Branch BIN: {tb.bin}</div>}
                    </div>
                    <div className="mt-2"><div>Type and No. of Vehicle: {t.vehicle_no}</div></div>
                </div>
                <table className="grid-tbl">
                    <thead>
                        <tr><th className="w-8">SL</th><th>Description of Goods (with brand, if any)</th><th>Quantity</th><th>Value excl. Taxes (Tk)</th><th>Applicable Tax (Tk)</th><th>Remarks</th></tr>
                        <tr className="text-[10px]">{[1, 2, 3, 4, 5, 6].map((n) => <th key={n}>({n})</th>)}</tr>
                    </thead>
                    <tbody>
                        {t.lines.map((l) => (
                            <tr key={l.id}>
                                <td className="text-center">{l.sl}</td>
                                <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.item.hs_code ? ` (HS ${l.item.hs_code})` : ''}</td>
                                <td className="text-right">{qty(l.qty)} {l.item.unit?.name}</td>
                                <td className="text-right">{money(l.value)}</td>
                                <td className="text-right">{money(l.tax_amount)}</td>
                                <td>{l.remarks}</td>
                            </tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="2" className="text-right">Total</td><td className="text-right">{qty(t.total_qty)}</td><td className="text-right">{money(t.total_value)}</td><td className="text-right">{money(t.total_tax)}</td><td></td></tr>
                    </tbody>
                </table>
                {t.note && <div className="mt-2 text-xs">Note: {t.note}</div>}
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
