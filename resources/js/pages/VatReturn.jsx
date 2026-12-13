import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { VTYPE_SLUG } from './voucherTypes';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, Field, Modal, PageHeader, Spinner } from '../components/ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const RETURN_TYPES = {
    A: 'Original Return (Section 64)',
    B: 'Amended Return (Section 66)',
    C: 'Full or Additional or Alternative Return (Section 67)',
};
const COL_TITLE = { value: 'Value', sd: 'SD', vat: 'VAT', amount: 'Amount' };
const period = (r) => `${MONTHS[r.period_month - 1]} ${r.period_year}`;

function ReturnStatus({ r }) {
    const c = r.status === 'submitted' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800';
    return <span className={`badge ${c}`}>{r.status}{r.revision > 0 ? ` · rev ${r.revision}` : ''}</span>;
}

let defsCache = null;
function useDefs() {
    const [d, setD] = useState(defsCache);
    useEffect(() => { if (!defsCache) api.get('/vat-returns/defs').then((r) => { defsCache = r.data; setD(r.data); }); }, []);
    return d;
}

/* ---------------- List ---------------- */
export function VatReturnList() {
    const { can } = useAuth();
    const nav = useNavigate();
    const toast = useToast();
    const [rows, setRows] = useState(null);
    const last = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
    const [p, setP] = useState({ period_year: last.getFullYear(), period_month: last.getMonth() + 1 });
    const [busy, setBusy] = useState(false);

    useEffect(() => { api.get('/vat-returns').then((r) => setRows(r.data)); }, []);

    const prepare = async () => {
        setBusy(true);
        try {
            const r = await api.post('/vat-returns/prepare', p);
            nav(`/vat-return/${r.data.return.id}`);
        } catch (e) { toast(errorOf(e).message, 'error'); } finally { setBusy(false); }
    };
    const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i);

    return (
        <>
            <PageHeader title="VAT Return (Mushak-9.1)" subtitle="Monthly return built from approved vouchers" />
            {can('operator') && (
                <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                    <Field label="Tax period month">
                        <select className="input" value={p.period_month} onChange={(e) => setP({ ...p, period_month: +e.target.value })}>
                            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                        </select>
                    </Field>
                    <Field label="Year">
                        <select className="input" value={p.period_year} onChange={(e) => setP({ ...p, period_year: +e.target.value })}>
                            {years.map((y) => <option key={y}>{y}</option>)}
                        </select>
                    </Field>
                    <button className="btn-primary" disabled={busy} onClick={prepare}>Prepare / Open Return</button>
                    <p className="text-xs text-slate-500">If the month already has a submitted return, this opens an amended return.</p>
                </div>
            )}
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty text="No returns yet" /> : (
                    <table className="tbl">
                        <thead><tr><th>Tax Period</th><th>Type</th><th>Status</th><th className="num">VAT Payable (50)</th><th className="num">SD Payable (51)</th><th>Submitted</th><th></th></tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id}>
                                    <td className="font-medium">{period(r)}</td>
                                    <td>{r.return_type} · {RETURN_TYPES[r.return_type].split(' (')[0]}</td>
                                    <td><ReturnStatus r={r} /></td>
                                    <td className="num">{r.status === 'submitted' ? money(r.vat_payable) : '—'}</td>
                                    <td className="num">{r.status === 'submitted' ? money(r.sd_payable) : '—'}</td>
                                    <td>{r.submitted_at ? `${dmy(r.submitted_at.slice(0, 10))} · ${r.submitter?.name || ''}` : ''}</td>
                                    <td className="text-right"><Link className="text-brand-700 hover:underline" to={`/vat-return/${r.id}`}>Open</Link></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </>
    );
}

/* ---------------- Editor ---------------- */
const pick = (r) => ({
    return_type: r.return_type, trader_option: !!r.trader_option, any_activity: !!r.any_activity,
    submission_date: r.submission_date || '', refund_requested: !!r.refund_requested,
    manual: r.manual || {}, challans: r.challans || [], declaration: r.declaration || {},
});

