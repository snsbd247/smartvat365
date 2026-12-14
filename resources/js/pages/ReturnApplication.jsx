import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, Modal, PageHeader, Spinner, StatusBadge } from '../components/ui';
import { NbrHead } from '../components/PrintParts';

/** Mushak-9.3 (late submission) and 9.4 (return correction) share these screens. */
export const RFORMS = {
    '9.3': {
        base: '/late-submissions', title: 'Late Submission of Return', print: 'APPLICATION FOR SUBMISSION OF RETURN AFTER THE DUE DATE',
        subtitle: 'Apply to the VAT office when the monthly return cannot be submitted by the 15th of the next month.',
    },
    '9.4': {
        base: '/return-corrections', title: 'Return Correction', print: 'APPLICATION FOR CORRECTION OF A SUBMITTED RETURN',
        subtitle: 'Apply to correct a submitted Mushak-9.1. After approval prepare the amended return on the VAT Return page.',
    },
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const period = (x) => `${MONTHS[x.period_month - 1]} ${x.period_year}`;
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return { period_year: d.getFullYear(), period_month: d.getMonth() + 1 }; };
const STATUS = { draft: 'Draft', submitted: 'Submitted', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' };

/* ---------------- List ---------------- */
export function ReturnAppList({ form }) {
    const F = RFORMS[form];
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [status, setStatus] = useState('');
    useEffect(() => { setRows(null); api.get('/return-applications', { params: { form, status } }).then((r) => setRows(r.data)); }, [form, status, me.year_id]);

    return (
        <>
            <PageHeader title={`${F.title} (Mushak-${form})`} subtitle={F.subtitle}>
                {rows?.length > 0 && <ExportBtn name={`mushak-${form}`} />}
                {can('operator') && <Link className="btn-primary" to={`${F.base}/new`}>+ New Application</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Status">
                    <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                        <option value="">All</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                </Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>No</th><th>Date</th><th>Tax Period</th><th>Due Date</th>{form === '9.3' ? <th>Proposed Date</th> : <th className="num">Corrections</th>}<th>Reason</th><th>Approval</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((x) => (
                                <tr key={x.id} className={x.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link to={`${F.base}/${x.id}`}>{x.number}</Link></td><td>{dmy(x.date)}</td><td>{period(x)}</td><td>{dmy(x.due_date)}</td>
                                    {form === '9.3' ? <td>{dmy(x.proposed_date)}</td> : <td className="num">{x.corrections?.length || 0}</td>}
                                    <td className="max-w-72 truncate">{x.reason}</td><td>{x.approval_no}{x.approval_date ? ` (${dmy(x.approval_date)})` : ''}</td><td><StatusBadge status={x.status} /></td>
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
const blankRow = () => ({ nature: '', note: '', existing: '', corrected: '', reason: '' });

export function ReturnAppForm({ form }) {
    const F = RFORMS[form];
    const { id } = useParams();
    const nav = useNavigate();
    const toast = useToast();
    const [h, setH] = useState(null);
    const [rows, setRows] = useState([blankRow()]);
    const [ret, setRet] = useState(null);      // 9.4: submitted return of the period
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!id) { setH({ ...prevMonth(), date: today(), proposed_date: '', reason: '', remarks: '' }); return; }
        api.get(`/return-applications/${id}`).then(({ data: x }) => {
            setH({ period_year: x.period_year, period_month: x.period_month, date: x.date, proposed_date: x.proposed_date || '', reason: x.reason, remarks: x.remarks || '' });
            if (x.corrections?.length) setRows(x.corrections.map((c) => ({ ...blankRow(), ...c })));
        });
    }, [id, form]);

    // 9.4: load the submitted return so "existing data" can be filled from its notes
    useEffect(() => {
        if (form !== '9.4' || !h) return;
        setRet(null);
        api.get('/return-applications/return-data', { params: { period_year: h.period_year, period_month: h.period_month } })
            .then((r) => setRet(r.data)).catch(() => setRet(false));
    }, [form, h?.period_year, h?.period_month]);
    if (!h) return <Spinner />;

    const setRow = (i, p) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
    const pickNote = (i, no) => {
        const n = ret?.notes?.find((x) => String(x.no) === String(no));
        setRow(i, { note: no, nature: rows[i].nature || (n ? `Note ${n.no}: ${n.label}` : ''), existing: n ? money(n.amount) + (n.sd ? ` / SD ${money(n.sd)}` : '') : rows[i].existing });
    };
    const due = (() => { const d = new Date(h.period_year, h.period_month, 15); return d.toLocaleDateString('en-CA'); })();

    const save = async () => {
        setBusy(true); setErrs({});
        try {
            const body = { ...h, form, corrections: form === '9.4' ? rows.filter((r) => r.nature || r.existing || r.corrected) : null };
            const { data } = id ? await api.put(`/return-applications/${id}`, body) : await api.post('/return-applications', body);
            toast(`${data.number} saved`); nav(`${F.base}/${data.id}`);
        } catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); } finally { setBusy(false); }
    };
    const years = Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - 6 + i);

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} ${F.title} (Mushak-${form})`}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
            </PageHeader>
            <div className="card mb-3 grid gap-3 p-4 md:grid-cols-4">
                <Field label="Tax period - month" required error={errs.period_month}>
                    <select className="input" value={h.period_month} onChange={(e) => setH({ ...h, period_month: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
                </Field>
                <Field label="Tax period - year" required error={errs.period_year}>
                    <select className="input" value={h.period_year} onChange={(e) => setH({ ...h, period_year: Number(e.target.value) })}>{years.map((y) => <option key={y}>{y}</option>)}</select>
                </Field>
                <Field label="Application date" required error={errs.date}><input type="date" className="input" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} /></Field>
                {form === '9.3'
                    ? <Field label={`Proposed submission date (due ${dmy(due)})`} required error={errs.proposed_date}><input type="date" className="input" value={h.proposed_date} onChange={(e) => setH({ ...h, proposed_date: e.target.value })} /></Field>
                    : <Field label="Return being corrected">
                        <div className="input bg-slate-50">{ret === null ? 'Loading…' : ret === false ? <span className="text-rose-600">No submitted return for this month</span>
                            : `Mushak-9.1 ${ret.return.revision ? `amended #${ret.return.revision}` : 'original'}, submitted ${dmy(ret.return.submission_date)}`}</div>
                    </Field>}
                <Field label={form === '9.3' ? 'Reason for late submission' : 'Reason for correction'} required error={errs.reason} className="md:col-span-4">
                    <textarea className="input" rows="2" value={h.reason} onChange={(e) => setH({ ...h, reason: e.target.value })} />
                </Field>
            </div>
            {form === '9.4' && (
                <>
                    {errs.corrections && <div className="mb-2 text-sm text-rose-600">{errs.corrections}</div>}
                    <div className="card overflow-x-auto">
                        <table className="tbl">
                            <thead><tr><th>#</th><th>Return note</th><th className="min-w-56">Nature of correction</th><th>Existing data</th><th>Corrected data</th><th className="min-w-56">Reason</th><th></th></tr></thead>
                            <tbody>
                                {rows.map((r, i) => (
                                    <tr key={i}>
                                        <td>{i + 1}</td>
                                        <td><select className="input w-28" value={r.note} onChange={(e) => pickNote(i, e.target.value)}>
                                            <option value="">-</option>{(ret?.notes || []).map((n) => <option key={n.no} value={n.no}>Note {n.no}</option>)}
                                        </select></td>
                                        <td><input className="input" value={r.nature} onChange={(e) => setRow(i, { nature: e.target.value })} />{errs[`corrections.${i}.nature`] && <div className="text-xs text-rose-600">Required</div>}</td>
                                        <td><input className="input w-36" value={r.existing} onChange={(e) => setRow(i, { existing: e.target.value })} />{errs[`corrections.${i}.existing`] && <div className="text-xs text-rose-600">Required</div>}</td>
                                        <td><input className="input w-36" value={r.corrected} onChange={(e) => setRow(i, { corrected: e.target.value })} />{errs[`corrections.${i}.corrected`] && <div className="text-xs text-rose-600">Required</div>}</td>
                                        <td><input className="input" value={r.reason} onChange={(e) => setRow(i, { reason: e.target.value })} /></td>
                                        <td>{rows.length > 1 && <button className="text-rose-600" onClick={() => setRows(rows.filter((_, k) => k !== i))}>✕</button>}</td>
                                    </tr>
                                ))}
                                <tr><td colSpan="7"><button className="btn-light" onClick={() => setRows([...rows, blankRow()])}>+ Add correction</button></td></tr>
                            </tbody>
                        </table>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">Picking a return note fills the existing amount from the submitted return.</p>
                </>
            )}
        </>
    );
}

/** One boxed character per cell, as the forms ask for the BIN and the dates. */
const Boxes = ({ v }) => <div className="my-1 flex">{v.split('').map((ch, i) => <span key={i} className={`h-6 w-6 border border-black pt-0.5 text-center ${i ? 'border-l-0' : ''}`}>{ch}</span>)}</div>;
const Decision = ({ x }) => (x.approval_date ? <div className="no-print mb-3 rounded-md bg-slate-100 px-4 py-2 text-sm">{x.status === 'rejected' ? 'Rejected' : 'Approved'} by the VAT office{x.approval_no ? `, ref ${x.approval_no}` : ''}, on {dmy(x.approval_date)}{x.remarks ? ` - ${x.remarks}` : ''}</div> : null);

/** Mushak-9.3 in the layout of the VAT and SD Rules, 2016. */
function Print93({ x, co }) {
    const H = ({ children, grey }) => <div className={`border border-black py-1 text-center text-[12px] font-bold ${grey ? 'border-y-0 bg-[#d9d9d9]' : 'mt-6 border-b-0 bg-[#fbd5b5]'}`}>{children}</div>;
    const row = (k, v) => <tr key={k} className="[&>td]:!py-1.5"><td className="w-[42%]"><b>{k}</b></td><td className="w-6 text-center"><b>:</b></td><td>{v}</td></tr>;
    return (
        <>
            <Decision x={x} />
            <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
                <NbrHead form="9.3" small title="Application for Late Submission of Return" sub="[See sub-rule (1) of Rule 48]" />
                <H>Part-1: Taxpayer's Information</H>
                <table className="grid-tbl"><tbody>{row('(1) Name of Taxpayer', co.name)}{row('(2) Business Identification Number (BIN)', <Boxes v={co.bin || ' '.repeat(9)} />)}</tbody></table>
                <H>Part-2: Return Submission Data</H>
                <table className="grid-tbl"><tbody>{row('(1) Tax Period (Month/Quarter / Year)', `${MONTHS[x.period_month - 1]} / ${x.period_year}`)}{row('(2) Date of Submission', <Boxes v={dmy(x.date)} />)}</tbody></table>
                <H>Part-3: Information on Late Submission</H>
                <table className="grid-tbl"><tbody>
                    <tr><td className="w-[45%]"><b>Proposed Date of Submission</b></td><td><Boxes v={dmy(x.proposed_date)} /></td></tr>
                    <tr className="h-16"><td><b>Reason for Late Submission</b></td><td className="whitespace-pre-line">{x.reason}</td></tr>
                </tbody></table>
                <H grey>Part-4: Declaration</H>
                <table className="grid-tbl"><tbody>
                    <tr><td colSpan="3"><div className="py-1">I declare that the information given in this application is complete, true and accurate in all respects.</div></td></tr>
                    <tr><td className="w-[33%]">Name</td><td colSpan="2">{co.authorized_person}</td></tr>
                    <tr><td>Designation</td><td className="w-[35%]">{co.authorized_designation}</td><td rowSpan="4"></td></tr>
                    <tr><td>Date</td><td>{dmy(x.date)}</td></tr>
                    <tr><td>Mobile Number</td><td>{co.phone}</td></tr>
                    <tr><td>Email</td><td>{co.email}</td></tr>
                    <tr><td colSpan="2" style={{ border: 0 }}></td><td className="text-center">Signature</td></tr>
                </tbody></table>
            </div></div>
        </>
    );
}

/** Mushak-9.4 in the NBR layout: taxpayer, return, corrections and declaration parts. */
function Print94({ x, co }) {
    const H = ({ children }) => <div className="mt-6 mb-3 text-center text-[12px] font-bold">{children}</div>;
    const info = (rows) => (
        <table className="grid-tbl"><tbody>{rows.map(([k, v]) => <tr key={k}><td className="w-[38%] pl-4">{k}</td><td className="w-8 text-center">:</td><td>{v}</td></tr>)}</tbody></table>
    );
    return (
        <>
            <Decision x={x} />
            <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
                <NbrHead form="9.4" upper small title="Application For Corrected Return" sub="[See Rule 49(2)]" />
                <H>Part - 1: TAXPAYER'S INFORMATION</H>
                {info([['1) Name of Taxpayer', co.name], ['2) BIN', co.bin]])}
                <H>Part - 2: RETURN SUBMISSION DATA</H>
                {info([['1) Tax Period', period(x)], ['2) Date of Submission', `${dmy(x.vat_return?.submission_date)}${x.vat_return?.revision ? ` (amended #${x.vat_return.revision})` : ''}`]])}
                <H>Part - 3: CORRECTED RETURN SUBMISSION INFORMATION</H>
                <table className="grid-tbl">
                    <thead><tr>{['Nature of Correction', 'Item No', 'Existing Data', 'Corrected Data', 'Reason For Correction'].map((h, i) => <th key={h}><b>{h}<br />({i + 1})</b></th>)}</tr></thead>
                    <tbody>
                        {(x.corrections || []).map((c, i) => (
                            <tr key={i}><td>{c.nature}</td><td className="text-center">{c.note}</td><td className="text-right">{c.existing}</td><td className="text-right">{c.corrected}</td><td>{c.reason || x.reason}</td></tr>
                        ))}
                    </tbody>
                </table>
                <H>Part - 4: DECLARATION</H>
                <table className="grid-tbl"><tbody>
                    <tr><td colSpan="3"><div className="py-2 pl-4 font-bold">I hereby declare that all information provided in this Return Form are complete, true &amp; accurate.</div></td></tr>
                    <tr><td className="w-[21%]">Name</td><td colSpan="2">{co.authorized_person}</td></tr>
                    <tr><td>Designation</td><td colSpan="2">{co.authorized_designation}</td></tr>
                    <tr><td>Date of Submission</td><td className="w-[34%]">{dmy(x.date)}</td><td rowSpan="3"></td></tr>
                    <tr><td>Mobile Number</td><td>{co.phone}</td></tr>
                    <tr><td>Email</td><td>{co.email}</td></tr>
                    <tr><td colSpan="2" style={{ border: 0 }}></td><td className="text-center">Signature</td></tr>
                </tbody></table>
            </div></div>
        </>
    );
}

/* ---------------- View + print ---------------- */
export function ReturnAppView({ form }) {
    const { id } = useParams();
    const { can } = useAuth();
    const toast = useToast();
    const [x, setX] = useState(null);
    const [ask, setAsk] = useState(null);
    const [errs, setErrs] = useState({});
    useEffect(() => { api.get(`/return-applications/${id}`).then((r) => setX(r.data)); }, [id]);
    if (!x) return <Spinner />;
    const F = RFORMS[x.form] || RFORMS[form];
    const co = x.company || {};
    const act = async (what, body) => {
        if (what === 'cancel' && !confirm('Cancel this application?')) return;
        try { const { data } = await api.post(`/return-applications/${id}/${what}`, body); setX(data); setAsk(null); toast('Done'); }
        catch (e) { const er = errorOf(e); setErrs(er.fields || {}); toast(er.message, 'error'); }
    };

    return (
        <>
            <PageHeader title={`Mushak-${x.form} ${x.number}`} subtitle={<StatusBadge status={x.status} />}>
                <Link className="btn-light" to={F.base}>List</Link>
                {x.status === 'draft' && can('operator') && <Link className="btn-light" to={`${F.base}/${id}/edit`}>Edit</Link>}
                {x.status === 'draft' && can('manager') && <button className="btn-primary" onClick={() => act('submit')}>Mark Submitted</button>}
                {x.status === 'submitted' && can('manager') && <button className="btn-primary" onClick={() => { setErrs({}); setAsk({ decision: 'approved', approval_no: '', approval_date: today(), remarks: '' }); }}>Record Decision</button>}
                {x.form === '9.4' && x.status === 'approved' && <Link className="btn-light" to="/vat-return">Prepare Amended Return</Link>}
                {!['approved', 'cancelled'].includes(x.status) && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            {x.form === '9.4' ? <Print94 x={x} co={co} /> : <Print93 x={x} co={co} />}
            {ask && (
                <Modal title="VAT office decision" onClose={() => setAsk(null)}>
                    <div className="grid gap-3">
                        <Field label="Decision">
                            <select className="input" value={ask.decision} onChange={(e) => setAsk({ ...ask, decision: e.target.value })}><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
                        </Field>
                        <Field label="Reference / approval no" required={ask.decision === 'approved'} error={errs.approval_no}><input className="input" value={ask.approval_no} onChange={(e) => setAsk({ ...ask, approval_no: e.target.value })} /></Field>
                        <Field label="Date" required error={errs.approval_date}><input type="date" className="input" value={ask.approval_date} onChange={(e) => setAsk({ ...ask, approval_date: e.target.value })} /></Field>
                        <Field label="Remarks"><input className="input" value={ask.remarks} onChange={(e) => setAsk({ ...ask, remarks: e.target.value })} /></Field>
                        <div className="flex justify-end gap-2"><button className="btn-light" onClick={() => setAsk(null)}>Close</button><button className="btn-primary" onClick={() => act('decide', ask)}>Save</button></div>
                    </div>
                </Modal>
            )}
        </>
    );
}
