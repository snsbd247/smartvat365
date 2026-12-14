import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

const STATUS = { draft: 'Draft', approved: 'Approved', cancelled: 'Cancelled' };
const r4 = (v) => Math.round(Number(v) * 10000) / 10000;

/* ---------------- List ---------------- */
export function ProductionList() {
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', status: '' });
    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/productions', { params: f }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [f, me.year_id]);

    return (
        <>
            <PageHeader title="Production" subtitle="Raw materials consumed and finished goods made. Pick a Mushak-4.3 declaration to fill the inputs; approving moves the stock.">
                {rows?.length > 0 && <ExportBtn name="production" />}
                {can('operator') && <Link className="btn-primary" to="/productions/new">+ New Production</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="No / batch" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="Status">
                    <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                        <option value="">All</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                </Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>No</th><th>Date</th><th>Location</th><th>Finished Good</th><th className="num">Quantity</th><th>Batch</th><th>Mushak-4.3</th><th className="num">Material Cost</th><th className="num">Total Cost</th><th className="num">Unit Cost</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((x) => (
                                <tr key={x.id} className={x.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`/productions/${x.id}`}>{x.number}</Link></td><td>{dmy(x.date)}</td><td>{x.location?.name}</td>
                                    <td>{x.item?.name}</td><td className="num">{qty(x.qty)} {x.item?.unit?.name}</td><td>{x.batch}</td><td>{x.declaration?.number}</td>
                                    <td className="num">{money(x.material_cost)}</td><td className="num">{money(x.total_cost)}</td><td className="num">{money(x.total_cost / x.qty)}</td><td><StatusBadge status={x.status} /></td>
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
const blank = () => ({ item_id: '', qty: '', rate: '' });

export function ProductionForm() {
    const { id } = useParams();
    const nav = useNavigate();
    const toast = useToast();
    const { me } = useAuth();
    const [lk, setLk] = useState(null);
    const [decls, setDecls] = useState([]);
    const [h, setH] = useState(null);
    const [lines, setLines] = useState([blank()]);
    const [stock, setStock] = useState({});
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.get('/lookups').then(({ data: L }) => {
            setLk(L);
            if (!id) setH({ date: today(), branch_id: me.user.branch_id || L.branches[0]?.id, location_id: Math.min(...L.locations.map((l) => l.id)), io_declaration_id: '', item_id: '', qty: '', batch: '', value_addition: '', remarks: '', contract_party_id: '', contract_no: '' });
        });
        api.get('/io-declarations', { params: { status: 'submitted' } }).then((r) => setDecls(r.data));
        if (id) {
            api.get(`/productions/${id}`).then(({ data: x }) => {
                setH({ date: x.date, branch_id: x.branch_id, location_id: x.location_id, io_declaration_id: x.io_declaration_id || '', item_id: x.item_id, qty: x.qty, batch: x.batch || '', value_addition: x.value_addition, remarks: x.remarks || '',
                    contract_party_id: x.contract_party_id || '', contract_no: x.contract_no || '' });
                setLines(x.lines.map((l) => ({ item_id: l.item_id, qty: l.qty, rate: l.rate })));
            });
        }
    }, [id]);

    // stock of each input at the location on the date
    const key = lines.map((l) => l.item_id).join(',');
    useEffect(() => {
        if (!h) return;
        lines.filter((l) => l.item_id).forEach((l) => api.get('/stock-transfers/stock', { params: { item_id: l.item_id, location_id: h.location_id, date: h.date } })
            .then((r) => setStock((s) => ({ ...s, [l.item_id]: r.data.stock }))));
    }, [key, h?.location_id, h?.date]);

    const items = lk?.items || [];
    const fgOpts = useMemo(() => items.filter((i) => i.item_type === 'finished').map((i) => ({ value: i.id, label: `${i.code} - ${i.name}` })), [items]);
    const inOpts = useMemo(() => items.filter((i) => i.item_type !== 'service').map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.item_type })), [items]);
    if (!lk || !h) return <Spinner />;
    // production for an owner uses its goods, kept in the "Customer Goods Store"; own production goes back to the first store
    const homeStore = Math.min(...lk.locations.map((l) => l.id));
    const storeFor = (owner) => (owner ? lk.locations.find((l) => /customer goods/i.test(l.name))?.id ?? h.location_id : homeStore);
    const owners = [{ value: '', label: 'Own production' }, ...[...(lk.customers || []), ...(lk.suppliers || [])].map((p) => ({ value: p.id, label: p.name, sub: p.kind }))];
    const itemOf = (iid) => items.find((i) => i.id === Number(iid));
    const setLine = (i, p) => setLines(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));

    // inputs = declared qty x (1 + wastage) scaled to the quantity made; rates = average cost on the date
    const applyDecl = async (did, made) => {
        if (!did) return;
        const { data: io } = await api.get(`/io-declarations/${did}`);
        const q = Number(made || io.output_qty);
        const f = q / Number(io.output_qty);
        const ls = io.inputs.map((x) => ({ item_id: x.item_id, qty: r4(Number(x.qty) * (1 + Number(x.wastage_pct) / 100) * f), rate: x.rate }));
        const { data: cost } = await api.get('/productions/costs', { params: { date: h.date, items: ls.map((l) => l.item_id) } });
        setLines(ls.map((l) => ({ ...l, rate: cost[l.item_id] ?? l.rate })));
        setH((x) => ({ ...x, io_declaration_id: did, item_id: io.item_id, qty: q, value_addition: round2(Number(io.value_addition) * f) }));
    };
    const mat = lines.reduce((a, l) => a + round2(Number(l.qty || 0) * Number(l.rate || 0)), 0);
    const total = mat + Number(h.value_addition || 0);

    const save = async () => {
        setBusy(true); setErrs({});
        try {
            const body = { ...h, lines: lines.filter((l) => l.item_id) };
            const { data } = id ? await api.put(`/productions/${id}`, body) : await api.post('/productions', body);
            toast(`${data.number} saved`); nav(`/productions/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };
    const declOpts = [{ value: '', label: 'No declaration (enter inputs)' }, ...decls.map((d) => ({ value: d.id, label: `${d.number} - ${d.item?.name || ''}`, sub: `per ${qty(d.output_qty)} · from ${dmy(d.effective_date)}` }))];

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} Production`}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
            </PageHeader>
            <div className="card mb-3 grid gap-3 p-4 md:grid-cols-4">
                <Field label="Date" required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                <Field label="Branch" required error={errs.branch_id}>
                    <select className="input" value={h.branch_id} onChange={(e) => setH({ ...h, branch_id: e.target.value })}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Production location" required error={errs.location_id}>
                    <select className="input" value={h.location_id} onChange={(e) => setH({ ...h, location_id: e.target.value })}>{lk.locations.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Mushak-4.3 declaration" error={errs.io_declaration_id}><SearchSelect value={h.io_declaration_id} onChange={(v) => (v ? applyDecl(v, h.qty) : setH({ ...h, io_declaration_id: '' }))} options={declOpts} /></Field>
                <Field label="Finished good" required error={errs.item_id} className="md:col-span-2">
                    <SearchSelect value={h.item_id} onChange={(v) => setH({ ...h, item_id: v, io_declaration_id: '' })} options={fgOpts} placeholder="Select item…" />
                </Field>
                <Field label={`Quantity made${itemOf(h.item_id)?.unit ? ` (${itemOf(h.item_id).unit.name})` : ''}`} required error={errs.qty}>
                    <input type="number" min="0" className="input text-right" value={h.qty} onChange={(e) => setH({ ...h, qty: e.target.value })}
                        onBlur={() => h.io_declaration_id && h.qty && applyDecl(h.io_declaration_id, h.qty)} />
                </Field>
                <Field label="Batch"><input className="input" value={h.batch} onChange={(e) => setH({ ...h, batch: e.target.value })} /></Field>
                <Field label="Value addition (labour, overheads)" error={errs.value_addition}><input type="number" min="0" className="input text-right" value={h.value_addition} onChange={(e) => setH({ ...h, value_addition: e.target.value })} /></Field>
                <Field label="Remarks" className="md:col-span-3"><input className="input" value={h.remarks} onChange={(e) => setH({ ...h, remarks: e.target.value })} /></Field>
                <Field label="Contract manufacturing: owner of the inputs" error={errs.contract_party_id} className="md:col-span-2">
                    <SearchSelect value={h.contract_party_id} onChange={(v) => setH({ ...h, contract_party_id: v, contract_no: v ? h.contract_no : '', location_id: storeFor(v) })} options={owners} />
                </Field>
                {h.contract_party_id && <Field label="Contract No" error={errs.contract_no}><input className="input" value={h.contract_no} onChange={(e) => setH({ ...h, contract_no: e.target.value })} /></Field>}
                {h.contract_party_id && <div className="self-end text-xs text-slate-500">The inputs below are the owner's goods received under Mushak-6.4; the statement shows what is left to return.</div>}
            </div>
            {errs.lines && <div className="mb-2 text-sm text-rose-600">{errs.lines}</div>}
            <div className="card overflow-x-auto">
                <table className="tbl">
                    <thead><tr><th>#</th><th className="min-w-64">Raw material / input consumed</th><th className="num">In stock</th><th className="num">Quantity</th><th className="num">Rate (avg cost)</th><th className="num">Amount</th><th></th></tr></thead>
                    <tbody>
                        {lines.map((l, i) => {
                            const short = l.item_id && stock[l.item_id] !== undefined && Number(stock[l.item_id]) < Number(l.qty || 0);
                            return (
                                <tr key={i}>
                                    <td>{i + 1}</td>
                                    <td><SearchSelect options={inOpts} value={l.item_id} onChange={(v) => setLine(i, { item_id: v, rate: l.rate || itemOf(v)?.purchase_price || '' })} placeholder="Select item…" />
                                        {errs[`lines.${i}.item_id`] && <div className="text-xs text-rose-600">{errs[`lines.${i}.item_id`]}</div>}</td>
                                    <td className={`num ${short ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{l.item_id && stock[l.item_id] !== undefined ? qty(stock[l.item_id]) : ''}</td>
                                    <td><input type="number" min="0" className="input w-28 text-right" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /> <span className="text-xs text-slate-500">{itemOf(l.item_id)?.unit?.name}</span></td>
                                    <td><input type="number" min="0" className="input w-28 text-right" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} /></td>
                                    <td className="num">{money(round2(Number(l.qty || 0) * Number(l.rate || 0)))}</td>
                                    <td>{lines.length > 1 && <button className="text-rose-600" onClick={() => setLines(lines.filter((_, k) => k !== i))}>✕</button>}</td>
                                </tr>
                            );
                        })}
                        <tr><td colSpan="5"><button className="btn-light" onClick={() => setLines([...lines, blank()])}>+ Add input</button></td><td className="num font-semibold">{money(mat)}</td><td></td></tr>
                    </tbody>
                </table>
            </div>
            <div className="card mt-3 flex flex-wrap justify-end gap-8 p-3 text-sm">
                <div>Material cost <b>{money(mat)}</b></div>
                <div>Value addition <b>{money(h.value_addition)}</b></div>
                <div>Total cost <b>{money(total)}</b></div>
                <div>Cost per unit <b>{h.qty ? money(total / Number(h.qty)) : '-'}</b></div>
            </div>
        </>
    );
}

/* ---------------- View ---------------- */
export function ProductionView() {
    const { id } = useParams();
    const { can, me } = useAuth();
    const toast = useToast();
    const [x, setX] = useState(null);
    useEffect(() => { api.get(`/productions/${id}`).then((r) => setX(r.data)); }, [id]);
    if (!x) return <Spinner />;
    const co = me.company || {};
    const act = async (what) => {
        if (what === 'cancel' && !confirm(x.status === 'approved' ? 'Cancel? Inputs go back to stock and the goods made are removed.' : 'Cancel this production?')) return;
        try { const { data } = await api.post(`/productions/${id}/${what}`); setX(data); toast('Done'); } catch (e) { toast(errorOf(e).message, 'error'); }
    };

    return (
        <>
            <PageHeader title={`Production ${x.number}`} subtitle={<StatusBadge status={x.status} />}>
                <Link className="btn-light" to="/productions">List</Link>
                {x.status === 'draft' && can('operator') && <Link className="btn-light" to={`/productions/${id}/edit`}>Edit</Link>}
                {x.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('approve')}>Approve</button>}
                {x.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <div className="mb-3 text-center">
                    <div className="text-lg font-bold">{co.name}</div>
                    <div className="text-xs">{x.branch?.address || co.address} · BIN {x.branch?.bin || co.bin}</div>
                    <div className="mt-1 font-semibold">PRODUCTION VOUCHER</div>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-x-10">
                    <div>
                        <div>Finished good: <b>{x.item.name}</b>{x.item.hs_code ? ` (HS ${x.item.hs_code})` : ''}</div>
                        <div>Quantity made: <b>{qty(x.qty)} {x.item.unit?.name}</b>{x.batch ? ` · Batch ${x.batch}` : ''}</div>
                        <div>Location: {x.location?.name}</div>
                    </div>
                    <div className="text-right">
                        <div>No: <b>{x.number}</b></div>
                        <div>Date: {dmy(x.date)}</div>
                        {x.declaration && <div>Mushak-4.3: {x.declaration.number}</div>}
                    </div>
                </div>
                <table className="grid-tbl">
                    <thead><tr><th className="w-8">SL</th><th>Input consumed</th><th>Quantity</th><th>Rate (Tk)</th><th>Amount (Tk)</th></tr></thead>
                    <tbody>
                        {x.lines.map((l) => (
                            <tr key={l.id}><td className="text-center">{l.sl}</td><td>{l.item.name}</td><td className="text-right">{qty(l.qty)} {l.item.unit?.name}</td><td className="text-right">{money(l.rate)}</td><td className="text-right">{money(l.amount)}</td></tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="4" className="text-right">Material cost</td><td className="text-right">{money(x.material_cost)}</td></tr>
                        <tr><td colSpan="4" className="text-right">Value addition</td><td className="text-right">{money(x.value_addition)}</td></tr>
                        <tr className="font-semibold"><td colSpan="4" className="text-right">Total cost ({money(x.total_cost / x.qty)} per {x.item.unit?.name || 'unit'})</td><td className="text-right">{money(x.total_cost)}</td></tr>
                    </tbody>
                </table>
                {x.contract_party && <div className="mt-2">Contract manufacturing for: <b>{x.contract_party.name}</b>{x.contract_party.bin ? ` (BIN ${x.contract_party.bin})` : ''}{x.contract_no ? `, contract ${x.contract_no}` : ''}</div>}
                {x.remarks && <div className="mt-2">Remarks: {x.remarks}</div>}
                <div className="mt-14 grid grid-cols-3 gap-10 text-center text-xs">
                    <div className="border-t border-black pt-1">Prepared by</div><div className="border-t border-black pt-1">Production in-charge</div><div className="border-t border-black pt-1">Approved by</div>
                </div>
            </div></div>
        </>
    );
}
