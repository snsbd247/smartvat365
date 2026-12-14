import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, round2, takaInWords, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner } from '../components/ui';
import { VTYPE_SLUG } from './voucherTypes';

export const DIR = {
    issued: { title: 'Issued to Suppliers', party: 'Supplier', list: 'suppliers', short: 'VDS deducted by us' },
    received: { title: 'Received from Customers', party: 'Customer', list: 'customers', short: 'VDS deducted by customers' },
};

const Pending = ({ text = 'Pending' }) => <span className="badge bg-amber-100 text-amber-800">{text}</span>;
const VLink = ({ r }) => <Link className="text-brand-700 hover:underline" to={`/vouchers/${VTYPE_SLUG[r.vtype]}/${r.voucher_id}`}>{r.number}</Link>;

function Tabs({ dir, base }) {
    return (
        <div className="no-print mb-3 flex gap-1 border-b border-slate-200">
            {Object.entries(DIR).map(([k, d]) => (
                <Link key={k} to={`${base}/${k}`} className={`-mb-px border-b-2 px-4 py-2 text-sm ${dir === k ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{d.title}</Link>
            ))}
        </div>
    );
}

/* ---------------- VDS register ---------------- */
export function VdsRegister() {
    const { dir = 'issued' } = useParams();
    const nav = useNavigate();
    const { can } = useAuth();
    const [f, setF] = useState({ from: '', to: '', pending: '' });
    const [rows, setRows] = useState(null);
    const [sel, setSel] = useState([]);

    useEffect(() => {
        setRows(null); setSel([]);
        api.get('/vds/register', { params: { direction: dir, ...f } }).then((r) => setRows(r.data));
    }, [dir, f]);

    const issued = dir === 'issued';
    const tot = (k, list = rows) => (list || []).reduce((a, r) => a + Number(r[k] || 0), 0);
    const picked = (rows || []).filter((r) => sel.includes(r.voucher_id));
    const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    const canDeposit = issued && picked.length > 0 && picked.every((r) => !r.deposit && r.status === 'approved');
    const parties = [...new Set(picked.map((r) => r.party_id))];
    const canCertify = picked.length > 0 && parties.length === 1 && parties[0] && picked.every((r) => !r.certificate && r.status === 'approved' && (!issued || r.deposit));

    return (
        <>
            <PageHeader title="VDS Register" subtitle="Every VAT deducted at source in payment / receipt / journal vouchers, with its treasury deposit (TR-6) and Mushak-6.6 certificate.">
                <ExportBtn name={`vds-register-${dir}`} />
                {can('operator') && issued && <button className="btn-light" disabled={!canDeposit} title="Select approved, undeposited rows"
                    onClick={() => nav(`/treasury-challans/new?purpose=vds&ids=${sel.join(',')}`)}>Deposit selected (TR-6)</button>}
                {can('operator') && <button className="btn-primary" disabled={!canCertify} title={issued ? 'Select deposited rows of one supplier' : 'Select rows of one customer'}
                    onClick={() => nav(`/vds/certificates/${dir}/new?party=${parties[0]}&ids=${sel.join(',')}`)}>{issued ? 'Issue Mushak-6.6' : 'Record Mushak-6.6'}</button>}
            </PageHeader>
            <Tabs dir={dir} base="/vds/register" />
            <div className="no-print card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
                <Field label="Show">
                    <select className="input" value={f.pending} onChange={(e) => setF({ ...f, pending: e.target.value })}>
                        <option value="">All</option>
                        {issued && <option value="deposit">Not deposited</option>}
                        <option value="certificate">No certificate</option>
                    </select>
                </Field>
                {picked.length > 0 && <div className="pb-2 text-sm text-slate-600">{picked.length} selected · VDS {money(tot('vds', picked))}</div>}
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty text="No VDS deduction found" /> : (
                    <table className="tbl">
                        <thead><tr>
                            <th className="w-8"></th><th>Voucher</th><th>Date</th><th>{DIR[dir].party}</th><th>BIN</th><th>Against Bill</th>
                            <th className="num">Value</th><th className="num">VAT</th><th className="num">VDS</th>
                            {issued && <th>Treasury Deposit</th>}<th>Mushak-6.6</th>
                        </tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.voucher_id}>
                                    <td><input type="checkbox" checked={sel.includes(r.voucher_id)} onChange={() => toggle(r.voucher_id)} /></td>
                                    <td><VLink r={r} />{r.status !== 'approved' && <span className="badge ml-1 bg-amber-100 text-amber-800">{r.status}</span>}</td>
                                    <td>{dmy(r.date)}</td><td>{r.party_name || <span className="text-rose-600">No {DIR[dir].party.toLowerCase()} line</span>}</td><td>{r.party_bin}</td>
                                    <td>{r.bill_no ? `${r.bill_no} · ${dmy(r.bill_date)}` : <span className="text-slate-400">On account</span>}</td>
                                    <td className="num">{r.bill_value === null ? '' : money(r.bill_value)}</td>
                                    <td className="num">{r.bill_vat === null ? '' : money(r.bill_vat)}</td>
                                    <td className="num font-medium">{money(r.vds)}</td>
                                    {issued && <td>{r.deposit ? <Link className="text-brand-700 hover:underline" to={`/treasury-challans/${r.deposit.id}`}>{r.deposit.challan_no || r.deposit.number}</Link> : <Pending />}
                                        {r.deposit && r.deposit.status !== 'approved' && <span className="badge ml-1 bg-amber-100 text-amber-800">{r.deposit.status}</span>}</td>}
                                    <td>{r.certificate ? <Link className="text-brand-700 hover:underline" to={`/vds/certificates/${r.certificate.id}`}>{r.certificate.number}</Link> : <Pending />}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold">
                            <tr><td colSpan="8" className="px-3 py-2">Total ({rows.length})</td><td className="num px-3">{money(tot('vds'))}</td>{issued && <td></td>}<td></td></tr>
                        </tfoot>
                    </table>
                )}
            </div>
        </>
    );
}

/* ---------------- Certificates list ---------------- */
export function VdsCertificateList({ dir = 'issued' }) {
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', from: '', to: '' });

    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get('/vds/certificates', { params: { direction: dir, ...f } }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [dir, f, me.year_id]);

    return (
        <>
            <PageHeader title="VDS Certificates (Mushak-6.6)">
                <ExportBtn name={`vds-certificates-${dir}`} />
                {can('operator') && <Link className="btn-primary" to={`/vds/certificates/${dir}/new`}>{dir === 'issued' ? '+ Issue Certificate' : '+ Record Received Certificate'}</Link>}
            </PageHeader>
            <Tabs dir={dir} base="/vds/certificates" />
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="No / party" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>Certificate No</th><th>Date</th><th>{DIR[dir].party}</th><th>BIN</th><th className="num">Vouchers</th><th className="num">VDS Amount</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} className={r.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link className="font-medium text-brand-600 hover:underline" to={`/vds/certificates/${r.id}`}>{r.number}</Link></td>
                                    <td>{dmy(r.date)}</td><td>{r.party?.name}</td><td>{r.party?.bin}</td><td className="num">{r.lines_count}</td>
                                    <td className="num font-medium">{money(r.total_vds)}</td>
                                    <td><span className={`badge ${r.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>{r.status}</span></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </>
    );
}

/* ---------------- New certificate ---------------- */
export function VdsCertificateForm() {
    const { dir } = useParams();
    const [qs] = useSearchParams();
    const nav = useNavigate();
    const toast = useToast();
    const { me } = useAuth();
    const [lk, setLk] = useState(null);
    const [h, setH] = useState({ date: today(), party_id: qs.get('party') ? +qs.get('party') : '', number: '', note: '', branch_id: '' });
    const [rows, setRows] = useState(null);
    const [sel, setSel] = useState((qs.get('ids') || '').split(',').filter(Boolean).map(Number));
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);
    const issued = dir === 'issued';

    useEffect(() => { api.get('/lookups').then((r) => { setLk(r.data); setH((x) => ({ ...x, branch_id: me.user.branch_id || r.data.branches[0]?.id })); }); }, []);
    useEffect(() => {
        if (!h.party_id) { setRows([]); return; }
        setRows(null);
        api.get('/vds/register', { params: { direction: dir, party_id: h.party_id, pending: 'certificate' } }).then((r) => setRows(r.data));
    }, [dir, h.party_id]);

    const opts = useMemo(() => (lk?.[DIR[dir].list] || []).map((p) => ({ value: p.id, label: p.name, sub: p.bin })), [lk, dir]);
    if (!lk) return <Spinner />;

    const ok = (r) => r.status === 'approved' && (!issued || r.deposit);
    const chosen = (rows || []).filter((r) => sel.includes(r.voucher_id) && ok(r));
    const total = round2(chosen.reduce((a, r) => a + r.vds, 0));

    const save = async () => {
        setBusy(true); setErrs({});
        try {
            const { data } = await api.post('/vds/certificates', { direction: dir, ...h, number: issued ? null : h.number, voucher_ids: chosen.map((r) => r.voucher_id) });
            toast(`Certificate ${data.number} saved`);
            nav(`/vds/certificates/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };

    return (
        <>
            <PageHeader title={issued ? 'Issue VDS Certificate (Mushak-6.6)' : 'Record VDS Certificate Received (Mushak-6.6)'}
                subtitle={issued ? 'Certify the VAT you deducted from a supplier. Each deduction must be deposited to the treasury (approved TR-6) first.' : 'Enter the certificate a customer gave you for the VAT they deducted from your bill.'}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy || !chosen.length} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
            </PageHeader>
            <div className="card mb-3 grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
                <Field label={DIR[dir].party} required error={errs.party_id} className="col-span-2">
                    <SearchSelect value={h.party_id} options={opts} onChange={(v) => { setH({ ...h, party_id: v }); setSel([]); }} placeholder={`Select ${DIR[dir].party.toLowerCase()}…`} />
                </Field>
                {issued
                    ? <Field label="Certificate No"><input className="input" disabled value="Automatic" /></Field>
                    : <Field label="Customer's Certificate No" required error={errs.number}><input className="input" value={h.number} onChange={(e) => setH({ ...h, number: e.target.value })} /></Field>}
                <Field label={issued ? 'Date of Issue' : 'Certificate Date'} required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                <Field label="Branch" error={errs.branch_id}>
                    <select className="input" value={h.branch_id} onChange={(e) => setH({ ...h, branch_id: e.target.value })}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Note" className="col-span-3"><input className="input" value={h.note} onChange={(e) => setH({ ...h, note: e.target.value })} /></Field>
            </div>
            <div className="card overflow-x-auto">
                {errs.voucher_ids && <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">{errs.voucher_ids[0]}</div>}
                {!h.party_id ? <Empty text={`Select a ${DIR[dir].party.toLowerCase()} to see its VDS deductions`} /> : !rows ? <Spinner /> : rows.length === 0 ? <Empty text="No uncertified VDS deduction for this party" /> : (
                    <table className="tbl">
                        <thead><tr><th className="w-8"></th><th>Voucher</th><th>Date</th><th>Against Bill</th><th className="num">Value</th><th className="num">VAT</th><th className="num">VDS</th>{issued && <th>Treasury Deposit</th>}</tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.voucher_id} className={ok(r) ? '' : 'text-slate-400'}>
                                    <td><input type="checkbox" disabled={!ok(r)} checked={sel.includes(r.voucher_id) && ok(r)}
                                        onChange={() => setSel((s) => (s.includes(r.voucher_id) ? s.filter((x) => x !== r.voucher_id) : [...s, r.voucher_id]))} /></td>
                                    <td><VLink r={r} />{r.status !== 'approved' && <span className="badge ml-1 bg-amber-100 text-amber-800">{r.status}</span>}</td>
                                    <td>{dmy(r.date)}</td><td>{r.bill_no ? `${r.bill_no} · ${dmy(r.bill_date)}` : 'On account'}</td>
                                    <td className="num">{r.bill_value === null ? '' : money(r.bill_value)}</td><td className="num">{r.bill_vat === null ? '' : money(r.bill_vat)}</td>
                                    <td className="num font-medium">{money(r.vds)}</td>
                                    {issued && <td>{r.deposit ? `${r.deposit.challan_no || r.deposit.number} · ${dmy(r.deposit.date)}` : <span className="text-rose-600">Deposit first (TR-6)</span>}
                                        {r.deposit && r.deposit.status !== 'approved' && <span className="badge ml-1 bg-amber-100 text-amber-800">{r.deposit.status}</span>}</td>}
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="6" className="px-3 py-2">Selected ({chosen.length})</td><td className="num px-3">{money(total)}</td>{issued && <td></td>}</tr></tfoot>
                    </table>
                )}
            </div>
            {issued && <p className="mt-2 text-xs text-slate-500">A deduction can be certified once its TR-6 challan is approved. Use the VDS Register to deposit pending deductions.</p>}
        </>
    );
}

/* ---------------- View / print Mushak-6.6 ---------------- */
export function VdsCertificateView() {
    const { id } = useParams();
    const { can } = useAuth();
    const toast = useToast();
    const [c, setC] = useState(null);
    const load = () => api.get(`/vds/certificates/${id}`).then((r) => setC(r.data));
    useEffect(() => { load(); }, [id]);
    if (!c) return <Spinner />;

    const cancel = async () => {
        if (!confirm('Cancel this certificate? Its deductions will show as not certified again.')) return;
        try { await api.post(`/vds/certificates/${id}/cancel`); toast('Cancelled'); load(); } catch (x) { toast(errorOf(x).message, 'error'); }
    };
    const issued = c.direction === 'issued';
    // issued: we are the withholding entity; received: the customer is
    const co = c.company, p = c.party;
    const entity = issued ? { name: co.name, address: c.branch?.address || co.address, bin: c.branch?.bin || co.bin } : { name: p.name, address: p.address, bin: p.bin };
    const supplier = issued ? { name: p.name, bin: p.bin } : { name: co.name, bin: c.branch?.bin || co.bin };
    const sum = (k) => c.lines.reduce((a, l) => a + Number(l[k] || 0), 0);

    return (
        <>
            <PageHeader title={`Mushak-6.6 ${c.number}`} subtitle={issued ? 'Issued to supplier' : 'Received from customer'}>
                <Link className="btn-light" to={`/vds/certificates/${issued ? 'issued' : 'received'}`}>List</Link>
                {c.status === 'active' && can('manager') && <button className="btn-danger" onClick={cancel}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            {c.status === 'cancelled' && <div className="no-print mb-3 rounded-md bg-rose-50 px-4 py-2 text-sm text-rose-700">This certificate is cancelled.</div>}
            <div className="overflow-x-auto rounded-lg shadow-sm">
                <div className="print-sheet portrait">
                    {c.status === 'cancelled' && <div className="mb-2 text-center text-xs font-semibold tracking-widest text-rose-600">CANCELLED</div>}
                    <div className="relative text-center">
                        <div className="absolute top-0 right-0 border-2 border-black px-2 py-0.5 font-bold">Mushak-6.6</div>
                        <div className="font-bold">GOVERNMENT OF THE PEOPLE'S REPUBLIC OF BANGLADESH</div>
                        <div className="font-bold">NATIONAL BOARD OF REVENUE</div>
                        <div className="font-bold">VDS Certificate</div>
                        <div className="text-xs font-semibold">[See clause (f) of sub-rule (1) of rule 40]</div>
                    </div>
                    <table className="mt-5 w-full text-sm">
                        <tbody>
                            <tr><td className="w-80 py-0.5">Name of Tax deduction entity at Source</td><td>: <b>{entity.name}</b></td></tr>
                            <tr><td className="py-0.5">Address of Tax deduction entity at Source</td><td>: {entity.address}</td></tr>
                            <tr><td className="py-0.5">BIN of Tax deduction entity at Source (if applicable)</td><td>: {entity.bin || '-'}</td></tr>
                            <tr><td className="pt-3">VDS Certificate No.</td><td className="pt-3">: <b>{c.number}</b><span className="float-right">VDS Date : <b>{dmy(c.date)}</b></span></td></tr>
                        </tbody>
                    </table>
                    <p className="my-3 text-[12px]">It is hereby certified that, in accordance with section 49 of the Value Added Tax and Supplementary Duty Act, 2012, tax has been deducted at source from the supplies subject to deduction at source. The deducted VAT has been credited to the Government fund through book transfer / treasury challan, a copy of which is attached (where applicable).</p>
                    <table className="grid-tbl text-[12px]">
                        <thead>
                            <tr><th rowSpan="2" className="w-10">Serial No</th><th colSpan="2">Supply</th><th colSpan="2">The Corresponding Tax Invoice</th>
                                <th rowSpan="2">Total Supply Value⁵ (BDT)</th><th rowSpan="2">VAT Amount⁵ (BDT)</th><th rowSpan="2">VAT Amount of Deduction at Source (BDT)</th>
                                {issued && <th rowSpan="2">Treasury Challan No &amp; Date</th>}</tr>
                            <tr><th>Name</th><th>BIN</th><th>Number</th><th>Date of Issue</th></tr>
                            <tr className="text-[10px]">{['(1)', '(2)', '(3)', '(4)', '(5)', '(6)', '(7)', '(8)', ...(issued ? ['(9)'] : [])].map((x) => <th key={x}>{x}</th>)}</tr>
                        </thead>
                        <tbody>
                            {c.lines.map((l) => (
                                <tr key={l.id}>
                                    <td className="text-center">{l.sl}</td><td>{supplier.name}</td><td>{supplier.bin}</td>
                                    <td>{l.bill_no || l.voucher?.number}</td><td>{dmy(l.bill_date || l.voucher?.date)}</td>
                                    <td className="text-right">{Number(l.bill_value) ? money(l.bill_value) : ''}</td>
                                    <td className="text-right">{Number(l.bill_vat) ? money(l.bill_vat) : ''}</td>
                                    <td className="text-right">{money(l.vds_amount)}</td>
                                    {issued && <td>{l.deposit ? `${l.deposit.challan_no || l.deposit.number}, ${dmy(l.deposit.date)}` : ''}</td>}
                                </tr>
                            ))}
                            <tr className="font-semibold"><td colSpan="5" className="text-right">Total :</td><td className="text-right">{money(sum('bill_value'))}</td>
                                <td className="text-right">{money(sum('bill_vat'))}</td><td className="text-right">{money(c.total_vds)}</td>{issued && <td></td>}</tr>
                        </tbody>
                    </table>
                    <div className="mt-2 text-sm">In words: {takaInWords(c.total_vds)}</div>
                    {c.note && <div className="mt-1 text-sm">Note: {c.note}</div>}
                    <div className="mt-10 text-[12px] leading-7">
                        <div>Authorized Person - {issued ? co.authorized_person : ''}</div>
                        <div>Designation : {issued ? co.authorized_designation : ''}</div>
                        <div>Signature :</div>
                        <div>Name : {issued ? co.authorized_person : ''}</div>
                        <div className="mt-2 w-72 border-t border-black pt-1 text-[10px]">⁵ Value with VAT and SD (if any).</div>
                    </div>
                </div>
            </div>
        </>
    );
}
