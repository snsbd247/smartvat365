import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { VTYPE_SLUG } from './voucherTypes';
import { dmy, money, qty, today } from '../lib/format';
import { NbrHead } from '../components/PrintParts';
import { DateRange, ExportBtn, Field, PageHeader, Spinner } from '../components/ui';

const monthStart = () => `${today().slice(0, 8)}01`;
const PrintBtn = () => <button className="btn-primary" onClick={() => window.print()}>Print</button>;

function useGet(url, params, ready = true) {
    const [data, setData] = useState(null);
    const [err, setErr] = useState('');
    const key = JSON.stringify(params);
    useEffect(() => {
        if (!ready) return;
        setData(null); setErr('');
        api.get(url, { params }).then((r) => setData(r.data)).catch((x) => setErr(errorOf(x).message));
    }, [url, key, ready]);
    return [data, err];
}

/* ---------------- Chak forms (Ka, Kha: rule 7; 1, 2: inputs and outputs) ---------------- */
const CHAK = {
    ka: { code: 'Chak-Ka', title: 'Statement of Goods/Services Transferred from the Central Unit to the Sales Unit', rule: '[See Rule 7]' },
    kha: { code: 'Chak-Kha', title: 'Statement of Supply of Goods/Services and Revenue from the Central Unit or Sales Unit', rule: '[See Rule 7]' },
    1: { code: 'Chak-1', title: 'Information on Purchase and Use of Inputs', name: 'Name of Input',
        cols: [['opening', 'Opening Balance'], ['import', 'Import'], ['registered', 'Local (Registered)'], ['unregistered', 'Local (Unregistered)'], ['total', 'Total'], ['used', 'Used in Production'], ['closing', 'Closing Balance']],
        other: 'Used in Production includes these issues other than production (disposal, return to owner, sale)' },
    2: { code: 'Chak-2', title: 'Information on Production and Supply', name: 'Name of Goods',
        cols: [['opening', 'Opening Balance'], ['production', 'Production'], ['total', 'Total'], ['local', 'Sale/Supply (Local)'], ['export', 'Sale/Supply (Export)'], ['supply', 'Total Sale'], ['closing', 'Closing Balance']],
        other: 'Besides the sale/supply above, these went out by disposal or use' },
};
const Nums = ({ n }) => <tr>{Array.from({ length: n }, (_, i) => <th key={i}>{i + 1}</th>)}</tr>;

