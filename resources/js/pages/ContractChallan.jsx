import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

const DIR = { send: 'Inputs sent to contract manufacturer', return: 'Produced goods returned to owner' };

/* ---------------- List ---------------- */
export function ContractList() {
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', direction: '', status: '' });
    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/contract-challans', { params: f }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [f, me.year_id]);

    return (
        <>
            <PageHeader title="Contract Manufacturing Challan (Mushak-6.4)" subtitle="Inputs sent to a contract manufacturer, or produced goods returned to their owner. A register document: no stock or ledger effect.">
                {rows?.length > 0 && <ExportBtn name="mushak-6.4" />}
                {can('operator') && <Link className="btn-primary" to="/contract-challans/new">+ New Challan</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="No / party / contract" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="Type">
                    <select className="input" value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}>
                        <option value="">All</option>{Object.entries(DIR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                </Field>
                <Field label="Status">
                    <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                        <option value="">All</option><option value="draft">Draft</option><option value="approved">Approved</option><option value="cancelled">Cancelled</option>
                    </select>
                </Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>Challan No</th><th>Date</th><th>Type</th><th>Party</th><th>Contract No</th><th className="num">Quantity</th><th className="num">Value</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((c) => (
                                <tr key={c.id} className={c.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`/contract-challans/${c.id}`}>{c.number}</Link></td><td>{dmy(c.date)}</td><td>{DIR[c.direction]}</td>
                                    <td>{c.party_name}</td><td>{c.contract_no}</td><td className="num">{qty(c.total_qty)}</td><td className="num">{money(c.total_value)}</td>
                                    <td><StatusBadge status={c.status} /></td>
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

export function ContractForm() {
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
            if (!id) setH({ direction: 'send', date: today(), issue_time: '', branch_id: me.user.branch_id || L.branches[0]?.id, party_id: '', party_address: '', contract_no: '', contract_date: '', vehicle_no: '', note: '' });
        });
        if (id) {
            api.get(`/contract-challans/${id}`).then(({ data: c }) => {
                setH({ direction: c.direction, date: c.date, issue_time: c.issue_time || '', branch_id: c.branch_id, party_id: c.party_id, party_address: c.party_address || '',
                    contract_no: c.contract_no || '', contract_date: c.contract_date || '', vehicle_no: c.vehicle_no || '', note: c.note || '' });
                setLines(c.lines.map((l) => ({ item_id: l.item_id, description: l.description || '', qty: l.qty, rate: l.rate, remarks: l.remarks || '' })));
            });
        }
    }, [id]);

    const items = lk?.items || [];
    const opts = useMemo(() => items.filter((i) => i.item_type !== 'service').map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code })), [items]);
    const parties = useMemo(() => [...(lk?.suppliers || []), ...(lk?.customers || [])].map((p) => ({ value: p.id, label: p.name, sub: [p.kind, p.bin && `BIN ${p.bin}`].filter(Boolean).join(' · '), p })), [lk]);
    if (!lk || !h) return <Spinner />;

    const itemOf = (iid) => items.find((i) => i.id === Number(iid));
    const setLine = (i, p) => setLines(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));
    const tot = lines.reduce((a, l) => ({ q: a.q + Number(l.qty || 0), v: a.v + round2(Number(l.qty || 0) * Number(l.rate || 0)) }), { q: 0, v: 0 });

    const save = async () => {
        setBusy(true); setErrs({});
        try {
            const body = { ...h, lines: lines.filter((l) => l.item_id) };
            const { data } = id ? await api.put(`/contract-challans/${id}`, body) : await api.post('/contract-challans', body);
            toast(`Challan ${data.number} saved`); nav(`/contract-challans/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} Contract Manufacturing Challan (Mushak-6.4)`}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
            </PageHeader>
            <div className="card mb-3 grid gap-3 p-4 md:grid-cols-4">
                <Field label="Type" required error={errs.direction} className="md:col-span-2">
                    <select className="input" value={h.direction} onChange={(e) => setH({ ...h, direction: e.target.value })}>{Object.entries(DIR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </Field>
                <Field label="Date" required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                <Field label="Issue Time"><input type="time" className="input" value={h.issue_time} onChange={(e) => setH({ ...h, issue_time: e.target.value })} /></Field>
                <Field label={h.direction === 'send' ? 'Contract Manufacturer' : 'Owner of the Goods'} required error={errs.party_id} className="md:col-span-2">
                    <SearchSelect options={parties} value={h.party_id} onChange={(v, o) => setH({ ...h, party_id: v, party_address: [o.p.address, o.p.city].filter(Boolean).join(', ') })} />
                </Field>
                <Field label="Branch" required error={errs.branch_id}>
                    <select className="input" value={h.branch_id} onChange={(e) => setH({ ...h, branch_id: e.target.value })}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Type and No. of Vehicle"><input className="input" value={h.vehicle_no} onChange={(e) => setH({ ...h, vehicle_no: e.target.value })} /></Field>
                <Field label="Address" className="md:col-span-2"><input className="input" value={h.party_address} onChange={(e) => setH({ ...h, party_address: e.target.value })} /></Field>
                <Field label="Contract No"><input className="input" value={h.contract_no} onChange={(e) => setH({ ...h, contract_no: e.target.value })} /></Field>
                <Field label="Contract Date"><input type="date" className="input" value={h.contract_date} onChange={(e) => setH({ ...h, contract_date: e.target.value })} /></Field>
                <Field label="Note" className="md:col-span-4"><input className="input" value={h.note} onChange={(e) => setH({ ...h, note: e.target.value })} /></Field>
            </div>
            <div className="card overflow-x-auto">
                <table className="tbl">
                    <thead><tr><th>#</th><th className="min-w-64">Item</th><th>Description</th><th className="num">Quantity</th><th className="num">Rate</th><th className="num">Value</th><th>Remarks</th><th></th></tr></thead>
                    <tbody>
                        {lines.map((l, i) => (
                            <tr key={i}>
                                <td>{i + 1}</td>
                                <td><SearchSelect options={opts} value={l.item_id} onChange={(v) => setLine(i, { item_id: v, rate: l.rate || itemOf(v)?.purchase_price || itemOf(v)?.sale_price || '' })} placeholder="Select item…" /></td>
                                <td><input className="input" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} /></td>
                                <td><input type="number" min="0" className="input w-24 text-right" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /> <span className="text-xs text-slate-500">{itemOf(l.item_id)?.unit?.name}</span></td>
                                <td><input type="number" min="0" className="input w-28 text-right" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} /></td>
                                <td className="num">{money(round2(Number(l.qty || 0) * Number(l.rate || 0)))}</td>
                                <td><input className="input w-36" value={l.remarks} onChange={(e) => setLine(i, { remarks: e.target.value })} /></td>
                                <td>{lines.length > 1 && <button className="text-rose-600" onClick={() => setLines(lines.filter((_, k) => k !== i))}>✕</button>}</td>
                            </tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="3"><button className="btn-light" onClick={() => setLines([...lines, blank()])}>+ Add line</button></td>
                            <td className="num">{qty(tot.q)}</td><td></td><td className="num">{money(tot.v)}</td><td colSpan="2"></td></tr>
                    </tbody>
                </table>
            </div>
        </>
    );
}

/* ---------------- View + Mushak-6.4 print ---------------- */
export function ContractView() {
    const { id } = useParams();
    const { can, me } = useAuth();
    const toast = useToast();
    const [c, setC] = useState(null);
    useEffect(() => { api.get(`/contract-challans/${id}`).then((r) => setC(r.data)); }, [id]);
    if (!c) return <Spinner />;
    const co = me.company || {};
    const act = async (what) => {
        if (what === 'cancel' && !confirm('Cancel this challan?')) return;
        try { const { data } = await api.post(`/contract-challans/${id}/${what}`); setC(data); toast('Done'); } catch (x) { toast(errorOf(x).message, 'error'); }
    };
    const send = c.direction === 'send';

    return (
        <>
            <PageHeader title={`Mushak-6.4 ${c.number}`} subtitle={<StatusBadge status={c.status} />}>
                <Link className="btn-light" to="/contract-challans">List</Link>
                {c.status === 'draft' && can('operator') && <Link className="btn-light" to={`/contract-challans/${id}/edit`}>Edit</Link>}
                {c.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('approve')}>Approve</button>}
                {c.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <div className="relative mb-3 text-center">
                    <div className="absolute top-0 right-0 rounded border border-black px-2 py-0.5 font-semibold">MUSHAK-6.4</div>
                    <div>Government of the People's Republic of Bangladesh</div>
                    <div>National Board of Revenue</div>
                    <div className="mt-1 text-lg font-bold">CONTRACTUAL PRODUCTION CHALLAN</div>
                    <div className="text-xs">[See clause (d) of sub-rule (1) of rule 40]</div>
                </div>
                <div className="mb-3 text-center">
                    <div>Name of Registered Person: <b>{co.name}</b></div>
                    <div>BIN: <b>{c.branch?.bin || co.bin}</b></div>
                    <div>Address of Challan Issue: {c.branch?.address || co.address}</div>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-x-10">
                    <div>
                        <div>{send ? 'Name of Contract Manufacturer' : 'Name of Owner of the Goods'}: <b>{c.party_name}</b></div>
                        <div>BIN: {c.party_bin}</div>
                        <div>Address: {c.party_address}</div>
                        <div>Purpose: {DIR[c.direction]}</div>
                        {c.contract_no && <div>Contract No / Date: {c.contract_no}{c.contract_date ? `, ${dmy(c.contract_date)}` : ''}</div>}
                    </div>
                    <div className="text-right">
                        <div>Challan No: <b>{c.number}</b></div>
                        <div>Date of Issue: {dmy(c.date)}</div>
                        <div>Time of Issue: {c.issue_time}</div>
                        <div>Type and No. of Vehicle: {c.vehicle_no}</div>
                    </div>
                </div>
                <table className="grid-tbl">
                    <thead>
                        <tr><th className="w-8">SL</th><th>Description of Goods {send ? '(inputs)' : '(produced goods)'}</th><th>Quantity</th><th>Value (Tk)</th><th>Remarks</th></tr>
                        <tr className="text-[10px]">{[1, 2, 3, 4, 5].map((n) => <th key={n}>({n})</th>)}</tr>
                    </thead>
                    <tbody>
                        {c.lines.map((l) => (
                            <tr key={l.id}>
                                <td className="text-center">{l.sl}</td>
                                <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.item.hs_code ? ` (HS ${l.item.hs_code})` : ''}</td>
                                <td className="text-right">{qty(l.qty)} {l.item.unit?.name}</td><td className="text-right">{money(l.value)}</td><td>{l.remarks}</td>
                            </tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="2" className="text-right">Total</td><td className="text-right">{qty(c.total_qty)}</td><td className="text-right">{money(c.total_value)}</td><td></td></tr>
                    </tbody>
                </table>
                {c.note && <div className="mt-2 text-xs">Note: {c.note}</div>}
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
