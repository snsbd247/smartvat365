import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, Modal, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

const STATUS = { draft: 'Draft', applied: 'Applied', disposed: 'Disposed', cancelled: 'Cancelled' };

/* ---------------- List ---------------- */
export function DisposalList() {
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', status: '' });
    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/disposals', { params: f }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [f, me.year_id]);

    return (
        <>
            <PageHeader title="Unused Raw Materials (Mushak-4.4)" subtitle="Purchased inputs that cannot be used. Apply to the VAT office, then record the approval; the stock is written off on the disposal date.">
                {rows?.length > 0 && <ExportBtn name="mushak-4.4" />}
                {can('operator') && <Link className="btn-primary" to="/disposals/new">+ New Application</Link>}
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
                        <thead><tr><th>No</th><th>Date</th><th>Location</th><th>Purchase</th><th>Reason</th><th className="num">Quantity</th><th className="num">Value</th><th className="num">VAT</th><th>Approval</th><th>Disposed</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((x) => (
                                <tr key={x.id} className={x.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`/disposals/${x.id}`}>{x.number}</Link></td><td>{dmy(x.date)}</td><td>{x.location?.name}</td><td>{x.against?.number}</td>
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

export function DisposalForm() {
    const { id } = useParams();
    const nav = useNavigate();
    const toast = useToast();
    const { me } = useAuth();
    const [lk, setLk] = useState(null);
    const [buys, setBuys] = useState([]);
    const [h, setH] = useState(null);
    const [lines, setLines] = useState([blank()]);
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.get('/lookups').then(({ data: L }) => {
            setLk(L);
            if (!id) {
                const b = me.user.branch_id || L.branches[0]?.id;
                setH({ date: today(), branch_id: b, location_id: Math.min(...L.locations.map((l) => l.id)), against_id: '', reason: '', method: '' });
            }
        });
        Promise.all(['purchase', 'import'].map((s) => api.get(`/vouchers/${s}`, { params: { status: 'approved' } }))).then((rs) => setBuys(rs.flatMap((r) => r.data)));
        if (id) {
            api.get(`/disposals/${id}`).then(({ data: x }) => {
                setH({ date: x.date, branch_id: x.branch_id, location_id: x.location_id, against_id: x.against_id || '', reason: x.reason, method: x.method || '' });
                setLines(x.lines.map((l) => ({ item_id: l.item_id, description: l.description || '', batch: l.batch || '', qty: l.qty, rate: l.rate, recovery_amount: l.recovery_amount })));
            });
        }
    }, [id]);

    const items = lk?.items || [];
    const opts = useMemo(() => items.filter((i) => i.item_type !== 'service').map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code })), [items]);
    if (!lk || !h) return <Spinner />;

    const itemOf = (iid) => items.find((i) => i.id === Number(iid));
    const setLine = (i, p) => setLines(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));
    // pick the purchase: its items and purchase rates fill the lines
    const pickBuy = async (vid) => {
        setH((x) => ({ ...x, against_id: vid }));
        if (!vid) return;
        const src = buys.find((b) => String(b.id) === String(vid));
        const { data: v } = await api.get(`/vouchers/${src?.vtype === 'IMPORT' ? 'import' : 'purchase'}/${vid}`);
        setLines(v.lines.map((l) => ({ ...blank(), item_id: l.item_id, rate: round2(Number(l.base_amount) / Number(l.qty)), qty: '' })));
    };
    const tot = lines.reduce((a, l) => ({ q: a.q + Number(l.qty || 0), v: a.v + round2(Number(l.qty || 0) * Number(l.rate || 0)), r: a.r + Number(l.recovery_amount || 0) }), { q: 0, v: 0, r: 0 });

    const save = async () => {
        setBusy(true); setErrs({});
        try {
            const body = { ...h, lines: lines.filter((l) => l.item_id && l.qty !== '') };
            const { data } = id ? await api.put(`/disposals/${id}`, body) : await api.post('/disposals', body);
            toast(`${data.number} saved`); nav(`/disposals/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} Unused Raw Materials (Mushak-4.4)`}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
            </PageHeader>
            <div className="card mb-3 grid gap-3 p-4 md:grid-cols-4">
                <Field label="Application Date" required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                <Field label="Branch" required error={errs.branch_id}>
                    <select className="input" value={h.branch_id} onChange={(e) => setH({ ...h, branch_id: e.target.value })}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Location / Store" required error={errs.location_id}>
                    <select className="input" value={h.location_id} onChange={(e) => setH({ ...h, location_id: e.target.value })}>{lk.locations.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Purchase / Import (optional)" error={errs.against_id}>
                    <SearchSelect value={h.against_id} onChange={pickBuy} placeholder="Select purchase…"
                        options={[{ value: '', label: 'Not linked' }, ...buys.map((v) => ({ value: v.id, label: v.number, sub: `${v.party_name} · ${v.supplier_challan_no || ''}` }))]} />
                </Field>
                <Field label="Reason the goods cannot be used" required error={errs.reason} className="md:col-span-2"><input className="input" value={h.reason} onChange={(e) => setH({ ...h, reason: e.target.value })} /></Field>
                <Field label="Proposed method of disposal" className="md:col-span-2"><input className="input" placeholder="e.g. destroy / sell as scrap" value={h.method} onChange={(e) => setH({ ...h, method: e.target.value })} /></Field>
            </div>
            {errs.lines && <div className="mb-2 text-sm text-rose-600">{errs.lines}</div>}
            <div className="card overflow-x-auto">
                <table className="tbl">
                    <thead><tr><th>#</th><th className="min-w-64">Item</th><th>Description</th><th>Batch</th><th className="num">Quantity</th><th className="num">Rate</th><th className="num">Value</th><th className="num">Scrap / Recovery</th><th></th></tr></thead>
                    <tbody>
                        {lines.map((l, i) => (
                            <tr key={i}>
                                <td>{i + 1}</td>
                                <td><SearchSelect options={opts} value={l.item_id} onChange={(v) => setLine(i, { item_id: v, rate: l.rate || itemOf(v)?.purchase_price || '' })} placeholder="Select item…" />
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
            <p className="mt-2 text-xs text-slate-500">VAT is worked out at the purchase's VAT rate (or the item's rate when not linked). Lines without a quantity are left out.</p>
        </>
    );
}

/* ---------------- View + Mushak-4.4 print ---------------- */
export function DisposalView() {
    const { id } = useParams();
    const { can, me } = useAuth();
    const toast = useToast();
    const [x, setX] = useState(null);
    const [ask, setAsk] = useState(null);
    const [errs, setErrs] = useState({});
    useEffect(() => { api.get(`/disposals/${id}`).then((r) => setX(r.data)); }, [id]);
    if (!x) return <Spinner />;
    const co = me.company || {};
    const act = async (what, body) => {
        if (what === 'cancel' && !confirm(x.status === 'disposed' ? 'Cancel? The written-off stock comes back.' : 'Cancel this application?')) return;
        try { const { data } = await api.post(`/disposals/${id}/${what}`, body); setX(data); setAsk(null); toast('Done'); }
        catch (e) { const er = errorOf(e); setErrs(er.fields || {}); toast(er.message, 'error'); }
    };

    return (
        <>
            <PageHeader title={`Mushak-4.4 ${x.number}`} subtitle={<StatusBadge status={x.status} />}>
                <Link className="btn-light" to="/disposals">List</Link>
                {x.status === 'draft' && can('operator') && <Link className="btn-light" to={`/disposals/${id}/edit`}>Edit</Link>}
                {x.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('apply')}>Mark Applied</button>}
                {x.status === 'applied' && can('manager') && <button className="btn-primary" onClick={() => { setErrs({}); setAsk({ approval_no: '', approval_date: today(), disposal_date: today() }); }}>Record Disposal</button>}
                {x.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            {x.status === 'disposed' && <div className="no-print mb-3 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Disposed on {dmy(x.disposal_date)} under approval {x.approval_no} ({dmy(x.approval_date)}). Stock was written off from {x.location?.name}.</div>}
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <div className="relative mb-3 text-center">
                    <div className="absolute top-0 right-0 rounded border border-black px-2 py-0.5 font-semibold">MUSHAK-4.4</div>
                    <div>Government of the People's Republic of Bangladesh</div>
                    <div>National Board of Revenue</div>
                    <div className="mt-1 text-lg font-bold">APPLICATION FOR DISPOSAL OF UNUSED / UNUSABLE INPUTS</div>
                    <div className="text-xs">[See rule 25]</div>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-x-10">
                    <div>
                        <div>Name of Registered Person: <b>{co.name}</b></div>
                        <div>BIN: <b>{x.branch?.bin || co.bin}</b></div>
                        <div>Address: {x.branch?.address || co.address}</div>
                        <div>Place of storage: {x.location?.name}</div>
                    </div>
                    <div className="text-right">
                        <div>Application No: <b>{x.number}</b></div>
                        <div>Date: {dmy(x.date)}</div>
                        {x.against && <div>Purchase: {x.against.number}{x.against.supplier_challan_no ? ` (${[x.against.supplier_challan_no, dmy(x.against.supplier_challan_date)].filter(Boolean).join(', ')})` : ''}</div>}
                        {x.against && <div>Supplier: {x.against.party_name}</div>}
                    </div>
                </div>
                <table className="grid-tbl">
                    <thead>
                        <tr><th className="w-8">SL</th><th>Description of Inputs</th><th>Batch</th><th>Quantity</th><th>Purchase Value (Tk)</th><th>VAT Rate</th><th>VAT on Inputs (Tk)</th><th>Recommended / Scrap Value (Tk)</th></tr>
                        <tr className="text-[10px]">{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <th key={n}>({n})</th>)}</tr>
                    </thead>
                    <tbody>
                        {x.lines.map((l) => (
                            <tr key={l.id}>
                                <td className="text-center">{l.sl}</td><td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.item.hs_code ? ` (HS ${l.item.hs_code})` : ''}</td><td>{l.batch}</td>
                                <td className="text-right">{qty(l.qty)} {l.item.unit?.name}</td><td className="text-right">{money(l.value)}</td><td className="text-right">{Number(l.vat_rate)}%</td>
                                <td className="text-right">{money(l.vat_amount)}</td><td className="text-right">{money(l.recovery_amount)}</td>
                            </tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="3" className="text-right">Total</td><td className="text-right">{qty(x.total_qty)}</td><td className="text-right">{money(x.total_value)}</td><td></td><td className="text-right">{money(x.total_vat)}</td><td className="text-right">{money(x.total_recovery)}</td></tr>
                    </tbody>
                </table>
                <div className="mt-3">Reason the inputs cannot be used: {x.reason}</div>
                {x.method && <div>Proposed method of disposal: {x.method}</div>}
                {x.approval_no && <div className="mt-2">Approval No / Date: {x.approval_no}, {dmy(x.approval_date)} · Disposed on: {dmy(x.disposal_date)}</div>}
                <div className="mt-10 flex items-end justify-between">
                    <div className="text-xs">
                        <div>Name of the authorized person: {co.authorized_person}</div>
                        <div>Designation: {co.authorized_designation}</div>
                    </div>
                    <div className="w-56 border-t border-black pt-1 text-center text-xs">Signature &amp; Seal</div>
                </div>
            </div></div>
            {ask && (
                <Modal title="Record disposal" onClose={() => setAsk(null)}>
                    <div className="grid gap-3">
                        <Field label="VAT office approval no" required error={errs.approval_no}><input className="input" value={ask.approval_no} onChange={(e) => setAsk({ ...ask, approval_no: e.target.value })} /></Field>
                        <Field label="Approval date" required error={errs.approval_date}><input type="date" className="input" value={ask.approval_date} onChange={(e) => setAsk({ ...ask, approval_date: e.target.value })} /></Field>
                        <Field label="Disposal date (stock leaves on this date)" required error={errs.disposal_date}><input type="date" className="input" value={ask.disposal_date} onChange={(e) => setAsk({ ...ask, disposal_date: e.target.value })} /></Field>
                        <div className="flex justify-end gap-2"><button className="btn-light" onClick={() => setAsk(null)}>Close</button><button className="btn-primary" onClick={() => act('dispose', ask)}>Save</button></div>
                    </div>
                </Modal>
            )}
        </>
    );
}
