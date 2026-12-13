import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { VTYPE_SLUG } from './voucherTypes';
import { dmy, money, qty, today } from '../lib/format';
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

function FormHead({ code, title, rule, children }) {
    return (
        <div className="relative mb-3 text-center">
            <div className="absolute top-0 right-0 rounded border border-black px-2 py-0.5 font-semibold">{code}</div>
            <div>Government of the People's Republic of Bangladesh, National Board of Revenue</div>
            <div className="px-28 text-lg font-bold">{title}</div>
            {rule && <div className="text-xs">{rule}</div>}
            {children}
        </div>
    );
}
const Sign = ({ label = 'Signature & Seal' }) => <div className="mt-10 flex justify-end"><div className="w-56 border-t border-black pt-1 text-center text-xs">{label}</div></div>;

/* ---------------- Chak forms: branch statements ---------------- */
const CHAK = {
    ka: { code: 'CHAK-KA', title: 'BRANCH-WISE STATEMENT OF SUPPLY', landscape: true },
    kha: { code: 'CHAK-KHA', title: 'BRANCH-WISE STATEMENT OF PURCHASE', landscape: true },
    1: { code: 'CHAK-1', title: 'BRANCH-WISE VAT SUMMARY', landscape: true },
    2: { code: 'CHAK-2', title: 'STATEMENT OF GOODS TRANSFERRED BETWEEN BRANCHES', landscape: false },
};

