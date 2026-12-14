import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, round2, takaInWords, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';
import { VTYPE_SLUG } from './voucherTypes';

const dash = (d) => dmy(d).replace(/\//g, '-');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let defsCache = null;
function usePurposes() {
    const [d, setD] = useState(defsCache);
    useEffect(() => { api.get('/treasury-challans/defs').then((r) => { defsCache = r.data; setD(r.data); }); }, []);
    return d;
}
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return { y: d.getFullYear(), m: d.getMonth() + 1 }; };

/* ---------------- List ---------------- */
export function TreasuryList() {
    const { can, me } = useAuth();
    const P = usePurposes();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', purpose: '', from: '', to: '' });
    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/treasury-challans', { params: f }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [f, me.year_id]);
    const label = (k) => P?.find((p) => p.value === k)?.label || k;
    const total = (rows || []).filter((r) => r.status !== 'cancelled').reduce((a, r) => a + Number(r.amount), 0);

    return (
        <>
            <PageHeader title="Treasury Challan (T.R. Form 6)" subtitle="Deposits of VAT, SD, VDS and other duties to the government treasury. Each challan posts a payment voucher.">
                <ExportBtn name="treasury-challans" />
                {can('operator') && <Link className="btn-primary" to="/treasury-challans/new">+ New Challan</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="TR no / challan no" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="Purpose">
                    <select className="input" value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })}>
                        <option value="">All</option>{(P || []).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                    </select>
                </Field>
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>TR No</th><th>Deposit Date</th><th>Treasury Challan No</th><th>Purpose</th><th>Tax Period</th><th>Account Code</th><th>Paid From</th><th className="num">Amount</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} className={r.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link className="font-medium text-brand-600 hover:underline" to={`/treasury-challans/${r.id}`}>{r.number}</Link></td>
                                    <td>{dmy(r.date)}</td><td>{r.challan_no || <span className="text-amber-700">not entered</span>}</td><td>{label(r.purpose)}</td>
                                    <td>{MONTHS[r.period_month - 1]} {r.period_year}</td><td>{r.account_code}</td><td>{r.bank_ledger?.name}</td>
                                    <td className="num font-medium">{money(r.amount)}</td><td><StatusBadge status={r.status} /></td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="7" className="px-3 py-2">Total ({rows.length})</td><td className="num px-3">{money(total)}</td><td></td></tr></tfoot>
                    </table>
                )}
            </div>
        </>
    );
}