function ChakUnits({ form, rows, c }) {
    const sum = (k) => rows.reduce((a, r) => a + (+r[k] || 0), 0);
    const me = <>{c.name},<br />BIN: {c.bin}</>;
    const at = (n, a) => <>{n}{a ? <><br />{a}</> : null}</>;
    const book = 'Number and date of issue of the goods/service transfer challan book issued from [the unit in whose favour the central registration is taken]';
    const R = 'text-right';
    const T = ['value', 'vat', 'sd', 'specific', 'tax'];
    return form === 'ka' ? (
        <table className="grid-tbl text-[10px]">
            <thead>
                <tr><th className="w-[11%]">Name and BIN of the centrally registered person</th><th className="w-[12%]">Name and address of the central unit sending the goods/services</th><th className="w-[12%]">Name and address of the unit receiving the goods/services</th>
                    <th className="w-[14%]">{book}</th><th className="w-[12%]">Goods/Service transfer challan form "Mushak-6.5" number and date</th><th>Description of the transferred goods or services (with specific brand name where applicable)</th>
                    <th className="w-[8%]">Quantity of goods or services transferred</th><th className="w-[9%]">Value excluding tax of the goods or services transferred</th><th className="w-[9%]">Amount of tax applicable on the goods or services transferred</th></tr>
                <Nums n={9} />
            </thead>
            <tbody>
                {rows.length === 0 && <tr><td colSpan="9" className="text-center">Nil</td></tr>}
                {rows.map((r, i) => (
                    <tr key={i}><td>{me}</td><td>{at(r.from_unit.name, r.from_unit.address)}</td><td>{at(r.to_unit.name, r.to_unit.address)}</td><td></td>
                        <td><Link className="no-underline" to={`/stock-transfers/${r.id}`}>{r.number}</Link>, {dmy(r.date)}</td><td>{r.item}</td>
                        <td className={R}>{qty(r.qty)} {r.unit}</td><td className={R}>{money(r.value)}</td><td className={R}>{money(r.tax)}</td></tr>
                ))}
                <tr className="font-bold"><td colSpan="6" className={R}>Total :</td><td className={R}>{qty(sum('qty'))}</td><td className={R}>{money(sum('value'))}</td><td className={R}>{money(sum('tax'))}</td></tr>
            </tbody>
        </table>
    ) : (
        <table className="grid-tbl text-[10px]">
            <thead>
                <tr><th rowSpan="2" className="w-[10%]">Name and BIN of the centrally registered person</th><th rowSpan="2" className="w-[10%]">Name and address of the central unit sending the goods/services</th><th rowSpan="2" className="w-[10%]">Name and address of the unit receiving the goods/services</th>
                    <th rowSpan="2" className="w-[11%]">{book}</th><th rowSpan="2" className="w-[9%]">Tax invoice form "Mushak-6.3" number and date</th><th rowSpan="2">Description of the supplied goods or services (with specific brand name where applicable)</th>
                    <th rowSpan="2" className="w-[7%]">Quantity of goods or services supplied</th><th rowSpan="2" className="w-[8%]">Value excluding tax of the goods or services supplied</th><th colSpan="4">Amount of tax applicable on the goods or services supplied</th></tr>
                <tr><th className="w-[7%]">VAT</th><th className="w-[6%]">SD</th><th className="w-[6%]">Specific Tax</th><th className="w-[7%]">Total</th></tr>
                <Nums n={12} />
            </thead>
            <tbody>
                {rows.length === 0 && <tr><td colSpan="12" className="text-center">Nil</td></tr>}
                {rows.map((r, i) => (
                    <tr key={i}><td>{me}</td><td>{at(r.unit_name, r.unit_address)}</td><td>{at(r.unit_name, r.unit_address)}</td><td></td>
                        <td><Link className="no-underline" to={`/vouchers/${VTYPE_SLUG[r.vtype]}/${r.voucher_id}`}>{r.number}</Link>, {dmy(r.date)}{r.vtype === 'CREDIT_NOTE' ? ' (Mushak-6.7)' : ''}</td><td>{r.item}</td>
                        <td className={R}>{qty(r.qty)} {r.unit}</td>{T.map((k) => <td key={k} className={R}>{money(r[k])}</td>)}</tr>
                ))}
                <tr className="font-bold"><td colSpan="6" className={R}>Total :</td><td className={R}>{qty(sum('qty'))}</td>{T.map((k) => <td key={k} className={R}>{money(sum(k))}</td>)}</tr>
            </tbody>
        </table>
    );
}

