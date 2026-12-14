import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, round2, today } from '../lib/format';
import { GovHead, InfoRows, OfficerSign } from '../components/PrintParts';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

// issued by us (Mushak-6.4 printed) or received from the other side of the contract (their challan recorded)
const DIR = {
    send: 'Inputs sent to contract manufacturer', receive_back: 'Produced goods received back from contract manufacturer',
    receive: 'Inputs received from owner of the goods', return: 'Produced goods returned to owner',
    return_inputs: 'Unused inputs returned to owner',
};
const INPUTS = ['send', 'receive', 'return_inputs'];
// new challans start on the store kept for owners' goods ("Customer Goods Store"), else the first store
const defaultStore = (locations) => (locations.find((l) => /customer goods/i.test(l.name)) || locations.reduce((a, l) => (!a || l.id < a.id ? l : a), null))?.id || '';
const RECEIVED = ['receive', 'receive_back'];
const AS_OWNER = ['send', 'receive_back'];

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
            <PageHeader title="Contract Manufacturing Challan (Mushak-6.4)" subtitle="Challans issued to (and received from) the other side of a manufacturing contract. Stock moves on approval when a store is chosen; no ledger effect. Deliver finished goods with a sales invoice (Mushak-6.3) and return unused raw materials with 'Unused inputs returned to owner'.">
                <Link className="btn-light" to="/contract-challans/statement">Statement</Link>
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
                        <thead><tr><th>Challan No</th><th>Date</th><th>Type</th><th>Party</th><th>Their Challan</th><th>Contract No</th><th className="num">Quantity</th><th className="num">Value</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((c) => (
                                <tr key={c.id} className={c.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`/contract-challans/${c.id}`}>{c.number}</Link></td><td>{dmy(c.date)}</td><td>{DIR[c.direction]}</td>
                                    <td><Link to={`/parties/${c.party_id}`}>{c.party_name}</Link></td><td>{c.party_challan_no}{c.party_challan_date ? ` (${dmy(c.party_challan_date)})` : ''}</td><td>{c.contract_no}</td><td className="num">{qty(c.total_qty)}</td><td className="num">{money(c.total_value)}</td>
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
            if (!id) setH({ direction: 'send', date: today(), issue_time: '', branch_id: me.user.branch_id || L.branches[0]?.id, location_id: defaultStore(L.locations), party_id: '', party_address: '', contract_no: '', contract_date: '', vehicle_no: '', note: '', party_challan_no: '', party_challan_date: '' });
        });
        if (id) {
            api.get(`/contract-challans/${id}`).then(({ data: c }) => {
                setH({ direction: c.direction, date: c.date, issue_time: c.issue_time || '', branch_id: c.branch_id, location_id: c.location_id || '', party_id: c.party_id, party_address: c.party_address || '',
                    contract_no: c.contract_no || '', contract_date: c.contract_date || '', vehicle_no: c.vehicle_no || '', note: c.note || '',
                    party_challan_no: c.party_challan_no || '', party_challan_date: c.party_challan_date || '' });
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

    // unused inputs of this owner / contract still with us (received - consumed in production - already returned)
    const fillUnused = async () => {
        if (!h.party_id) { toast('Select the owner first', 'error'); return; }
        const { data } = await api.get('/contract-challans/balance', { params: { party_id: h.party_id, contract_no: h.contract_no, except: id } });
        const left = data.rows.filter((r) => r.balance > 0);
        if (!left.length) { toast('Nothing unused is left for this owner and contract', 'error'); return; }
        setLines(left.map((r) => ({ item_id: r.item_id, description: '', qty: r.balance, rate: r.rate || '', remarks: `Received ${r.received}, used ${r.consumed}, returned before ${r.returned}` })));
    };

    const save = async () => {
        setBusy(true); setErrs({});
        try {
            const body = { ...h, location_id: h.location_id || null, lines: lines.filter((l) => l.item_id) };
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
                <Field label={AS_OWNER.includes(h.direction) ? 'Contract Manufacturer' : 'Owner of the Goods'} required error={errs.party_id} className="md:col-span-2">
                    <SearchSelect options={parties} value={h.party_id} onChange={(v, o) => setH({ ...h, party_id: v, party_address: [o.p.address, o.p.city].filter(Boolean).join(', ') })} />
                </Field>
                <Field label="Branch" required error={errs.branch_id}>
                    <select className="input" value={h.branch_id} onChange={(e) => setH({ ...h, branch_id: e.target.value })}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Store (stock moves on approval)" error={errs.location_id}>
                    <select className="input" value={h.location_id} onChange={(e) => setH({ ...h, location_id: e.target.value })}>
                        <option value="">No stock effect (register only)</option>{lk.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                </Field>
                <Field label="Type and No. of Vehicle"><input className="input" value={h.vehicle_no} onChange={(e) => setH({ ...h, vehicle_no: e.target.value })} /></Field>
                <Field label="Address" className="md:col-span-2"><input className="input" value={h.party_address} onChange={(e) => setH({ ...h, party_address: e.target.value })} /></Field>
                <Field label="Contract No"><input className="input" value={h.contract_no} onChange={(e) => setH({ ...h, contract_no: e.target.value })} /></Field>
                <Field label="Contract Date"><input type="date" className="input" value={h.contract_date} onChange={(e) => setH({ ...h, contract_date: e.target.value })} /></Field>
                {RECEIVED.includes(h.direction) && <>
                    <Field label="Their Mushak-6.4 Challan No" required error={errs.party_challan_no}><input className="input" value={h.party_challan_no} onChange={(e) => setH({ ...h, party_challan_no: e.target.value })} /></Field>
                    <Field label="Their Challan Date"><input type="date" className="input" value={h.party_challan_date} onChange={(e) => setH({ ...h, party_challan_date: e.target.value })} /></Field>
                </>}
                <Field label="Note" className={RECEIVED.includes(h.direction) ? 'md:col-span-2' : 'md:col-span-4'}><input className="input" value={h.note} onChange={(e) => setH({ ...h, note: e.target.value })} /></Field>
            </div>
            {h.direction === 'return_inputs' && (
                <div className="mb-2 flex items-center gap-3 text-sm">
                    <button className="btn-light" onClick={fillUnused}>Fill unused inputs</button>
                    <span className="text-slate-500">Raw materials received from the owner, less what production used and what was returned before.</span>
                </div>
            )}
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
    const input = INPUTS.includes(c.direction);
    if (RECEIVED.includes(c.direction)) return <ReceivedView c={c} co={co} act={act} can={can} id={id} />;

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
                <GovHead form="6.4" title="Invoice of Contractual Production" rule="See clause (d) of sub-rule (1) of rule 40" />
                <InfoRows className="mb-3" rows={[['Name of the Registered Person', <b key="n">{co.name}</b>], ['BIN of the Registered Person', c.branch?.bin || co.bin],
                    ['Address in the Issued Invoice', c.branch?.address || co.address]]} />
                <div className="mb-3 grid grid-cols-[1fr_auto] gap-x-8">
                    <InfoRows rows={[[send ? 'Name of the Recipient (Contract Manufacturer)' : 'Name of the Recipient (Owner of the Goods)', <b key="p">{c.party_name}</b>],
                        ['BIN of the Recipient', c.party_bin || '-'], ['Destination', c.party_address], ['Purpose', DIR[c.direction]],
                        c.location && ['From Store', c.location.name],
                        c.contract_no && ['Contract No / Date', `${c.contract_no}${c.contract_date ? `, ${dmy(c.contract_date)}` : ''}`]]} />
                    <div className="text-right text-[12px] leading-6">
                        <div>Invoice No : <b>{c.number}</b></div>
                        <div>Date of Issue : <b>{dmy(c.date)}</b></div>
                        <div>Time of Issue : <b>{c.issue_time}</b></div>
                        {c.vehicle_no && <div>Vehicle : {c.vehicle_no}</div>}
                    </div>
                </div>
                <table className="grid-tbl">
                    <thead>
                        <tr><th className="w-10">SL No</th><th>Type (Input / Output Goods)</th><th>Description of Goods</th><th>Quantity</th><th>Remarks</th></tr>
                        <tr className="text-[10px]">{[1, 2, 3, 4, 5].map((n) => <th key={n}>{n}</th>)}</tr>
                    </thead>
                    <tbody>
                        {c.lines.map((l) => (
                            <tr key={l.id}>
                                <td className="text-center">{l.sl}</td>
                                <td className="text-center">{input ? 'Input' : 'Output'}</td>
                                <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.item.hs_code ? ` (HS ${l.item.hs_code})` : ''}</td>
                                <td className="text-right">{qty(l.qty)} {l.item.unit?.name}</td>
                                <td>{[l.remarks, Number(l.value) ? `Value Tk ${money(l.value)}` : ''].filter(Boolean).join('; ')}</td>
                            </tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="3" className="text-right">Total :</td><td className="text-right">{qty(c.total_qty)}</td><td>{Number(c.total_value) ? `Tk ${money(c.total_value)}` : ''}</td></tr>
                    </tbody>
                </table>
                {c.note && <div className="mt-2 text-xs">Note: {c.note}</div>}
                <OfficerSign company={co} />
            </div></div>
        </>
    );
}

/** A challan received from the other side: the record of goods taken in against their Mushak-6.4. */
function ReceivedView({ c, co, act, can, id }) {
    return (
        <>
            <PageHeader title={`Contract Goods Received ${c.number}`} subtitle={<StatusBadge status={c.status} />}>
                <Link className="btn-light" to="/contract-challans">List</Link>
                {c.status === 'draft' && can('operator') && <Link className="btn-light" to={`/contract-challans/${id}/edit`}>Edit</Link>}
                {c.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('approve')}>Approve</button>}
                {c.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <div className="mb-4 text-center">
                    <div className="text-lg font-bold">{co.name}</div>
                    <div>{c.branch?.address || co.address}</div>
                    <div>BIN: {c.branch?.bin || co.bin}</div>
                    <div className="mt-2 text-base font-bold underline">CONTRACT MANUFACTURING - GOODS RECEIVED</div>
                    <div className="text-xs">{DIR[c.direction]}</div>
                </div>
                <div className="mb-3 grid grid-cols-2 gap-x-10">
                    <InfoRows rows={[[c.direction === 'receive' ? 'Owner of the Goods' : 'Contract Manufacturer', <b key="p">{c.party_name}</b>],
                        ['BIN', c.party_bin || '-'], ['Address', c.party_address],
                        c.contract_no && ['Contract No / Date', `${c.contract_no}${c.contract_date ? `, ${dmy(c.contract_date)}` : ''}`]]} />
                    <div className="text-right text-[12px] leading-6">
                        <div>Record No : <b>{c.number}</b></div>
                        <div>Date Received : <b>{dmy(c.date)}</b></div>
                        <div>Their Mushak-6.4 No : <b>{c.party_challan_no}</b></div>
                        {c.party_challan_date && <div>Their Challan Date : {dmy(c.party_challan_date)}</div>}
                        {c.vehicle_no && <div>Vehicle : {c.vehicle_no}</div>}
                    </div>
                </div>
                <table className="grid-tbl">
                    <thead><tr><th className="w-10">SL</th><th>Type</th><th>Description of Goods</th><th>Quantity</th><th>Value</th><th>Remarks</th></tr></thead>
                    <tbody>
                        {c.lines.map((l) => (
                            <tr key={l.id}><td className="text-center">{l.sl}</td><td className="text-center">{c.direction === 'receive' ? 'Input' : 'Output'}</td>
                                <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.item.hs_code ? ` (HS ${l.item.hs_code})` : ''}</td>
                                <td className="text-right">{qty(l.qty)} {l.item.unit?.name}</td><td className="text-right">{Number(l.value) ? money(l.value) : ''}</td><td>{l.remarks}</td></tr>
                        ))}
                        <tr className="font-semibold"><td colSpan="3" className="text-right">Total :</td><td className="text-right">{qty(c.total_qty)}</td><td className="text-right">{Number(c.total_value) ? money(c.total_value) : ''}</td><td></td></tr>
                    </tbody>
                </table>
                {c.note && <div className="mt-2 text-xs">Note: {c.note}</div>}
                <div className="mt-12 flex justify-between text-xs">
                    <div className="w-48 border-t border-black pt-1 text-center">Received by (Store)</div>
                    <div className="w-48 border-t border-black pt-1 text-center">Checked by</div>
                    <div className="w-48 border-t border-black pt-1 text-center">Authorized Signature</div>
                </div>
            </div></div>
        </>
    );
}

/* ---------------- Statement of contracts ---------------- */
export function ContractStatement() {
    const [f, setF] = useState({ from: '', to: '', party_id: '' });
    const [lk, setLk] = useState(null);
    const [d, setD] = useState(null);
    useEffect(() => { api.get('/lookups').then((r) => setLk(r.data)); }, []);
    useEffect(() => { setD(null); api.get('/contract-challans/statement', { params: f }).then((r) => setD(r.data)); }, [f]);
    const parties = useMemo(() => [{ value: '', label: 'All parties' }, ...[...(lk?.suppliers || []), ...(lk?.customers || [])].map((p) => ({ value: p.id, label: p.name, sub: p.kind }))], [lk]);
    const lineList = (list) => list.length === 0 ? <span className="text-slate-400">-</span> : list.map((x) => (
        <div key={x.item_id}>{x.code} - {x.name}: <b>{qty(x.qty)}</b> {x.unit}{x.value ? ` (Tk ${money(x.value)})` : ''}</div>
    ));

    return (
        <>
            <PageHeader title="Contract Manufacturing Statement" subtitle="Approved challans and productions by owner and contract. As contract manufacturer: raw materials received, used in production, returned unused, and what is still left to return. Finished goods delivered on Mushak-6.3 are in the customer's profile.">
                <Link className="btn-light" to="/contract-challans">Challans</Link>
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            <div className="card no-print mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Party" className="w-72"><SearchSelect options={parties} value={f.party_id} onChange={(v) => setF({ ...f, party_id: v })} /></Field>
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
            </div>
            <div className="card overflow-x-auto">
                {!d ? <Spinner /> : d.rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>Party / Contract</th><th>We are</th><th>Raw materials (inputs)</th><th>Produced Goods</th><th>Produced goods returned (6.4)</th></tr></thead>
                        <tbody>
                            {d.rows.map((r) => (
                                <tr key={`${r.party_id}-${r.contract_no}-${r.role}`} className="align-top">
                                    <td><Link to={`/parties/${r.party_id}`}>{r.party_name}</Link><div className="text-xs text-slate-500">Contract {r.contract_no || '-'}</div>
                                        <div className="whitespace-nowrap text-xs text-slate-500">{dmy(r.first_date)} - {dmy(r.last_date)}</div></td>
                                    <td>{r.role === 'owner' ? 'Owner (sent out for manufacture)' : 'Contract manufacturer'}</td>
                                    <td className="text-xs">
                                        {r.role === 'manufacturer' ? (r.materials.length === 0 ? '-' : (
                                            <table className="w-full">
                                                <thead><tr className="text-slate-500"><th className="text-left">Item</th><th className="text-right">Received</th><th className="text-right">Used</th><th className="text-right">Returned</th><th className="text-right">Left with us</th></tr></thead>
                                                <tbody>{r.materials.map((m) => (
                                                    <tr key={m.item_id}><td>{m.code} - {m.name}</td><td className="text-right">{qty(m.received)}</td><td className="text-right">{qty(m.consumed)}</td>
                                                        <td className="text-right">{qty(m.returned)}</td><td className={`text-right font-semibold ${m.balance > 0 ? 'text-amber-700' : ''}`}>{qty(m.balance)} {m.unit}</td></tr>
                                                ))}</tbody>
                                            </table>
                                        )) : <>{lineList(r.inputs)}<div className="text-slate-500">sent</div></>}
                                    </td>
                                    <td className="text-xs">{r.role === 'manufacturer' ? lineList(r.produced) : <>{lineList(r.outputs)}<div className="text-slate-500">received back</div></>}</td>
                                    <td className="text-xs">{r.role === 'manufacturer' ? lineList(r.outputs) : '-'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </>
    );
}