export function VatReturnEdit() {
    const { id } = useParams();
    const nav = useNavigate();
    const toast = useToast();
    const { can } = useAuth();
    const defs = useDefs();
    const [data, setData] = useState(null);
    const [form, setForm] = useState(null);
    const [calc, setCalc] = useState(null);
    const [dirty, setDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const [sub, setSub] = useState(null);
    const first = useRef(true);

    const load = (d) => { setData(d); setForm(pick(d.return)); setCalc({ notes: d.notes, warnings: d.warnings, treasury: d.treasury }); setDirty(false); first.current = true; };
    useEffect(() => { api.get(`/vat-returns/${id}`).then((r) => load(r.data)); }, [id]);

    const r = data?.return;
    const locked = !r || r.status !== 'draft' || !can('operator');

    // live recalculation while editing
    useEffect(() => {
        if (!form || !r || r.status !== 'draft') return;
        if (first.current) { first.current = false; return; }
        const h = setTimeout(() => {
            api.post('/vat-returns/calculate', { ...cleanForm(form), period_year: r.period_year, period_month: r.period_month })
                .then((x) => setCalc(x.data)).catch(() => {});
        }, 350);
        return () => clearTimeout(h);
    }, [form]);

    const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); };
    const setManual = (no, v) => set({ manual: { ...form.manual, [no]: v } });

    const save = async () => {
        setBusy(true);
        try { const x = await api.put(`/vat-returns/${id}`, cleanForm(form)); load(x.data); toast('Return saved'); return true; }
        catch (e) { toast(errorOf(e).message, 'error'); return false; } finally { setBusy(false); }
    };
    const submit = async () => {
        if (!confirm('Submit this return? The month will be locked and the figures frozen.')) return;
        if (dirty && !(await save())) return;
        setBusy(true);
        try { const x = await api.post(`/vat-returns/${id}/submit`); load(x.data); toast('Return submitted'); }
        catch (e) { toast(errorOf(e).message, 'error'); } finally { setBusy(false); }
    };
    const remove = async () => {
        if (!confirm('Delete this draft return?')) return;
        try { await api.delete(`/vat-returns/${id}`); nav('/vat-return'); } catch (e) { toast(errorOf(e).message, 'error'); }
    };

    if (!data || !defs || !form) return <Spinner />;
    const notes = calc.notes;
    const c = data.company;

    return (
        <>
            <PageHeader title={`Mushak-9.1 · ${period(r)}`} subtitle={<span>{RETURN_TYPES[r.return_type]} <ReturnStatus r={r} /></span>}>
                <Link className="btn-light" to="/vat-return">Back</Link>
                {!locked && <button className="btn-light" disabled={busy || !dirty} onClick={save}>Save Draft</button>}
                {!locked && can('manager') && <button className="btn-primary" disabled={busy} onClick={submit}>Submit Return</button>}
                {!locked && can('manager') && <button className="btn-danger" disabled={busy} onClick={remove}>Delete</button>}
                <Link className="btn-light" to={`/vat-return/${id}/print`} onClick={(e) => { if (dirty) { e.preventDefault(); toast('Save the draft first', 'error'); } }}>Print</Link>
            </PageHeader>

            {calc.warnings?.length > 0 && (
                <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                    {calc.warnings.map((w) => <div key={w}>• {w}</div>)}
                </div>
            )}

            <div className="card mb-3 p-4">
                <h3 className="mb-2 font-semibold">Part 1 · Taxpayer's Information</h3>
                <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                    <div><span className="text-slate-500">BIN:</span> {c.bin || '—'}</div>
                    <div><span className="text-slate-500">Name:</span> {c.name}</div>
                    <div className="sm:col-span-2"><span className="text-slate-500">Address:</span> {c.address || '—'}</div>
                    <div><span className="text-slate-500">Type of Ownership:</span> {c.ownership || '—'}</div>
                    <div><span className="text-slate-500">Economic Activity:</span> {c.economic_activity || '—'}</div>
                </div>
            </div>

            <div className="card mb-3 p-4">
                <h3 className="mb-3 font-semibold">Part 2 · Return Submission Data</h3>
                <div className="grid gap-4 text-sm sm:grid-cols-2">
                    <Field label="(1) Tax Period"><input className="input" disabled value={period(r)} /></Field>
                    <Field label="(4) Date of Submission">
                        <input type="date" className="input" disabled={locked} value={form.submission_date} onChange={(e) => set({ submission_date: e.target.value })} />
                    </Field>
                    <Field label="(2) Type of Return" className="sm:col-span-2">
                        <div className="flex flex-wrap gap-4">
                            {Object.entries(RETURN_TYPES).map(([k, v]) => (
                                <label key={k} className="flex items-center gap-1.5">
                                    <input type="radio" disabled={locked || (k === 'B' && r.revision === 0) || (k === 'A' && r.revision > 0)} checked={form.return_type === k} onChange={() => set({ return_type: k })} /> ({k}) {v}
                                </label>
                            ))}
                        </div>
                    </Field>
                    <YesNo label="(2a) Trader paying VAT at 7.5% / 1.5% on value addition?" value={form.trader_option} disabled={locked} onChange={(v) => set({ trader_option: v })} />
                    <YesNo label="(3) Any activities in this tax period?" value={form.any_activity} disabled={locked} onChange={(v) => set({ any_activity: v })} />
                </div>
            </div>

            {[3, 4, 5, 6, 7, 8].map((part) => (
                <PartTable key={part} part={part} defs={defs} notes={notes} form={form} locked={locked}
                    onManual={setManual} onSub={(n) => setSub(n)} />
            ))}

            <Challans form={form} set={set} locked={locked} notes={notes} treasury={calc?.treasury || []} />

            <div className="card mb-3 p-4">
                <h3 className="mb-3 font-semibold">Part 10 · Closing Balance</h3>
                <label className="mb-3 flex items-center gap-2 text-sm">
                    <input type="checkbox" disabled={locked} checked={form.refund_requested} onChange={(e) => set({ refund_requested: e.target.checked })} />
                    Refund is claimed from the closing balance
                </label>
                <NoteRows nos={[65, 66, 67, 68]} defs={defs} notes={notes} form={form} locked={locked} onManual={setManual}
                    disabledNos={form.refund_requested ? [] : [67, 68]} />
            </div>

            <div className="card mb-6 p-4">
                <h3 className="mb-1 font-semibold">Part 11 · Declaration</h3>
                <p className="mb-3 text-sm text-slate-500">I hereby declare that all information provided in this return form is complete, true and accurate.</p>
                <div className="grid gap-3 sm:grid-cols-3">
                    {[['name', 'Name', 'text'], ['designation', 'Designation', 'text'], ['date', 'Date', 'date'], ['mobile', 'Mobile', 'text'], ['nid', 'NID / Passport No', 'text'], ['email', 'Email', 'email']].map(([k, l, t]) => (
                        <Field key={k} label={l}>
                            <input type={t} className="input" disabled={locked} value={form.declaration[k] || ''}
                                onChange={(e) => set({ declaration: { ...form.declaration, [k]: e.target.value } })} />
                        </Field>
                    ))}
                </div>
            </div>

            {sub && <SubForm id={id} note={sub} defs={defs} onClose={() => setSub(null)} />}
        </>
    );
}

