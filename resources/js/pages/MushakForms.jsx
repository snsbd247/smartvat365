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

/* ---------------- Mushak-7.1: application for adjustment of supplementary duty ---------------- */
export function Mushak71() {
    const { me } = useAuth();
    const c = me.company || {};
    const [from, setFrom] = useState(monthStart());
    const [list] = useGet('/reports/sd-inputs', { from });
    const [id, setId] = useState('');
    const [v, setV] = useState(null);
    useEffect(() => { setId(''); }, [from]);
    useEffect(() => {
        setV(null);
        const x = list?.find((l) => String(l.id) === String(id));
        if (x) api.get(`/vouchers/${VTYPE_SLUG[x.vtype]}/${x.id}`).then((r) => setV(r.data));
    }, [id]);
    const lines = (v?.lines || []).filter((l) => +l.sd_amount > 0);
    const imp = v?.vtype === 'IMPORT';
    return (
        <>
            <PageHeader title="Mushak-7.1" subtitle="Application for adjustment of supplementary duty paid on inputs">{v && <PrintBtn />}</PageHeader>
            <div className="no-print card mb-4 flex flex-wrap items-end gap-3 p-3">
                <Field label="From Date"><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
                <Field label="Voucher No (purchase / import with SD)">
                    <select className="input min-w-72" value={id} onChange={(e) => setId(e.target.value)}>
                        <option value="">— select —</option>
                        {(list || []).map((l) => <option key={l.id} value={l.id}>{l.number} · {dmy(l.date)} · {l.party_name} · SD {money(l.total_sd)}</option>)}
                    </select>
                </Field>
                {list && list.length === 0 && <span className="text-sm text-slate-500">No approved purchase or import with SD from this date.</span>}
            </div>
            {id && !v && <Spinner />}
            {v && (
                <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
                    <NbrHead form="7.1" seal={false} small title="Application for Adjustment of Supplementary Duty" sub="[See section 62 and rule 45(1)]" />
                    <div className="mb-3">To<br />The Divisional Officer / Commissioner,<br />Customs, Excise and VAT ............................................</div>
                    <table className="grid-tbl mb-3">
                        <tbody>
                            <tr><td className="w-1/3">Name of the registered person</td><td>{c.name}</td></tr>
                            <tr><td>BIN</td><td>{c.bin}</td></tr>
                            <tr><td>Address</td><td>{c.address}</td></tr>
                            <tr><td>{imp ? 'Bill of Entry No and Date' : 'Supplier\'s Tax Invoice (Mushak-6.3) No and Date'}</td><td>{v.supplier_challan_no} · {dmy(v.supplier_challan_date || v.date)}</td></tr>
                            <tr><td>{imp ? 'Customs House / Exporter' : 'Supplier Name and BIN'}</td><td>{v.party_name}{v.party_bin ? ` · ${v.party_bin}` : ''}</td></tr>
                            <tr><td>Our purchase voucher</td><td>{v.number} · {dmy(v.date)}</td></tr>
                        </tbody>
                    </table>
                    <div className="mb-1 font-semibold">Particulars of inputs on which supplementary duty was paid</div>
                    <table className="grid-tbl">
                        <thead><tr><th className="w-8">SL</th><th>Description of Input</th><th>HS Code</th><th>Quantity</th><th>Value (Tk)</th><th>SD Rate %</th><th>SD Paid (Tk)</th><th>SD Claimed for Adjustment (Tk)</th></tr>
                            <tr className="text-[10px]">{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <th key={n}>({n})</th>)}</tr></thead>
                        <tbody>
                            {lines.map((l, i) => (
                                <tr key={l.id}><td className="text-center">{i + 1}</td><td>{l.item?.name}</td><td>{l.item?.hs_code}</td><td className="text-right">{qty(l.qty)} {l.item?.unit?.name}</td>
                                    <td className="text-right">{money(l.base_amount)}</td><td className="text-right">{+l.sd_rate}</td><td className="text-right">{money(l.sd_amount)}</td><td className="text-right">{money(l.sd_amount)}</td></tr>
                            ))}
                            <tr className="font-semibold"><td colSpan="6" className="text-right">Total</td><td className="text-right">{money(v.total_sd)}</td><td className="text-right">{money(v.total_sd)}</td></tr>
                        </tbody>
                    </table>
                    <p className="mt-3 text-justify">
                        The supplementary duty shown above was paid on inputs used in the production of goods on which supplementary duty is payable at the time of supply.
                        I request that it be allowed as an adjustment against the supplementary duty payable in the return for the tax period of ........................ .
                        I declare that the information given in this application is true and correct and that the same duty has not been adjusted or refunded before.
                    </p>
                    <div className="mt-10 grid grid-cols-2 gap-8 text-xs">
                        <div>Date: ....................</div>
                        <div className="text-center"><div className="border-t border-black pt-1">Signature of the authorised person</div><div className="mt-1 text-left">Name:<br />Designation:<br />NID / Mobile:</div></div>
                    </div>
                </div></div>
            )}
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