/* ---------------- Entry ---------------- */
export function TreasuryForm() {
    const { id } = useParams();
    const [qs] = useSearchParams();
    const nav = useNavigate();
    const toast = useToast();
    const { me } = useAuth();
    const P = usePurposes();
    const [lk, setLk] = useState(null);
    const [h, setH] = useState(null);
    const [vds, setVds] = useState(null);   // pending VDS deductions
    const [sel, setSel] = useState([]);
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!P) return;
        (async () => {
            const { data: L } = await api.get('/lookups');
            setLk(L);
            if (id) {
                const { data: c } = await api.get(`/treasury-challans/${id}`);
                if (c.status !== 'draft') { toast('Only a draft challan can be edited', 'error'); nav(`/treasury-challans/${id}`); return; }
                const keep = ['purpose', 'date', 'period_year', 'period_month', 'branch_id', 'challan_no', 'account_code', 'amount', 'debit_ledger_id', 'bank_ledger_id',
                    'bank_name', 'bank_branch', 'district', 'depositor', 'depositor_address', 'cheque_no', 'cheque_date', 'description'];
                setH(Object.fromEntries(keep.map((k) => [k, c[k] ?? ''])));
                setSel(c.items.map((i) => i.voucher_id));
            } else {
                const pm = prevMonth();
                const purpose = qs.get('purpose') || 'vat';
                const blank = {
                    purpose, date: today(), period_year: pm.y, period_month: pm.m, branch_id: me.user.branch_id || L.branches[0]?.id,
                    challan_no: '', amount: '', depositor: me.user.name, depositor_address: '', cheque_no: '', cheque_date: '', description: '',
                    bank_ledger_id: L.ledgers.find((x) => x.kind === 'bank')?.id || '',
                };
                setH(applyPurpose(blank, purpose, P));
                setSel((qs.get('ids') || '').split(',').filter(Boolean).map(Number));
            }
        })();
    }, [id, P]);

    // VDS deductions not yet deposited (plus the ones already on this challan)
    useEffect(() => {
        if (h?.purpose !== 'vds') return;
        api.get('/vds/register', { params: { direction: 'issued' } }).then((r) => setVds(r.data.filter((x) => !x.deposit || String(x.deposit.id) === String(id))));
    }, [h?.purpose]);

    const ledgerOpts = useMemo(() => (lk?.ledgers || []).filter((l) => l.kind !== 'cash' && l.kind !== 'bank').map((l) => ({ value: l.id, label: l.name, sub: l.kind })), [lk]);
    const bankOpts = useMemo(() => (lk?.ledgers || []).filter((l) => l.kind === 'cash' || l.kind === 'bank').map((l) => ({ value: l.id, label: l.name, sub: l.kind })), [lk]);
    if (!P || !lk || !h) return <Spinner />;

    const set = (patch) => setH((x) => ({ ...x, ...patch }));
    const isVds = h.purpose === 'vds';
    const picked = (vds || []).filter((r) => sel.includes(r.voucher_id) && r.status === 'approved');
    const vdsTotal = round2(picked.reduce((a, r) => a + r.vds, 0));
    const E = (k) => errs[k];

    const save = async () => {
        setBusy(true); setErrs({});
        const body = { ...h, amount: isVds ? vdsTotal : +h.amount || 0, cheque_date: h.cheque_date || null, voucher_ids: isVds ? picked.map((r) => r.voucher_id) : [] };
        try {
            const { data } = id ? await api.put(`/treasury-challans/${id}`, body) : await api.post('/treasury-challans', body);
            toast(`Challan ${data.number} saved`);
            nav(`/treasury-challans/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} Treasury Challan (T.R. Form 6)`} subtitle="Saving posts a payment voucher: Dr the tax liability, Cr the bank. Approve the challan after the bank gives the challan / token number.">
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </PageHeader>

            <div className="card mb-3 grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
                <Field label="Purpose" required error={E('purpose')}>
                    <select className="input" value={h.purpose} disabled={!!id && isVds} onChange={(e) => setH(applyPurpose(h, e.target.value, P))}>
                        {P.map((p) => <option key={p.value} value={p.value}>{p.label}{p.note ? ` (9.1 note ${p.note})` : ''}</option>)}
                    </select>
                </Field>
                <Field label="Tax Period" required error={E('period_month') || E('period_year')}>
                    <div className="flex gap-1">
                        <select className="input" value={h.period_month} onChange={(e) => set({ period_month: +e.target.value })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
                        <input type="number" className="input w-24" value={h.period_year} onChange={(e) => set({ period_year: +e.target.value })} />
                    </div>
                </Field>
                <Field label="Deposit Date" required error={E('date')}><input type="date" className="input" value={h.date} onChange={(e) => set({ date: e.target.value })} /></Field>
                <Field label="Branch" error={E('branch_id')}>
                    <select className="input" value={h.branch_id} onChange={(e) => set({ branch_id: e.target.value })}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Treasury Challan / Token No" error={E('challan_no')}><input className="input" value={h.challan_no} placeholder="From the bank receipt" onChange={(e) => set({ challan_no: e.target.value })} /></Field>
                <Field label="Account Code (Economic Code)" required error={E('account_code')}><input className="input" value={h.account_code} placeholder="e.g. 1/1133/xxxx/0311" onChange={(e) => set({ account_code: e.target.value })} /></Field>
                <Field label="Amount (Tk)" required error={E('amount')}>
                    {isVds ? <input className="input text-right" disabled value={money(vdsTotal)} />
                        : <input type="number" min="0" step="0.01" className="input text-right" value={h.amount} onChange={(e) => set({ amount: e.target.value })} />}
                </Field>
                <div />
                <Field label="Debit (liability paid)" required error={E('debit_ledger_id')} className="col-span-2">
                    <SearchSelect value={h.debit_ledger_id} options={ledgerOpts} onChange={(v) => set({ debit_ledger_id: v })} />
                </Field>
                <Field label="Paid From (cash / bank)" required error={E('bank_ledger_id')} className="col-span-2">
                    <SearchSelect value={h.bank_ledger_id} options={bankOpts} onChange={(v) => set({ bank_ledger_id: v })} />
                </Field>
                <Field label="Cheque / Pay Order No"><input className="input" value={h.cheque_no} onChange={(e) => set({ cheque_no: e.target.value })} /></Field>
                <Field label="Cheque Date"><input type="date" className="input" value={h.cheque_date || ''} onChange={(e) => set({ cheque_date: e.target.value })} /></Field>
                <Field label="Bank (deposited at)"><input className="input" value={h.bank_name} onChange={(e) => set({ bank_name: e.target.value })} /></Field>
                <Field label="Bank Branch"><input className="input" value={h.bank_branch} onChange={(e) => set({ bank_branch: e.target.value })} /></Field>
                <Field label="District"><input className="input" value={h.district} onChange={(e) => set({ district: e.target.value })} /></Field>
                <Field label="Deposited By (bearer)"><input className="input" value={h.depositor} onChange={(e) => set({ depositor: e.target.value })} /></Field>
                <Field label="Depositor Address" className="col-span-2"><input className="input" value={h.depositor_address} onChange={(e) => set({ depositor_address: e.target.value })} /></Field>
                <Field label="Description" className="col-span-2 md:col-span-4"><input className="input" value={h.description} onChange={(e) => set({ description: e.target.value })} /></Field>
            </div>

            {isVds && (
                <div className="card overflow-x-auto">
                    <div className="border-b border-slate-200 px-4 py-2 font-semibold">VDS deductions deposited by this challan</div>
                    {E('voucher_ids') && <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">{E('voucher_ids')[0]}</div>}
                    {!vds ? <Spinner /> : vds.length === 0 ? <Empty text="No VDS deduction is waiting for deposit" /> : (
                        <table className="tbl">
                            <thead><tr><th className="w-8"></th><th>Voucher</th><th>Date</th><th>Supplier</th><th>BIN</th><th>Against Bill</th><th className="num">VDS</th></tr></thead>
                            <tbody>
                                {vds.map((r) => (
                                    <tr key={r.voucher_id} className={r.status === 'approved' ? '' : 'text-slate-400'}>
                                        <td><input type="checkbox" disabled={r.status !== 'approved'} checked={sel.includes(r.voucher_id)}
                                            onChange={() => setSel((s) => (s.includes(r.voucher_id) ? s.filter((x) => x !== r.voucher_id) : [...s, r.voucher_id]))} /></td>
                                        <td><Link className="text-brand-700 hover:underline" to={`/vouchers/${VTYPE_SLUG[r.vtype]}/${r.voucher_id}`}>{r.number}</Link>
                                            {r.status !== 'approved' && <span className="badge ml-1 bg-amber-100 text-amber-800">{r.status} - approve first</span>}</td>
                                        <td>{dmy(r.date)}</td><td>{r.party_name}</td><td>{r.party_bin}</td><td>{r.bill_no || 'On account'}</td><td className="num">{money(r.vds)}</td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="6" className="px-3 py-2">Total to deposit ({picked.length})</td><td className="num px-3">{money(vdsTotal)}</td></tr></tfoot>
                        </table>
                    )}
                </div>
            )}
        </>
    );
}

/** Switching purpose fills the usual ledger, code and bank from the last challan of that purpose. */
function applyPurpose(h, purpose, P) {
    const p = P.find((x) => x.value === purpose) || {};
    return {
        ...h, purpose,
        debit_ledger_id: p.debit_ledger_id || '', account_code: p.account_code || '',
        bank_ledger_id: p.bank_ledger_id || h.bank_ledger_id || '',
        bank_name: p.bank_name || h.bank_name || '', bank_branch: p.bank_branch || h.bank_branch || '', district: p.district || h.district || '',
    };
}

/* ---------------- View / print ---------------- */
export function TreasuryView() {
    const { id } = useParams();
    const { can } = useAuth();
    const toast = useToast();
    const P = usePurposes();
    const [c, setC] = useState(null);
    const load = () => api.get(`/treasury-challans/${id}`).then((r) => setC(r.data));
    useEffect(() => { load(); }, [id]);
    if (!c || !P) return <Spinner />;

    const act = async (what) => {
        if (what === 'cancel' && !confirm('Cancel this challan? Its payment voucher will be cancelled too.')) return;
        try { const { data } = await api.post(`/treasury-challans/${id}/${what}`); setC(data); toast(what === 'approve' ? 'Approved' : 'Cancelled'); } catch (x) { toast(errorOf(x).message, 'error'); }
    };
    const purpose = P.find((p) => p.value === c.purpose);
    const co = c.company;
    const period = `${MONTHS[c.period_month - 1]} ${c.period_year}`;

    return (
        <>
            <PageHeader title={`Treasury Challan ${c.number}`} subtitle={<StatusBadge status={c.status} />}>
                <Link className="btn-light" to="/treasury-challans">List</Link>
                {c.status === 'draft' && can('operator') && <Link className="btn-light" to={`/treasury-challans/${id}/edit`}>Edit</Link>}
                {c.status === 'draft' && can('manager') && <button className="btn-success" onClick={() => act('approve')}>Approve</button>}
                {c.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <Link className="btn-light" to={`/vouchers/payment/${c.voucher_id}`}>Payment Voucher {c.voucher?.number}</Link>
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            {c.status === 'cancelled' && <div className="no-print mb-3 rounded-md bg-rose-50 px-4 py-2 text-sm text-rose-700">This challan is cancelled and is not counted in the VAT return.</div>}
            {c.status === 'draft' && <div className="no-print mb-3 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-800">Draft: enter the treasury challan / token number from the bank, then approve.</div>}
            <div className="overflow-x-auto rounded-lg shadow-sm">
                <div className="print-sheet nbr">
                    {c.status !== 'approved' && <div className="mb-2 text-center text-xs font-semibold tracking-widest text-rose-600">{c.status.toUpperCase()}</div>}
                    <div className="relative text-center">
                        <div className="absolute top-4 right-0 flex text-[11px]">{['1st (Original) Copy', '2nd Copy', '3rd Copy'].map((x, i) => <span key={x} className={`border border-black px-2 py-1 ${i ? 'border-l-0' : ''}`}>{x}</span>)}</div>
                        <div className="text-[16px] font-bold">Challan Form</div>
                        <div className="text-[12px] font-bold">T R Form No 6 (See SRO 37)</div>
                    </div>
                    <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 text-[12px]">
                        <div className="flex gap-2">Challan No: <span className="flex-1 border-b border-dashed border-black">{c.challan_no}</span></div>
                        <div className="flex gap-2">Date: <span className="w-64 border-b border-dashed border-black">{dash(c.date)}</span></div>
                        <div className="flex gap-2">Challan of money deposit: Bangladesh Bank/Sonali Bank of district: <span className="flex-1 border-b border-dashed border-black">{c.district}</span></div>
                        <div className="flex gap-2">Branch: <span className="w-80 border-b border-dashed border-black">{[c.bank_name, c.bank_branch].filter(Boolean).join(', ')}</span></div>
                    </div>
                    <div className="mt-3 flex items-center text-[12px]">
                        <div className="flex items-center gap-5">Code No:
                            {(c.account_code || '').split('/').map((grp, i) => (
                                <span key={i} className="flex">{grp.split('').map((d, j) => <span key={j} className={`inline-block w-8 border border-black py-0.5 text-center ${j ? 'border-l-0' : ''}`}>{d}</span>)}</span>
                            ))}
                        </div>
                        <div className="ml-24">Voucher No: <b className="ml-1">{c.voucher?.number}</b></div>
                    </div>
                    <table className="grid-tbl mt-6 text-[12px]">
                        <thead>
                            <tr><th colSpan="4">To be filled by the depositor</th><th colSpan="2">Amount of money</th><th rowSpan="2" className="w-[14%]">Name of department and name, designation and department of the officer who handle numbering pages of the challan*</th></tr>
                            <tr>
                                <th className="w-[16%]">Name of person through whom it was given</th>
                                <th className="w-[20%]">Name, designation and address of the person/company from whom the money was paid</th>
                                <th className="w-[16%]">Details of the purpose of deposition</th>
                                <th className="w-[16%]">Details of coins and notes/description of Drafts/Pay order/Cheques</th>
                                <th>Taka</th><th className="w-[6%]">Paisa</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr className="h-28">
                                <td>{c.depositor}<br />{c.depositor_address}</td>
                                <td>{co.name}<br />{c.branch?.address || co.address}<br />BIN : {c.branch?.bin || co.bin}</td>
                                <td>{purpose?.label} for the tax period {period}{c.description && <div className="mt-1">{c.description}</div>}</td>
                                <td>{c.cheque_no ? `Cheque / P.O. ${c.cheque_no}${c.cheque_date ? ` dated ${dmy(c.cheque_date)}` : ''}` : 'Cash'}</td>
                                <td className="text-right">{money(Math.floor(c.amount)).replace(/\.00$/, '')}</td>
                                <td className="text-center">{String(Math.round((c.amount % 1) * 100)).padStart(2, '0')}</td>
                                <td></td>
                            </tr>
                            <tr><td colSpan="4" className="text-right font-bold">Total Taka:</td><td className="text-right font-bold" style={{ borderRight: 0, borderBottom: 0 }}>{money(c.amount)}</td><td style={{ border: 0 }}></td>
                                <td rowSpan="3" style={{ borderLeft: 0 }} className="text-center"><div className="pt-4">Manager<br />Bangladesh Bank/Sonali Bank</div></td></tr>
                            <tr><td colSpan="4">Taka (In words): {takaInWords(c.amount)}</td><td colSpan="2" style={{ border: 0 }}></td></tr>
                            <tr><td colSpan="6" style={{ borderTop: 0, borderRight: 0 }}><div className="py-1">Date: {dash(c.date)}</div></td></tr>
                        </tbody>
                    </table>
                    <div className="mt-2 flex gap-4 text-[12px]"><b>Notes:</b><div>1. Get informed correct code number through communicating relevant department.<br />2. In case where page numbering by the officer is required, it will be applicable.</div></div>
                </div>
                {c.vds?.length > 0 && (
                    <div className="print-sheet nbr">
                        <div className="mb-6 pt-6 text-center"><span className="inline-block border border-black px-16 py-0.5 text-[13px] font-bold">List of Company &amp; VAT</span></div>
                        <table className="grid-tbl text-[12px]">
                            <thead><tr><th className="w-16"><b>SL/No.</b></th><th className="!text-left"><b>Company Name</b></th><th className="w-44"><b>Total Amount</b></th><th className="w-44"><b>VAT Amount</b></th></tr></thead>
                            <tbody>
                                {c.vds.map((r, i) => (
                                    <tr key={r.voucher_id}><td className="text-center">{i + 1}</td><td>{r.party_name}{r.party_bin ? `, BIN: ${r.party_bin}` : ''}<div className="text-[10px]">{[r.bill_no && `Bill ${r.bill_no}, ${dmy(r.bill_date)}`, `Payment ${r.number}, ${dmy(r.date)}`].filter(Boolean).join(' · ')}</div></td>
                                        <td className="text-right">{r.bill_value ? money(r.bill_value) : ''}</td><td className="text-right">{money(r.vds)}</td></tr>
                                ))}
                                <tr className="font-bold"><td colSpan="2" className="text-right">Grand Total :</td><td className="text-right">{money(c.vds.reduce((a, r) => a + Number(r.bill_value || 0), 0))}</td><td className="text-right">{money(c.vds.reduce((a, r) => a + r.vds, 0))}</td></tr>
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </>
    );
}