const cleanForm = (f) => {
    const manual = {};
    Object.entries(f.manual || {}).forEach(([k, v]) => { if (v !== '' && v !== null && v !== undefined && !isNaN(v)) manual[k] = Number(v); });
    return {
        ...f, manual, submission_date: f.submission_date || null,
        challans: (f.challans || []).map((c) => ({ ...c, amount: Number(c.amount) || 0, date: c.date || null })),
        declaration: Object.fromEntries(Object.entries(f.declaration || {}).map(([k, v]) => [k, v === '' ? null : v])),
    };
};

function YesNo({ label, value, onChange, disabled }) {
    return (
        <Field label={label}>
            <div className="flex gap-4">
                <label className="flex items-center gap-1.5"><input type="radio" disabled={disabled} checked={value} onChange={() => onChange(true)} /> Yes</label>
                <label className="flex items-center gap-1.5"><input type="radio" disabled={disabled} checked={!value} onChange={() => onChange(false)} /> No</label>
            </div>
        </Field>
    );
}

function PartTable({ part, defs, notes, form, locked, onManual, onSub }) {
    const nos = defs.notes.filter((n) => n.part === part).map((n) => n.no);
    return (
        <div className="card mb-3 p-4">
            <h3 className="mb-3 font-semibold">Part {part} · {defs.parts[part]}</h3>
            <NoteRows nos={nos} defs={defs} notes={notes} form={form} locked={locked} onManual={onManual} onSub={onSub} />
        </div>
    );
}