function ChakStock({ cfg, rows, c }) {
    const sum = (k, f) => rows.reduce((a, r) => a + r.cols[k][f], 0);
    const other = rows.filter((r) => Math.abs(r.other_qty) > 0.0005);
    return (
        <>
            <table className="grid-tbl book-tbl">
                <colgroup>{[3, 13, 4, ...cfg.cols.flatMap(() => [5, 6.4])].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
                <thead>
                    <tr><th rowSpan="2">Serial No</th><th rowSpan="2">{cfg.name}</th><th rowSpan="2">Unit</th>{cfg.cols.map(([k, h]) => <th key={k} colSpan="2">{h}</th>)}</tr>
                    <tr>{cfg.cols.map(([k]) => <Fragment key={k}><th>Quantity</th><th>Value (Taka)</th></Fragment>)}</tr>
                    <Nums n={17} />
                </thead>
                <tbody>
                    <tr><td colSpan="17" className="font-bold">{c.name}</td></tr>
                    {rows.length === 0 && <tr><td colSpan="17" className="text-center">Nil</td></tr>}
                    {rows.map((r, i) => (
                        <tr key={r.item_id}><td className="text-center">{i + 1}</td><td>{r.item}</td><td>{r.unit}</td>
                            {cfg.cols.map(([k]) => <Fragment key={k}><td className="text-right">{qty(r.cols[k].qty)}</td><td className="text-right">{money(r.cols[k].value)}</td></Fragment>)}</tr>
                    ))}
                    <tr className="font-bold"><td colSpan="3" className="text-right">Sub Total :</td>
                        {cfg.cols.map(([k]) => <Fragment key={k}><td className="text-right">{qty(sum(k, 'qty'))}</td><td className="text-right">{money(sum(k, 'value'))}</td></Fragment>)}</tr>
                </tbody>
            </table>
            {other.length > 0 && <div className="mt-2 text-[10px]">{cfg.other}: {other.map((r) => `${r.item} ${qty(r.other_qty)} ${r.unit || ''}`.trim()).join('; ')}.</div>}
        </>
    );
}

export function ChakForm() {
    const { form } = useParams();
    const cfg = CHAK[form];
    const units = form === 'ka' || form === 'kha';
    const { me } = useAuth();
    const c = me.company || {};
    const [p, setP] = useState({ from: monthStart(), to: today(), branch_id: '' });
    const [d, err] = useGet(`/reports/chak/${form}`, units ? p : { from: p.from, to: p.to }, !!cfg);
    if (!cfg) return <div className="card p-4">Unknown form.</div>;
    const ready = d && d.form === form;

    return (
        <>
            <PageHeader title={cfg.code} subtitle={cfg.title}>{ready && <><ExportBtn name={cfg.code.toLowerCase()} /><PrintBtn /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                {units && <Field label="Branch">
                    <select className="input" value={p.branch_id} onChange={(e) => setP({ ...p, branch_id: e.target.value })}>
                        <option value="">All branches</option>{(d?.branches || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                </Field>}
            </DateRange>
            {err ? <div className="text-rose-600">{err}</div> : !ready ? <Spinner /> : (
                <div className="overflow-x-auto"><div className="print-sheet nbr">
                    <div className="mb-3 text-center text-[12px] leading-5">
                        <div className="text-[13px]">{units ? `"${cfg.code}"` : cfg.code}</div>
                        <div className={`text-[13px] ${units ? 'font-bold' : ''}`}>{cfg.title}</div>
                        {cfg.rule && <div>{cfg.rule}</div>}
                        <div className="text-[13px] font-bold">{c.name}</div>
                        <div>{c.address}</div>
                        <div>BIN : {c.bin}</div>
                        <div>{units ? '' : 'Date : '}{dmy(d.from)} To {dmy(d.to)}</div>
                    </div>
                    {units ? <ChakUnits form={form} rows={d.rows} c={c} /> : <ChakStock cfg={cfg} rows={d.rows} c={c} />}
                </div></div>
            )}
        </>
    );
}

/* ---------------- Mushak-7.1 (rule 45): adjustment of the SD paid on imported inputs of exported goods ---------------- */
const monthsBefore = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setMonth(x.getMonth() - n); return x.toLocaleDateString('en-CA'); };

export function Mushak71() {
    const { me } = useAuth();
    const c = me.company || {};
    const [p, setP] = useState({ from: monthsBefore(today(), 6), to: today() });
    const [d, err] = useGet('/reports/mushak-7-1', p);
    const [f, setF] = useState({ date: today(), imports: [], exports: [], amount: '' });
    useEffect(() => { setF((x) => ({ ...x, imports: [], exports: [], amount: '' })); }, [p.from, p.to]);
    const toggle = (k, id) => setF((x) => ({ ...x, amount: k === 'imports' ? '' : x.amount, [k]: x[k].includes(id) ? x[k].filter((i) => i !== id) : [...x[k], id] }));
    const imports = (d?.imports || []).filter((v) => f.imports.includes(v.id));
    const exports = (d?.exports || []).filter((v) => f.exports.includes(v.id));
    const paid = imports.reduce((a, v) => a + v.sd, 0);
    const claim = f.amount === '' ? paid : Number(f.amount);
    const exportDates = exports.map((v) => v.bill_date).sort();
    const late = exportDates[0] && exportDates[0] < monthsBefore(f.date || today(), 6);
    const Pick = ({ k, title, none }) => (
        <div className="card p-3">
            <div className="mb-2 font-semibold">{title}</div>
            {(d?.[k] || []).length === 0 && <div className="text-sm text-slate-500">{none}</div>}
            {(d?.[k] || []).map((v) => (
                <label key={v.id} className="flex items-center gap-2 py-1 text-sm">
                    <input type="checkbox" checked={f[k].includes(v.id)} onChange={() => toggle(k, v.id)} />
                    <span>{v.bill_no} · {dmy(v.bill_date)} · {v.party_name}{k === 'imports' ? ` · SD ${money(v.sd)}` : ''}</span>
                </label>
            ))}
        </div>
    );
    const Goods = ({ bills, head, min }) => {
        const rows = bills.flatMap((v) => v.lines.map((l) => ({ ...l, bill: `${v.bill_no}, ${dmy(v.bill_date)}` })));
        return (
            <>
                <tr><th>{head} Number and Date</th><th>HS Code</th><th>Description of Goods</th><th>Quantity</th></tr>
                {rows.map((l) => <tr key={l.id}><td>{l.bill}</td><td>{l.hs_code}</td><td>{l.item}</td><td className="text-right">{qty(l.qty)} {l.unit}</td></tr>)}
                {Array.from({ length: Math.max(0, min - rows.length) }, (_, i) => <tr key={`b${i}`} className="h-6"><td></td><td></td><td></td><td></td></tr>)}
            </>
        );
    };
    const Cols = () => <colgroup>{[22, 14, 42, 22].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>;
    return (
        <>
            <PageHeader title="Mushak-7.1" subtitle="Application for adjustment of the supplementary duty paid on imported inputs of exported goods">{d && <PrintBtn />}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Application Date"><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
                <Field label="SD to be Adjusted (Tk)"><input type="number" min="0" step="0.01" className="input w-40" value={f.amount} placeholder={money(paid)} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            </DateRange>
            {err ? <div className="text-rose-600">{err}</div> : !d ? <Spinner /> : (<>
                <div className="no-print mb-4 grid gap-4 md:grid-cols-2">
                    {Pick({ k: 'imports', title: 'Imports with supplementary duty', none: 'No approved import with SD in these dates.' })}
                    {Pick({ k: 'exports', title: 'Exports', none: 'No approved export sale in these dates.' })}
                </div>
                {claim > paid + 0.005 && <div className="no-print mb-3 text-sm text-rose-600">The amount to be adjusted is more than the SD paid on the selected imports ({money(paid)}).</div>}
                {late && <div className="no-print mb-3 text-sm text-amber-700">An export is more than six months before the application date. Rule 45 then needs the approval of the divisional officer.</div>}
                <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
                    <NbrHead form="7.1" small title="Application for Adjustment of Supplementary Duty" sub="[See sub-rule (1) of Rule 45]" />
                    <div className="mt-6 mb-4 text-[12px] leading-6">
                        <div>Name of the applicant : {c.name}</div><div>BIN of the applicant : {c.bin}</div><div>Address of the applicant : {c.address}</div>
                        <div className="mt-2">Date of application : {dmy(f.date)}</div><div>Date of export of goods : {[...new Set(exportDates)].map(dmy).join(', ')}</div>
                    </div>
                    <table className="grid-tbl"><tbody>
                        <tr className="h-16"><td className="w-[37%] !text-center">Amount of supplementary duty to be adjusted (in Taka) :<div className="mt-1 font-bold">{imports.length ? money(claim) : ''}</div></td>
                            <td className="!text-center">Amount of supplementary duty paid at import stage on the exported goods (in Taka) :<div className="mt-1 font-bold">{imports.length ? money(paid) : ''}</div></td></tr>
                    </tbody></table>
                    <table className="grid-tbl !border-t-0"><Cols /><tbody>
                        <tr><td colSpan="4" style={{ borderTop: 0 }}>Description of imported goods :</td></tr>
                        {Goods({ bills: imports, head: 'Bill of Entry', min: 3 })}
                        <tr><td colSpan="2"><div className="leading-6">Import documents<br />Attachments</div></td><td colSpan="2"><div className="leading-6">1. Bill of entry with release order<br />2. Invoice and packing list certified by a customs officer<br />3. Bill of lading / airway bill / postal document</div></td></tr>
                    </tbody></table>
                    <table className="grid-tbl mt-5"><Cols /><tbody>
                        <tr><td colSpan="4">Description of exported goods :</td></tr>
                        {Goods({ bills: exports, head: 'Bill of Export', min: 4 })}
                        <tr><td colSpan="2"><div className="leading-6">Export documents<br />Attachments</div></td><td colSpan="2"><div className="leading-6">1. Bill of export;<br />2. Bill of lading or airway bill or truck receipt (where applicable); and<br />3. Proceeds Realization Certificate (PRC) of foreign exchange.</div></td></tr>
                    </tbody></table>
                    <div className="mt-5 break-inside-avoid border border-black p-2 text-[12px]">
                        <div>I declare that the information given in this application is complete, true and accurate in all respects.</div>
                        <div className="mt-5 flex justify-between leading-6"><div>Date : ..................</div>
                            <div className="w-64">Signature of the applicant<div>Name : {c.authorized_person}</div><div>Designation : {c.authorized_designation}</div></div></div>
                    </div>
                </div></div>
            </>)}
        </>
    );
}

/* ---------------- Mushak-10.1: tax refund application of a diplomatic / international organisation (blank, filled in by the applicant) ---------------- */
export function Mushak101() {
    const Part = ({ children, sub }) => <div className="mt-4 mb-1 text-center text-[13px]">{children}{sub && <div className="text-[12px]">{sub}</div>}</div>;
    const row = (k) => <tr key={k} className="h-7 [&>td]:!align-middle"><td className="w-[38%]">{k}</td><td className="w-6 text-center">:</td><td></td></tr>;
    return (
        <>
            <PageHeader title="Mushak-10.1" subtitle="Blank application form, filled in by the diplomatic mission or international organisation"><PrintBtn /></PageHeader>
            <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
                <NbrHead form="10.1" seal={false} boxed={false} small title={<span className="text-[13px] font-normal">Application for Tax Refund of Diplomatic or International Organisation</span>} sub="[See sub-rule (1) of Rule 55]" />
                <Part>Part-1 : Identity of the Applicant</Part>
                <table className="grid-tbl"><tbody>
                    {['(1) Name of the organisation', '(2) Business identification number (if any)', '(3) Name of the applicant', '(4) Designation of the applicant/authorised representative', '(5) Identity number of the applicant/authorised representative'].map(row)}
                </tbody></table>
                <Part sub="[Please fill in Part-3 before filling in this part]">Part-2 : Refund Claim</Part>
                <table className="grid-tbl"><tbody>
                    <tr className="h-10"><td className="w-[38%]">(1) VAT and supplementary duty actually paid<br />(sum total of Part-3)</td><td className="w-6 text-center">:</td><td></td></tr>
                    <tr><td>(2) Attachments (tick those applicable)</td><td className="text-center">:</td>
                        <td>
                            <div className="grid grid-cols-[28px_44px_1fr_120px] gap-y-2 p-2">
                                <span /><span /><span /><span className="text-center">Number of copies</span>
                                {[['a', 'VAT invoice (challan)'], ['b', 'Bill of entry'], ['c', 'Letter of authorisation'], ['d', 'Identity card']].map(([k, t]) => (
                                    <Fragment key={k}><span className="py-1">({k})</span><span className="border border-black" /><span className="border-y border-black px-2 py-1">{t}</span><span className="border border-black" /></Fragment>
                                ))}
                            </div>
                        </td></tr>
                </tbody></table>
                <Part>Part-3 : Details of the Refund Claim</Part>
                <table className="grid-tbl">
                    <thead><tr><th className="w-[6%]">Serial No</th><th className="w-[14%]">VAT Invoice/Bill of Entry No</th><th className="w-[10%]">Date</th><th className="w-[16%]">Supplier</th><th className="w-[13%]">BIN of the Supplier</th><th>Description of Supply</th><th className="w-[12%]">Value of Supply (Taka)</th><th className="w-[14%]">VAT and Supplementary Duty Paid (Taka)</th></tr></thead>
                    <tbody>
                        {Array.from({ length: 10 }, (_, i) => <tr key={i} className="h-6"><td className="text-center">{i + 1}</td>{Array.from({ length: 7 }, (__, j) => <td key={j}></td>)}</tr>)}
                        <tr className="h-6"><td colSpan="7" className="text-center">Total (carry this figure to serial 1 of Part-2)</td><td></td></tr>
                        <tr className="h-6"><td colSpan="8">In words :</td></tr>
                    </tbody>
                </table>
                <div className="break-inside-avoid">
                    <Part>Part-4 : Declaration</Part>
                    <table className="grid-tbl"><tbody>
                        <tr className="h-7"><td colSpan="3">I declare that the information given in this application is complete, true and accurate in all respects.</td></tr>
                        <tr className="h-6"><td className="w-[21%]">Name</td><td colSpan="2"></td></tr>
                        <tr className="h-6"><td>Designation</td><td className="w-[38%]"></td><td rowSpan="3"></td></tr>
                        <tr className="h-6"><td>Date</td><td></td></tr>
                        <tr className="h-6"><td>Mobile Number</td><td></td></tr>
                        <tr className="h-6"><td>Email</td><td></td><td className="text-center">Signature</td></tr>
                    </tbody></table>
                </div>
            </div></div>
        </>
    );
}
