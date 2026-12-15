import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { NbrHead } from '../components/PrintParts';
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
const OWNERSHIP = { proprietorship: 'Proprietorship', partnership: 'Partnership', private_ltd: 'Private Limited Company', public_ltd: 'Public Limited Company', other: 'Other' };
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
                <Link className="btn-light" to={`/vat-return/${id}/subforms`} onClick={(e) => { if (dirty) { e.preventDefault(); toast('Save the draft first', 'error'); } }}>Print Sub-forms</Link>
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
                                <td className="text-center font-bold">{n.no}</td>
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

    const box = (on) => <span className="inline-block h-4 w-6 border border-black text-center align-middle text-[11px] leading-[14px]">{on ? '✔' : ''}</span>;
    const deadline = new Date(r.period_year, r.period_month, 15);                 // 15th of the following month
    const late = r.return_type === 'A' && r.submission_date && new Date(r.submission_date) > deadline;
    const SUB = new Set([1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 26, 27, 29, 30, 31, 32, 58, 59, 60, 61, 62, 63, 64]);
    const CODES = { 58: '1/1133/0015/0311', 59: '1/1103/0020/2225', 60: '1/1103/0020/2214', 61: '1/1100/3002/0221', 62: '1/1103/0020/2213', 63: '1/1100/3002/0221', 64: '1/1103/0020/2213' };
    const codeOf = (no) => challans.find((ch) => Number(ch.note) === no && ch.account_code)?.account_code || CODES[no];
    // "Group - Sub" labels become a grouped first column, as on the form
    const split = (n) => { const i = n.part <= 4 ? n.label.indexOf(' - ') : -1; return i > 0 ? [n.label.slice(0, i), n.label.slice(i + 3)] : [n.label, null]; };
    const Grid = ({ part, cols, head }) => {
        const notes = byPart[part].filter((n) => !(part === 10 && n.no > 66));
        const rows = notes.map((n, i) => {
            const [g, sub] = split(n);
            const first = i === 0 || split(notes[i - 1])[0] !== g;
            const span = notes.slice(i).findIndex((m, j) => j > 0 && split(m)[0] !== g);
            return { n, g, sub, first, span: span === -1 ? notes.length - i : span };
        });
        const grouped = rows.some((x) => x.sub);
        // column widths (%) of the official form: note, amounts, sub-form link; parts 7, 8 and 10 have no link column
        const W = { 3: [6, 17, 14, 17], 4: [8, 22, 18], 5: [9, 22], 6: [9, 22], 7: [10, 26], 8: [10, 37], 9: [7, 19], 10: [10, 30] }[part];
        const link = ![7, 8, 10].includes(part);
        const pct = (x) => ({ width: `${x}%` });
        return (
            <table className="grid-tbl text-[11px]">
                <thead><tr><th colSpan={grouped ? 2 : 1}>{head}</th><th style={pct(W[0])}>Note</th>
                    {part === 9 && <th style={pct(28)}>Account Code</th>}
                    {cols.map((k, i) => <th key={k} style={pct(W[i + 1])}>{part === 5 || part === 6 ? 'VAT Amount' : COL_TITLE[k]}{cols.length > 1 ? ` (${'abc'[i]})` : ''}</th>)}{link && <th style={pct(11)}></th>}</tr></thead>
                <tbody>
                    {rows.map(({ n, g, sub, first, span }) => (<Fragment key={n.no}>
                        <tr className={[9, 23, 28, 33].includes(n.no) ? 'font-semibold' : ''}>
                            {grouped ? (sub ? (first && <td rowSpan={span} style={pct(part === 3 ? 17 : 26)}>{g}</td>) : null) : null}
                            <td colSpan={grouped && !sub ? 2 : 1}>{sub || g}{(n.no === 27 || n.no === 32) && <div className="mt-1 min-h-6 border border-black px-1 py-0.5">{r.notes?.[`note_${n.no}_detail`] || ''}</div>}</td>
                            <td className="text-center font-bold">{n.no}</td>
                            {part === 9 && <td className="text-center">{codeOf(n.no)}</td>}
                            {cols.map((k) => <td key={k} className="text-right">{n.no <= 3 && k !== 'value' ? '' : cell(n, k)}</td>)}
                            {link && <td className="text-center whitespace-nowrap">{SUB.has(n.no) ? 'Sub-form' : ''}</td>}
                        </tr>
                    </Fragment>))}
                </tbody>
            </table>
        );
    };
    const INFO = (rows) => (
        <table className="grid-tbl text-[12px]"><tbody>
            {rows.map(([k, v], i) => <tr key={i}><td className="w-1/3">{k}</td><td className="w-6 text-center font-bold">:</td><td>{v}</td></tr>)}
        </tbody></table>
    );

    return (
        <>
            <PageHeader title="Mushak-9.1 Print">
                <Link className="btn-light" to={`/vat-return/${id}`}>Back</Link>
                <Link className="btn-light" to={`/vat-return/${id}/subforms`}>Sub-forms</Link>
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            <div className="print-sheet portrait nbr vr91 shadow">
                {r.status !== 'submitted' && <div className="mb-2 text-center text-xs font-semibold tracking-widest text-rose-600">DRAFT — NOT SUBMITTED</div>}
                <NbrHead form="9.1" boxed={false} upper title={<span className="inline-block border border-black px-6 text-[13px]">VALUE ADDED TAX RETURN FORM</span>}
                    sub={<><div>[See Rule 47(1)]</div><div>Please read the instructions before filling up this form</div></>} />

                <PrintHead title="Part - 1: TAXPAYER'S INFORMATION" />
                {INFO([['1) BIN', c.bin], ['2) Name of Taxpayer', c.name], ['3) Address of Taxpayer', c.address], ['4) Type of Ownership', OWNERSHIP[c.ownership] || c.ownership], ['5) Economic Activity', c.economic_activity]])}

                <PrintHead title="Part - 2: RETURN SUBMISSION DATA" />
                <table className="grid-tbl text-[12px]"><tbody>
                    <tr><td className="w-[41%]">1) Tax Period</td><td className="w-6 text-center font-bold">:</td><td colSpan="4">{period(r)}</td></tr>
                    <tr><td>2) Type of Return<div className="mt-1 text-[11px]">(Please select your desired option)</div></td><td></td>
                        <td colSpan="4" className="leading-6">
                            {[['A) Main/Original Return (Section 64)', r.return_type === 'A' && !late], ['B) Late Return (Section 65)', late], ['C) Amended Return (Section 66)', r.return_type === 'B'], ['D) Full or Additional or Alternative Return (Section 67)', r.return_type === 'C']]
                                .map(([k, on]) => <div key={k} className="flex items-center justify-between pr-8"><span>{k}</span>{box(on)}</div>)}
                        </td></tr>
                    {[['2a.) Economic Activity is Trader or Approved wholesaler and want to pay VAT at the rate of 7.5% or 1.5%.', '[If "No" is selected, Please Fill up the full Mushak-9.1 form]', r.trader_option],
                        ['3) Any activities in this tax period', '(If Selected "No" Please Fill Only the relevant Part)', r.any_activity]].map(([k, h, on]) => (
                        <tr key={k} className="[&>td]:!align-middle"><td>{k}<div className="mt-1 text-[11px]">{h}</div></td><td className="text-center font-bold">:</td>
                            <td className="text-center">Yes</td><td className="text-center">{box(on)}</td><td className="text-center">No</td><td className="text-center">{box(!on)}</td></tr>
                    ))}
                    <tr><td>4) Date of Submission</td><td className="text-center font-bold">:</td>
                        <td colSpan="4"><div className="flex">{(r.submission_date ? dmy(r.submission_date) : '  /  /    ').split('').map((ch, i) => <span key={i} className={`min-h-5 flex-1 border border-black text-center ${i ? 'border-l-0' : ''}`}>{ch}</span>)}</div></td></tr>
                </tbody></table>

                <PrintHead title="Part - 3: SUPPLY - OUTPUT TAX" />
                <Grid part={3} cols={['value', 'sd', 'vat']} head="Nature of Supply" />

                <div style={{ breakBefore: 'page' }}>
                    <PrintHead title="Part - 4: PURCHASE - INPUT TAX" />
                    <ol className="mb-1 list-decimal pl-5 text-[10px] font-semibold">
                        <li>If all the products / services you supply are standard rated, fill up note 10-20.</li>
                        <li>If all the products / services you supply are not standard rated or input tax credit is not taken within the stipulated time period under section 46, fill up note 21-22.</li>
                        <li>If the products / services you supply consist of both standard rated and non-standard rated, then fill up note 10-20 for the raw materials used to produce / supply standard rated goods / services and fill up note 21-22 for the raw materials used to produce / supply non-standard rated goods / services and show the value proportionately in note 10-22 as applicable.</li>
                    </ol>
                    <Grid part={4} cols={['value', 'vat']} head="Nature of Purchase" />
                </div>
                {[[5, 'Part - 5: INCREASING ADJUSTMENTS (VAT)', 'Adjustment Details'], [6, 'Part - 6: DECREASING ADJUSTMENTS (VAT)', 'Adjustment Details'],
                    [7, 'Part - 7: NET TAX CALCULATION', 'Items'], [8, 'Part - 8: ADJUSTMENT FOR OLD ACCOUNT CURRENT BALANCE', 'Items'],
                    [9, 'Part - 9: ACCOUNTS CODE WISE PAYMENT SCHEDULE (TREASURY DEPOSIT)', 'Items'], [10, 'Part - 10: CLOSING BALANCE', 'Items']].map(([part, t, h]) => (
                    <div key={part} style={{ breakInside: 'avoid', breakBefore: part === 9 ? 'page' : 'auto' }}>
                        <PrintHead title={t} />
                        <Grid part={part} cols={['amount']} head={h} />
                        {part === 9 && challans.length > 0 && (
                            <table className="no-print grid-tbl mt-1 text-[10px]">
                                <thead><tr><th>Note</th><th>Challan No</th><th>Date</th><th>Bank</th><th>Branch</th><th>Account Code</th><th>Amount</th></tr></thead>
                                <tbody>{challans.map((ch, i) => (
                                    <tr key={i}><td className="text-center">{ch.note}</td><td>{ch.challan_no}</td><td>{dmy(ch.date)}</td><td>{ch.bank}</td><td>{ch.branch}</td><td>{ch.account_code}</td><td className="text-right">{money(ch.amount)}</td></tr>
                                ))}</tbody>
                            </table>
                        )}
                    </div>
                ))}

                <div style={{ breakInside: 'avoid' }}>
                    <PrintHead title="Part - 11: REFUND" />
                    <table className="grid-tbl text-[11px]"><tbody>
                        <tr><td rowSpan="3" className="w-1/4 align-top">I am interested to get refund of my Closing Balance</td><td className="text-center font-bold">Items</td><td className="w-[14%] text-center font-bold">Note</td>
                            <td className="w-[23%]"><span className="mr-1">Yes</span>{box(r.refund_requested)}<span className="mr-1 ml-4">No</span>{box(!r.refund_requested)}</td></tr>
                        <tr><td>Requested Amount for Refund (VAT)</td><td className="text-center font-bold">67</td><td className="text-right">{money(N[67]?.amount ?? 0)}</td></tr>
                        <tr><td>Requested Amount for Refund (SD)</td><td className="text-center font-bold">68</td><td className="text-right">{money(N[68]?.amount ?? 0)}</td></tr>
                    </tbody></table>
                </div>

                <div style={{ breakInside: 'avoid' }}>
                    <PrintHead title="Part - 12: DECLARATION" />
                    <table className="grid-tbl text-[12px]"><tbody>
                        <tr><td colSpan="3"><div className="p-1 font-bold">I hereby declare that all information provided in this Return Form are complete, true &amp; accurate. In case of any untrue/incomplete statement, I may be subjected to penal action under The Value Added Tax and Supplementary Duty Act, 2012 or any other applicable Act prevailing at present.</div></td></tr>
                        <tr><td className="w-[20%]">Name</td><td colSpan="2">{dec.name}</td></tr>
                        <tr><td>Designation</td><td colSpan="2">{dec.designation}</td></tr>
                        <tr><td>Mobile Number</td><td className="w-[35%]">{dec.mobile}</td><td rowSpan="2"></td></tr>
                        <tr><td>NID/Passport No</td><td>{dec.nid}</td></tr>
                        <tr><td>Email</td><td>{dec.email}</td><td>Signature [Not required for electronic submission]</td></tr>
                    </tbody></table>
                </div>
            </div>
        </>
    );
}

function PrintHead({ title }) {
    return <div className="mt-3 mb-1 text-center text-[12px] font-bold">{title}</div>;
}
