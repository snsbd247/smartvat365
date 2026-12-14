import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { GovHead, OfficerQr, RLabels } from '../components/PrintParts';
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
            <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
                <GovHead form="6.5" title="Transfer Challan" rule="See Clause (e) of Sub-Rule(1) of Rule (40)" />
                <RLabels className="mt-6 mb-3" w="w-[260px]" rows={[['Name of the Registered Person', co.name], ['BIN of the Registered Person', co.bin],
                    ['Address of the Unit/Branch/Warehouse of Sender', `${t.from_location.name}${fb ? `, ${fb.name}` : ''}${fb?.address ? `, ${fb.address}` : ''}${fb?.bin ? ` (BIN ${fb.bin})` : ''}`],
                    ['Address of the Unit/Branch/Warehouse of Recipient', `${t.to_location.name}${tb ? `, ${tb.name}` : ''}${tb?.address ? `, ${tb.address}` : ''}${tb?.bin ? ` (BIN ${tb.bin})` : ''}`]]} />
                <div className="mb-1 grid grid-cols-2 text-[12px] leading-6">
                    <RLabels w="w-[200px]" rows={[['Invoice No', t.number], ['Vehicle Type & No', t.vehicle_no]]} />
                    <div className="text-right">Date of Issue : <b>{dmy(t.date).replace(/\//g, '-')}</b><br />Time of Issue : <b>{t.issue_time}</b></div>
                </div>
                <table className="grid-tbl text-[12px]">
                    <thead>
                        <tr><th className="w-14">SL No.</th><th className="text-left">Description of Goods ( with specific brand name where applicable)</th><th>Quantity</th><th>Value</th><th>Remarks</th></tr>
                        <tr>{[1, 2, 3, 4, 5].map((n) => <th key={n}>{n}</th>)}</tr>
                    </thead>
                    <tbody>
                        {t.lines.map((l) => (
                            <tr key={l.id}>
                                <td className="text-center">{l.sl}</td>
                                <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}</td>
                                <td className="text-right">{qty(l.qty)} {l.item.unit?.name}</td>
                                <td className="text-right">{money(l.value)}</td>
                                <td>{[l.remarks, Number(l.tax_amount) ? `Tax Tk ${money(l.tax_amount)}` : ''].filter(Boolean).join('; ')}</td>
                            </tr>
                        ))}
                        <tr><td colSpan="2" className="text-right font-bold">Total :</td><td className="text-right">{qty(t.total_qty)}</td><td className="text-right">{money(t.total_value)}</td><td></td></tr>
                    </tbody>
                </table>
                {t.note && <div className="mt-2 text-xs">Note: {t.note}</div>}
                <OfficerQr company={co} seal label="Name of the person Incharge of the Company authority" qr={`Mushak-6.5 ${t.number} | ${dmy(t.date)} | BIN ${co.bin} | ${t.from_location.name} to ${t.to_location.name} | Value ${money(t.total_value)}`} />
            </div></div>
        </>
    );
}