function NoteRows({ nos, defs, notes, form, locked, onManual, onSub, disabledNos = [] }) {
    const rows = nos.map((no) => defs.notes.find((n) => n.no === no));
    const cols = rows[0].cols;
    const letters = 'ABC';
    return (
        <div className="overflow-x-auto">
            <table className="tbl">
                <thead>
                    <tr>
                        <th className="w-14">Note</th><th>Description</th>
                        {cols.map((k, i) => <th key={k} className="num w-40">{COL_TITLE[k]}{cols.length > 1 ? ` (${letters[i]})` : ''}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((n) => {
                        const total = n.src === 'formula';
                        return (
                            <tr key={n.no} className={total ? 'bg-slate-50 font-semibold' : ''}>
                                <td className="text-center">{n.no}</td>
                                <td>
                                    {n.label}
                                    {n.src === 'auto' && onSub && <button className="ml-2 text-xs text-brand-700 hover:underline" onClick={() => onSub(n.no)}>Sub-form</button>}
                                </td>
                                {n.cols.map((k) => (
                                    <td key={k} className="num">
                                        {n.src === 'manual' && !locked ? (
                                            <>
                                                <input type="number" min="0" step="0.01" className="input w-36 text-right" disabled={disabledNos.includes(n.no)}
                                                    value={form.manual[n.no] ?? ''} placeholder="0.00" onChange={(e) => onManual(n.no, e.target.value)} />
                                                {notes[n.no]?.auto > 0 && <div className="text-[11px] text-slate-500">+ VDS refund {money(notes[n.no].auto)}</div>}
                                            </>
                                        ) : money(notes[n.no]?.[k] ?? 0)}
                                    </td>
                                ))}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

const CHALLAN_NOTES = [58, 59, 60, 61, 62, 63, 64];
function Challans({ form, set, locked, notes, treasury }) {
    // TR-6 rows come from Treasury Challan entries; a submitted return keeps its own copy inside challans
    const rows = form.challans.filter((c) => c.source !== 'tr6');
    const tr = [...treasury, ...form.challans.filter((c) => c.source === 'tr6')];
    const upd = (i, patch) => set({ challans: rows.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
    const nameOf = (n) => ({ 58: 'VAT', 59: 'SD', 60: 'Excise Duty', 61: 'Development Surcharge', 62: 'ICT Dev. Surcharge', 63: 'Health Care Surcharge', 64: 'Environmental Surcharge' })[n];
    const add = () => set({ challans: [...form.challans, { note: 58, challan_no: '', date: '', bank: '', branch: '', account_code: '', amount: '' }] });
    const del = (i) => set({ challans: rows.filter((_, j) => j !== i) });
    const label = { 58: 'VAT', 59: 'SD', 60: 'Excise Duty', 61: 'Development Surcharge', 62: 'ICT Dev. Surcharge', 63: 'Health Care Surcharge', 64: 'Environmental Surcharge' };
    return (
        <div className="card mb-3 p-4">
            <h3 className="mb-3 font-semibold">Part 9 · Accounts Code wise Payment Schedule (Treasury Deposit)</h3>
            <div className="mb-1 flex items-center justify-between">
                <div className="text-sm font-medium text-slate-600">From Treasury Challan (TR-6) entries for this tax period</div>
                <Link className="text-sm text-brand-700 hover:underline" to="/treasury-challans/new">+ New TR-6</Link>
            </div>
            <div className="mb-4 overflow-x-auto">
                <table className="tbl">
                    <thead><tr><th>Note</th><th>TR-6</th><th>Treasury Challan No</th><th>Date</th><th>Bank</th><th>Branch</th><th>Account Code</th><th className="num">Amount</th></tr></thead>
                    <tbody>
                        {tr.length === 0 && <tr><td colSpan={8} className="text-center text-slate-400">No TR-6 deposit entered for this period</td></tr>}
                        {tr.map((c, i) => (
                            <tr key={i}>
                                <td>{c.note} · {nameOf(c.note)}</td>
                                <td>{c.tr_id ? <Link className="text-brand-700 hover:underline" to={`/treasury-challans/${c.tr_id}`}>{c.tr_number}</Link> : ''}
                                    {c.status && c.status !== 'approved' && <span className="badge ml-1 bg-amber-100 text-amber-800">{c.status}</span>}</td>
                                <td>{c.challan_no}</td><td>{dmy(c.date)}</td><td>{c.bank}</td><td>{c.branch}</td><td>{c.account_code}</td><td className="num">{money(c.amount)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="mb-1 text-sm font-medium text-slate-600">Other deposits entered by hand</div>
            <div className="mb-3 overflow-x-auto">
                <table className="tbl">
                    <thead><tr><th>Note</th><th>Treasury Challan No</th><th>Date</th><th>Bank</th><th>Branch</th><th>Account Code</th><th className="num">Amount</th><th></th></tr></thead>
                    <tbody>
                        {rows.length === 0 && <tr><td colSpan={8} className="text-center text-slate-400">None</td></tr>}
                        {rows.map((c, i) => (
                            <tr key={i}>
                                <td>
                                    <select className="input" disabled={locked} value={c.note} onChange={(e) => upd(i, { note: +e.target.value })}>
                                        {CHALLAN_NOTES.map((n) => <option key={n} value={n}>{n} · {label[n]}</option>)}
                                    </select>
                                </td>
                                {['challan_no', 'date', 'bank', 'branch', 'account_code'].map((k) => (
                                    <td key={k}><input type={k === 'date' ? 'date' : 'text'} className="input" disabled={locked} value={c[k] || ''} onChange={(e) => upd(i, { [k]: e.target.value })} /></td>
                                ))}
                                <td><input type="number" min="0" step="0.01" className="input w-32 text-right" disabled={locked} value={c.amount} onChange={(e) => upd(i, { amount: e.target.value })} /></td>
                                <td>{!locked && <button className="text-rose-600" onClick={() => del(i)}>✕</button>}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {!locked && <button className="btn-light mb-3" onClick={add}>+ Add Manual Challan</button>}
            <table className="tbl">
                <tbody>
                    {CHALLAN_NOTES.map((n) => (
                        <tr key={n}><td className="w-14 text-center">{n}</td><td>{label[n]} deposit for the current tax period</td><td className="num w-40">{money(notes[n]?.amount ?? 0)}</td></tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

const VSLUG = VTYPE_SLUG;
function SubForm({ id, note, defs, onClose }) {
    const [rows, setRows] = useState(null);
    useEffect(() => { api.get(`/vat-returns/${id}/subform/${note}`).then((r) => setRows(r.data)); }, [id, note]);
    const n = defs.notes.find((x) => x.no === note);
    const sum = (k) => (rows || []).reduce((a, r) => a + Number(r[k] || 0), 0);
    const vds = note === 24 || note === 29;
    return (
        <Modal title={`Sub-form · Note ${note}: ${n.label}`} onClose={onClose} wide>
            {!rows ? <Spinner /> : rows.length === 0 ? <Empty text="No vouchers in this note" /> : (
                <div className="max-h-[60vh] overflow-auto">
                    <table className="tbl">
                        <thead><tr><th>Voucher</th><th>Date</th><th>Party</th><th>BIN</th><th>Item</th><th className="num">Value</th><th className="num">SD</th><th className="num">VAT</th>
                            {vds && <th>Mushak-6.6</th>}{note === 24 && <th>Treasury Deposit (TR-6)</th>}</tr></thead>
                        <tbody>
                            {rows.map((r, i) => (
                                <tr key={i}>
                                    <td><Link className="text-brand-700 hover:underline" to={`/vouchers/${VSLUG[r.vtype]}/${r.voucher_id}`}>{r.number}</Link></td>
                                    <td>{dmy(r.date)}</td><td>{r.party}</td><td>{r.bin}</td><td>{r.item}</td>
                                    <td className="num">{money(r.value)}</td><td className="num">{money(r.sd)}</td><td className="num">{r.vat === null ? '' : money(r.vat)}</td>
                                    {vds && <td>{r.certificate ? <Link className="text-brand-700 hover:underline" to={`/vds/certificates/${r.certificate.id}`}>{r.certificate.number}</Link> : <span className="text-rose-600">Missing</span>}</td>}
                                    {note === 24 && <td>{r.deposit ? <Link className="text-brand-700 hover:underline" to={`/treasury-challans/${r.deposit.id}`}>{r.deposit.challan_no || r.deposit.number} · {dmy(r.deposit.date)}</Link> : <span className="text-rose-600">Not deposited</span>}</td>}
                                </tr>
                            ))}
                            <tr className="font-semibold"><td colSpan={5}>Total</td><td className="num">{money(sum('value'))}</td><td className="num">{money(sum('sd'))}</td><td className="num">{money(sum('vat'))}</td></tr>
                        </tbody>
                    </table>
                </div>
            )}
        </Modal>
    );
}

/* ---------------- Print ---------------- */
export function VatReturnPrint() {
    const { id } = useParams();
    const defs = useDefs();
    const [d, setD] = useState(null);
    useEffect(() => { api.get(`/vat-returns/${id}`).then((r) => setD(r.data)); }, [id]);
    const byPart = useMemo(() => {
        if (!defs) return {};
        const g = {};
        defs.notes.forEach((n) => { (g[n.part] ||= []).push(n); });
        return g;
    }, [defs]);
    if (!d || !defs) return <Spinner />;
    const r = d.return, c = d.company, N = d.notes, dec = r.declaration || {};
    const challans = [...(d.treasury || []), ...(r.challans || [])];
    const yn = (v) => (v ? 'Yes' : 'No');
    const cell = (n, k) => (n.cols.includes(k) ? money(N[n.no]?.[k] ?? 0) : '');

    return (
        <>
            <PageHeader title="Mushak-9.1 Print">
                <Link className="btn-light" to={`/vat-return/${id}`}>Back</Link>
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            <div className="print-sheet portrait shadow">
                {r.status !== 'submitted' && <div className="mb-2 text-center text-xs font-semibold tracking-widest text-rose-600">DRAFT — NOT SUBMITTED</div>}
                <div className="relative text-center">
                    <div className="absolute top-0 right-0 border border-black px-2 py-0.5 font-semibold">MUSHAK-9.1</div>
                    <div className="font-semibold">Government of the People's Republic of Bangladesh</div>
                    <div className="font-semibold">National Board of Revenue</div>
                    <div className="mt-1 text-[15px] font-bold">VALUE ADDED TAX RETURN FORM</div>
                    <div className="text-xs">[See Rule 47 (1)]</div>
                </div>

                <PrintHead title="PART-1: TAXPAYER'S INFORMATION" />
                <table className="grid-tbl"><tbody>
                    <tr><td className="w-1/3">(1) Business Identification Number (BIN)</td><td>{c.bin}</td></tr>
                    <tr><td>(2) Name of Taxpayer</td><td>{c.name}</td></tr>
                    <tr><td>(3) Address of Taxpayer</td><td>{c.address}</td></tr>
                    <tr><td>(4) Type of Ownership</td><td>{c.ownership}</td></tr>
                    <tr><td>(5) Economic Activity</td><td>{c.economic_activity}</td></tr>
                </tbody></table>

                <PrintHead title="PART-2: RETURN SUBMISSION DATA" />
                <table className="grid-tbl"><tbody>
                    <tr><td className="w-1/3">(1) Tax Period</td><td>{period(r)}</td></tr>
                    <tr><td>(2) Type of Return</td><td>({r.return_type}) {RETURN_TYPES[r.return_type]}</td></tr>
                    <tr><td>(2a) Trader paying VAT at 7.5% / 1.5% on value addition</td><td>{yn(r.trader_option)}</td></tr>
                    <tr><td>(3) Any activities in this tax period?</td><td>{yn(r.any_activity)}</td></tr>
                    <tr><td>(4) Date of Submission</td><td>{dmy(r.submission_date)}</td></tr>
                </tbody></table>

                {[3, 4, 5, 6, 7, 8, 9, 10].map((part) => {
                    const notes = byPart[part];
                    const cols = part === 3 ? ['value', 'sd', 'vat'] : part === 4 ? ['value', 'vat'] : ['amount'];
                    return (
                        <div key={part} style={{ breakInside: 'avoid' }}>
                            <PrintHead title={`PART-${part}: ${defs.parts[part].toUpperCase()}`} />
                            <table className="grid-tbl">
                                <thead><tr><th>Nature / Description</th><th className="w-12">Note</th>
                                    {cols.map((k, i) => <th key={k} className="w-28">{COL_TITLE[k]}{cols.length > 1 ? ` (${'ABC'[i]})` : ''}</th>)}</tr></thead>
                                <tbody>
                                    {notes.map((n) => (
                                        <tr key={n.no} className={n.src === 'formula' ? 'font-semibold' : ''}>
                                            <td>{n.label}</td><td className="text-center">{n.no}</td>
                                            {cols.map((k) => <td key={k} className="text-right">{cell(n, k)}</td>)}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {part === 9 && challans.length > 0 && (
                                <table className="grid-tbl mt-1 text-[11px]">
                                    <thead><tr><th>Note</th><th>Challan No</th><th>Date</th><th>Bank</th><th>Branch</th><th>Account Code</th><th>Amount</th></tr></thead>
                                    <tbody>{challans.map((ch, i) => (
                                        <tr key={i}><td className="text-center">{ch.note}</td><td>{ch.challan_no}</td><td>{dmy(ch.date)}</td><td>{ch.bank}</td><td>{ch.branch}</td><td>{ch.account_code}</td><td className="text-right">{money(ch.amount)}</td></tr>
                                    ))}</tbody>
                                </table>
                            )}
                            {part === 10 && <div className="mt-1">Refund claimed from closing balance: <b>{yn(r.refund_requested)}</b></div>}
                        </div>
                    );
                })}

                <div style={{ breakInside: 'avoid' }}>
                    <PrintHead title="PART-11: DECLARATION" />
                    <p className="mb-2">I hereby declare that all information provided in this Return Form is complete, true and accurate. In case of any untrue or incomplete statement, I may be subjected to penal action under the Value Added Tax and Supplementary Duty Act, 2012 or any other applicable Act prevailing at present.</p>
                    <table className="grid-tbl"><tbody>
                        <tr><td className="w-1/3">Name</td><td>{dec.name}</td></tr>
                        <tr><td>Designation</td><td>{dec.designation}</td></tr>
                        <tr><td>Date</td><td>{dmy(dec.date)}</td></tr>
                        <tr><td>Mobile</td><td>{dec.mobile}</td></tr>
                        <tr><td>National ID / Passport No</td><td>{dec.nid}</td></tr>
                        <tr><td>Email</td><td>{dec.email}</td></tr>
                        <tr><td className="h-12">Signature</td><td></td></tr>
                    </tbody></table>
                </div>
            </div>
        </>
    );
}

function PrintHead({ title }) {
    return <div className="mt-4 mb-1 bg-slate-200 px-2 py-1 text-center font-bold" style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>{title}</div>;
}