export function ChakForm() {
    const { form } = useParams();
    const cfg = CHAK[form];
    const { me } = useAuth();
    const c = me.company || {};
    const [p, setP] = useState({ from: monthStart(), to: today(), branch_id: '' });
    const [d, err] = useGet(`/reports/chak/${form}`, p, !!cfg);
    if (!cfg) return <div className="card p-4">Unknown form.</div>;
    const bName = (id) => d?.branches.find((b) => b.id === id)?.name || '';
    const rows = d?.rows || [];
    const sum = (k) => rows.reduce((a, r) => a + (+r[k] || 0), 0);
    const party = form === 'ka' ? 'Buyer' : 'Seller';

    let body = null;
    if (d && (form === 'ka' || form === 'kha')) {
        const groups = d.branches.filter((b) => rows.some((r) => r.branch_id === b.id));
        body = (
            <table className="grid-tbl">
                <thead>
                    <tr><th className="w-8">SL</th><th>Invoice / {form === 'ka' ? 'Note' : 'Challan / B/E'} No</th><th>Date</th><th>{party} Name</th><th>{party} BIN</th>
                        <th>Value (Tk)</th><th>SD (Tk)</th><th>VAT (Tk)</th>{form === 'kha' && <th>Input Tax Credit (Tk)</th>}<th>Total (Tk)</th></tr>
                </thead>
                <tbody>
                    {rows.length === 0 && <tr><td colSpan="10" className="text-center">Nil</td></tr>}
                    {groups.map((b) => {
                        const mine = rows.filter((r) => r.branch_id === b.id);
                        const s = (k) => mine.reduce((a, r) => a + r[k], 0);
                        return [
                            <tr key={`h${b.id}`}><td colSpan="10" className="font-semibold">Branch: {b.name}</td></tr>,
                            ...mine.map((r, i) => (
                                <tr key={r.voucher_id}>
                                    <td className="text-center">{i + 1}</td>
                                    <td><Link className="no-underline" to={`/vouchers/${VTYPE_SLUG[r.vtype]}/${r.voucher_id}`}>{r.invoice_no}</Link>{r.vtype.endsWith('NOTE') && <span className="text-[10px]"> ({r.vtype === 'CREDIT_NOTE' ? 'credit note' : 'debit note'})</span>}</td>
                                    <td>{dmy(r.date)}</td><td>{r.party_name}</td><td>{r.party_bin}</td>
                                    <td className="text-right">{money(r.value)}</td><td className="text-right">{money(r.sd)}</td><td className="text-right">{money(r.vat)}</td>
                                    {form === 'kha' && <td className="text-right">{money(r.rebate)}</td>}<td className="text-right">{money(r.total)}</td>
                                </tr>
                            )),
                            <tr key={`t${b.id}`} className="font-semibold"><td colSpan="5" className="text-right">Total {b.name}</td>
                                <td className="text-right">{money(s('value'))}</td><td className="text-right">{money(s('sd'))}</td><td className="text-right">{money(s('vat'))}</td>
                                {form === 'kha' && <td className="text-right">{money(s('rebate'))}</td>}<td className="text-right">{money(s('total'))}</td></tr>,
                        ];
                    })}
                    {groups.length > 1 && <tr className="font-semibold"><td colSpan="5" className="text-right">Grand Total</td>
                        <td className="text-right">{money(sum('value'))}</td><td className="text-right">{money(sum('sd'))}</td><td className="text-right">{money(sum('vat'))}</td>
                        {form === 'kha' && <td className="text-right">{money(sum('rebate'))}</td>}<td className="text-right">{money(sum('total'))}</td></tr>}
                </tbody>
            </table>
        );
    } else if (d && form === '1') {
        const K = [['sales_value', 'Supply Value'], ['output_sd', 'SD on Supply'], ['output_vat', 'Output VAT'], ['credit_note_vat', 'VAT on Credit Notes'],
            ['purchase_value', 'Purchase Value'], ['input_vat', 'Input Tax Credit'], ['debit_note_vat', 'Credit reversed by Debit Notes'], ['net_vat', 'Net VAT Payable']];
        body = (
            <table className="grid-tbl">
                <thead><tr><th className="w-8">SL</th><th>Branch</th>{K.map(([k, h]) => <th key={k}>{h} (Tk)</th>)}</tr>
                    <tr className="text-[10px]">{K.map((_, i) => i).concat([K.length, K.length + 1]).map((n) => <th key={n}>({n + 1})</th>)}</tr></thead>
                <tbody>
                    {rows.map((r, i) => <tr key={r.branch_id}><td className="text-center">{i + 1}</td><td>{r.branch}</td>{K.map(([k]) => <td key={k} className="text-right">{money(r[k])}</td>)}</tr>)}
                    <tr className="font-semibold"><td colSpan="2" className="text-right">Total</td>{K.map(([k]) => <td key={k} className="text-right">{money(sum(k))}</td>)}</tr>
                </tbody>
            </table>
        );
    } else if (d && form === '2') {
        body = (
            <table className="grid-tbl">
                <thead><tr><th className="w-8">SL</th><th>Challan No (6.5)</th><th>Date</th><th>From Branch / Location</th><th>To Branch / Location</th>{p.branch_id && <th>In / Out</th>}
                    <th>Quantity</th><th>Value (Tk)</th><th>Tax (Tk)</th></tr></thead>
                <tbody>
                    {rows.length === 0 && <tr><td colSpan="9" className="text-center">Nil</td></tr>}
                    {rows.map((r, i) => (
                        <tr key={r.id}><td className="text-center">{i + 1}</td><td><Link className="no-underline" to={`/stock-transfers/${r.id}`}>{r.number}</Link></td><td>{dmy(r.date)}</td>
                            <td>{r.from_branch} / {r.from_location}</td><td>{r.to_branch} / {r.to_location}</td>{p.branch_id && <td className="capitalize">{r.direction}</td>}
                            <td className="text-right">{qty(r.qty)}</td><td className="text-right">{money(r.value)}</td><td className="text-right">{money(r.tax)}</td></tr>
                    ))}
                    {rows.length > 0 && <tr className="font-semibold"><td colSpan={p.branch_id ? 6 : 5} className="text-right">Total</td>
                        <td className="text-right">{qty(sum('qty'))}</td><td className="text-right">{money(sum('value'))}</td><td className="text-right">{money(sum('tax'))}</td></tr>}
                </tbody>
            </table>
        );
    }

    return (
        <>
            <PageHeader title={`${cfg.code[0]}${cfg.code.slice(1).toLowerCase()}`} subtitle={cfg.title.charAt(0) + cfg.title.slice(1).toLowerCase()}>{d && <><ExportBtn name={cfg.code.toLowerCase()} /><PrintBtn /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Branch">
                    <select className="input" value={p.branch_id} onChange={(e) => setP({ ...p, branch_id: e.target.value })}>
                        <option value="">All branches</option>{(d?.branches || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                </Field>
            </DateRange>
            {err ? <div className="text-rose-600">{err}</div> : !d ? <Spinner /> : (
                <div className="overflow-x-auto"><div className={`print-sheet ${cfg.landscape ? '' : 'portrait'}`}>
                    <FormHead code={cfg.code} title={cfg.title}>
                        <div className="mt-2">Name of Registered Person: {c.name} · BIN: {c.bin}</div>
                        <div>Branch: {p.branch_id ? bName(+p.branch_id) : 'All branches'} · Period: {dmy(d.from)} to {dmy(d.to)}</div>
                    </FormHead>
                    {body}
                    <Sign />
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
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <FormHead code="MUSHAK-7.1" title="APPLICATION FOR ADJUSTMENT OF SUPPLEMENTARY DUTY" rule="[See section 62 and rule 45(1)]" />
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

/* ---------------- Mushak-10.1: tax refund application of a diplomatic / international organisation (blank, direct print) ---------------- */
export function Mushak101() {
    const blank = Array.from({ length: 12 });
    return (
        <>
            <PageHeader title="Mushak-10.1" subtitle="Blank application form, filled in by the diplomatic mission or international organisation"><PrintBtn /></PageHeader>
            <div className="overflow-x-auto"><div className="print-sheet portrait">
                <FormHead code="MUSHAK-10.1" title="APPLICATION FOR REFUND OF TAX BY A DIPLOMATIC MISSION OR INTERNATIONAL ORGANISATION" rule="[See section 71 and rule 55(1)]" />
                <div className="mb-3">To<br />The Commissioner,<br />Customs, Excise and VAT Commissionerate ............................................</div>
                <table className="grid-tbl mb-3">
                    <tbody>
                        {['Name of the diplomatic mission / international organisation', 'Address', 'Privilege / registration number issued by the Ministry of Foreign Affairs',
                            'Period for which refund is claimed', 'Bank name, branch and account number for the refund'].map((t) => (
                            <tr key={t}><td className="w-1/2">{t}</td><td>&nbsp;</td></tr>
                        ))}
                    </tbody>
                </table>
                <div className="mb-1 font-semibold">Particulars of purchases on which VAT / SD was paid</div>
                <table className="grid-tbl">
                    <thead><tr><th className="w-8">SL</th><th>Supplier Name</th><th>Supplier BIN</th><th>Tax Invoice (Mushak-6.3) No</th><th>Date</th><th>Description of Goods / Services</th><th>Value (Tk)</th><th>SD (Tk)</th><th>VAT (Tk)</th></tr>
                        <tr className="text-[10px]">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <th key={n}>({n})</th>)}</tr></thead>
                    <tbody>
                        {blank.map((_, i) => <tr key={i}><td className="text-center">{i + 1}</td>{Array.from({ length: 8 }).map((__, j) => <td key={j}>&nbsp;</td>)}</tr>)}
                        <tr className="font-semibold"><td colSpan="6" className="text-right">Total refund claimed</td><td></td><td></td><td></td></tr>
                    </tbody>
                </table>
                <p className="mt-3">Total amount of refund claimed (in words): ...................................................................................................</p>
                <p className="mt-2 text-justify">We declare that the goods and services shown above were purchased for the official use of the mission / organisation,
                    that the original tax invoices are attached, and that no refund of the same tax has been claimed before.</p>
                <div className="mt-10 grid grid-cols-2 gap-8 text-xs">
                    <div>Date: ....................<br />Attachments: original tax invoices (Mushak-6.3)</div>
                    <div className="text-center"><div className="border-t border-black pt-1">Signature and seal of the head of mission / authorised officer</div><div className="mt-1 text-left">Name:<br />Designation:</div></div>
                </div>
                <div className="mt-6 border-t border-dashed border-black pt-2 text-xs"><b>For official use:</b> Application received on ........................ · Refund allowed Tk ........................ · Signature of the officer ........................</div>
            </div></div>
        </>
    );
}
