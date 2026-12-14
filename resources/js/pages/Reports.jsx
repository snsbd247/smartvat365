import { Fragment, useEffect, useMemo, useState } from 'react';
import { NbrHead } from '../components/PrintParts';
import { Link, useParams } from 'react-router-dom';
import { VTYPE_SLUG } from './voucherTypes';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, monthStart, qty, today } from '../lib/format';
import { DateRange, Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner } from '../components/ui';

const SLUG = VTYPE_SLUG;

function useReport(url, params, ready = true) {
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

function PrintBtn() {
    return <button className="btn-primary" onClick={() => window.print()}>Print</button>;
}

export function StockSummary() {
    const [p, setP] = useState({ from: monthStart(), to: today(), location_id: '' });
    const [mode, setMode] = useState('group');
    const { me } = useAuth();
    const [rows] = useReport('/reports/stock-summary', p);
    const total = (rows || []).reduce((a, r) => a + r.value, 0);
    const groups = useMemo(() => {
        const m = new Map();
        (rows || []).forEach((r) => { const k = mode === 'group' ? r.group : ''; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
        return [...m.entries()];
    }, [rows, mode]);
    const loc = me.locations.find((l) => String(l.id) === String(p.location_id));
    return (
        <>
            <PageHeader title="Stock Summary"><ExportBtn name="stock-summary" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Location">
                    <select className="input" value={p.location_id} onChange={(e) => setP({ ...p, location_id: e.target.value })}>
                        <option value="">All locations</option>{me.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                </Field>
                <Field label="Show">
                    <div className="flex h-9 items-center gap-3 text-sm">
                        <label><input type="radio" checked={mode === 'group'} onChange={() => setMode('group')} /> Group-wise</label>
                        <label><input type="radio" checked={mode === 'item'} onChange={() => setMode('item')} /> Item-wise</label>
                    </div>
                </Field>
            </DateRange>
            {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <StatementHead title={`Stock Summary${loc ? ` - ${loc.name}` : ''}`} sub={`${dmy(p.from)} to ${dmy(p.to)}`} />
                    <table className="grid-tbl text-[11px]">
                        <thead><tr><th className="text-left">Particulars</th><th className="w-12">Unit</th><th className="w-20">Opening Qty</th><th className="w-20">Inward Qty</th>
                            <th className="w-20">Outward Qty</th><th className="w-20">Closing Qty</th><th className="w-20">Rate (in BDT)</th><th className="w-24">Value (in BDT)</th></tr></thead>
                        <tbody>
                            {groups.map(([g, rs]) => (
                                <Fragment key={g}>
                                    {g && <tr><td colSpan="8" className="font-bold">{g}</td></tr>}
                                    {rs.map((r) => (
                                        <tr key={r.id} className={r.closing < 0 ? 'bg-rose-50' : r.low ? 'bg-amber-50' : ''}>
                                            <td className={g ? 'pl-4' : ''}>{r.name}{r.code ? <span className="text-slate-500"> ({r.code})</span> : ''}</td><td className="text-center">{r.unit}</td>
                                            <td className="num">{qty(r.opening)}</td><td className="num">{qty(r.inward)}</td><td className="num">{qty(r.outward)}</td>
                                            <td className="num font-medium">{qty(r.closing)}</td><td className="num">{money(r.rate)}</td><td className="num">{money(r.value)}</td>
                                        </tr>
                                    ))}
                                    {g && <tr className="font-semibold"><td colSpan="7" className="pl-4">Total</td><td className="num">{money(rs.reduce((a, r) => a + r.value, 0))}</td></tr>}
                                </Fragment>
                            ))}
                            <tr className="font-bold"><td colSpan="7">Grand Total :</td><td className="num">{money(total)}</td></tr>
                        </tbody>
                    </table>
                    <p className="no-print mt-2 text-xs text-slate-500">Amber = at/below reorder level, red = negative stock. Value uses weighted average of opening and purchase cost.</p>
                </div></div>
            )}
        </>
    );
}

/** Stock movement: location, item, inward / outward quantity, rate and amount (as the reference layout). */
export function StockMovement() {
    const [p, setP] = useState({ from: monthStart(), to: today() });
    const [d] = useReport('/reports/stock-movement', p);
    return (
        <>
            <PageHeader title="Stock Movement"><ExportBtn name="stock-movement" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP} />
            {!d ? <Spinner /> : d.length === 0 ? <Empty /> : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <StatementHead title="Stock Movement Report" sub={`${dmy(p.from)} to ${dmy(p.to)}`} />
                    <table className="grid-tbl text-[11px]">
                        <thead><tr><th className="w-40 text-left">Godown Name</th><th className="text-left">Stock Status</th><th className="w-24">Quantity</th><th className="w-20">Rate (in BDT)</th><th className="w-28">Amount (in BDT)</th></tr></thead>
                        <tbody>
                            {d.map((l) => (
                                <Fragment key={l.location}>
                                    <tr><td colSpan="5" className="font-bold">{l.location}</td></tr>
                                    {l.items.map((i) => (
                                        <Fragment key={i.id}>
                                            <tr><td></td><td colSpan="4">{i.name} <span className="text-slate-500">({i.unit})</span></td></tr>
                                            {i.inward > 0 && <tr><td></td><td className="pl-6">Inward</td><td className="num">{qty(i.inward)}</td><td className="num">{money(i.rate)}</td><td className="num">{money(i.inward_value)}</td></tr>}
                                            {i.outward > 0 && <tr><td></td><td className="pl-6">Outward</td><td className="num">{qty(-i.outward)}</td><td className="num">{money(i.rate)}</td><td className="num">{money(-i.outward_value)}</td></tr>}
                                        </Fragment>
                                    ))}
                                </Fragment>
                            ))}
                        </tbody>
                    </table>
                    <p className="mt-2 text-[10px] text-slate-500">Rate is the weighted average cost of the item.</p>
                </div></div>
            )}
        </>
    );
}

/** Mushak-6.2.1: purchases and sales of a traded item in one register, the 26 columns of the government form. */
const W621 = [2, 4.4, 3.2, 4.6, 3.2, 4.6, 3.2, 4.6, 4.5, 4.4, 4.7, 4.6, 4.4, 3.8, 3.2, 4.6, 3.4, 4, 4.5, 4.4, 4.7, 4.6, 4.4, 3.2, 4.6, 4.4];
function Book621({ d }) {
    const V = 'Value (Excluding all type of taxes)';
    const ID = 'Registered /Enlisted/ National ID No';
    const nums = ['1', '2', '3', '4', '5', '6', '(7) =(3+5)', '(8) =(4+6)', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '(24) =(7)-(15)', '(25) =(8)-(16)', '26'];
    const t = { pq: 0, pv: 0, q: 0, v: 0, sd: 0, vat: 0 };
    const rows = d.rows.map((r, i) => {
        const buy = r.vtype === 'DEBIT_NOTE' || (r.qty > 0 && r.vtype !== 'CREDIT_NOTE');
        const sign = r.qty < 0 ? -1 : 1;
        const pv = r.in_book ? sign * r.value : r.move_value;
        if (buy) { t.pq += r.qty; t.pv += pv; } else {
            t.q -= r.qty;
            if (r.in_book) { t.v -= sign * r.value; t.sd -= sign * r.sd; t.vat -= sign * r.vat; }
        }
        const party = r.in_book ? [r.party_name, r.party_address, r.party_bin] : ['', '', ''];
        const doc = <Link className="no-underline" to={docLink(r)}>{buy ? r.challan_no : r.in_book ? r.number : r.challan_no}</Link>;
        const sale = !buy && r.in_book;
        return (
            <tr key={i}>
                <td className="text-center">{i + 1}</td><td className="nowrap">{dmy(r.date)}</td>
                <td className="text-right">{qty(r.open_qty)}</td><td className="text-right">{money(r.open_value)}</td>
                <td className="text-right">{buy ? qty(r.qty) : ''}</td><td className="text-right">{buy ? money(pv) : ''}</td>
                <td className="text-right">{qty(r.open_qty + (buy ? r.qty : 0))}</td><td className="text-right">{money(r.open_value + (buy ? r.move_value : 0))}</td>
                {[0, 1, 2].map((k) => <td key={`s${k}`}>{buy ? party[k] : ''}</td>)}
                <td>{buy ? doc : ''}</td><td className="nowrap">{buy ? dmy(r.challan_date) : ''}</td>
                <td>{buy ? '' : d.item.name}</td><td className="text-right">{buy ? '' : qty(-r.qty)}</td>
                <td className="text-right">{sale ? money(-sign * r.value) : ''}</td><td className="text-right">{sale ? money(-sign * r.sd) : ''}</td><td className="text-right">{sale ? money(-sign * r.vat) : ''}</td>
                {[0, 1, 2].map((k) => <td key={`b${k}`}>{buy ? '' : party[k]}</td>)}
                <td>{buy ? '' : doc}</td><td className="nowrap">{buy ? '' : dmy(r.date)}</td>
                <td className="text-right">{qty(r.balance)}</td><td className="text-right">{money(r.stock_value)}</td>
                <td>{moveName(r)}</td>
            </tr>
        );
    });
    return (
        <table className="grid-tbl book-tbl book26">
            <colgroup>{W621.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
            <thead>
                <tr><th rowSpan="2">SL No</th><th rowSpan="2">Date</th><th colSpan="2">Opening Balance of Saleable stock</th><th colSpan="2">Purchase</th><th colSpan="2">Total Stock</th><th colSpan="3">Seller Information</th>
                    <th colSpan="2">Purchase Challan/Goods Declaration details</th><th colSpan="5">Sold/Supplied goods description</th><th colSpan="3">Purchaser Information</th><th colSpan="2">Sales Invoice Details</th><th colSpan="2">Closing Balance of stock</th><th rowSpan="2">Comments</th></tr>
                <tr>{[1, 2, 3].map((k) => <Fragment key={k}><th>Quantity (Unit)</th><th>{V}</th></Fragment>)}
                    <th>Name</th><th>Address</th><th>{ID}</th><th>Number</th><th>Date</th>
                    <th>Des.</th><th>Quantity</th><th>Taxable Value (Excluding all type of taxes)</th><th>Supplementary Duty (If any)</th><th>VAT</th>
                    <th>Name</th><th>Address</th><th>{ID}</th><th>Number</th><th>Date</th><th>Quantity (Unit)</th><th>{V}</th></tr>
                <tr>{nums.map((x) => <th key={x}>{x}</th>)}</tr>
            </thead>
            <tbody>
                <tr><td colSpan="14">Item Name : {d.item.name}{d.item.hs_code ? ` · HS Code: ${d.item.hs_code}` : ''} · Unit: {d.item.unit?.name}</td>
                    <td colSpan="12" className="text-right">Opening Qty : {qty(d.opening_qty)} &nbsp; Opening Amount : {money(d.opening_value)}</td></tr>
                {rows}
                <tr className="font-semibold"><td colSpan="4" className="text-right">Sub Total :</td><td className="text-right">{qty(t.pq)}</td><td className="text-right">{money(t.pv)}</td><td colSpan="8"></td>
                    <td className="text-right">{qty(t.q)}</td><td className="text-right">{money(t.v)}</td><td className="text-right">{money(t.sd)}</td><td className="text-right">{money(t.vat)}</td><td colSpan="5"></td>
                    <td className="text-right">{qty(d.closing_qty)}</td><td className="text-right">{money(d.closing_value)}</td><td></td></tr>
            </tbody>
        </table>
    );
}

const MOVE = { SALES: 'Sales', PURCHASE: 'Purchase', IMPORT: 'Import', CREDIT_NOTE: 'Sales Return', DEBIT_NOTE: 'Purchase Return', DISPOSAL: 'Disposal / Damage', TRANSFER: 'Transfer', CONTRACT: 'Contract' };
const moveName = (r) => r.vtype === 'PRODUCTION' ? (r.qty > 0 ? 'Production' : 'Consumption') : MOVE[r.vtype] || r.vtype;
const docLink = (r) => r.vtype === 'CONTRACT' ? `/contract-challans/${r.voucher_id}` : r.vtype === 'DISPOSAL' ? `/disposals/${r.voucher_id}` : r.vtype === 'PRODUCTION' ? `/productions/${r.voucher_id}` : `/vouchers/${SLUG[r.vtype]}/${r.voucher_id}`;
const nz = (v, f = money) => (v ? f(v) : '');

/** Official Mushak-6.1: one row per movement; purchases fill cols 5-14, everything going out is "consumption" (17-18). */
function Book61Rows({ b, n0 }) {
    const P = ['PURCHASE', 'IMPORT', 'DEBIT_NOTE'];
    const t = { q: 0, v: 0, sd: 0, vat: 0, cq: 0, cv: 0 };
    const rows = b.rows.map((r, i) => {
        const buy = P.includes(r.vtype) || r.qty > 0;
        const sign = r.qty < 0 ? -1 : 1;
        const pq = buy ? r.qty : 0; const pv = buy ? (r.in_book ? sign * r.value : r.move_value) : 0;
        const cq = buy ? 0 : -r.qty; const cv = buy ? 0 : -r.move_value;
        t.q += pq; t.v += pv; t.cq += cq; t.cv += cv;
        if (r.in_book) { t.sd += sign * r.sd; t.vat += sign * r.vat; }
        const tq = r.open_qty + pq; const tv = r.open_value + (buy ? r.move_value : 0);
        return (
            <tr key={i}>
                <td className="text-center">{n0 + i + 1}</td><td className="nowrap">{dmy(r.date)}</td>
                <td className="text-right">{qty(r.open_qty)}</td><td className="text-right">{money(r.open_value)}</td>
                <td>{buy ? <Link className="no-underline" to={docLink(r)}>{r.challan_no}</Link> : ''}</td><td className="nowrap">{buy ? dmy(r.challan_date) : ''}</td>
                <td>{r.in_book ? r.party_name : ''}</td><td>{r.in_book ? r.party_address : ''}</td><td>{r.in_book ? r.party_bin || '' : ''}</td>
                <td>{buy ? b.item.name : ''}</td>
                <td className="text-right">{buy ? qty(pq) : ''}</td><td className="text-right">{buy ? money(pv) : ''}</td>
                <td className="text-right">{r.in_book ? money(sign * r.sd) : ''}</td><td className="text-right">{r.in_book ? money(sign * r.vat) : ''}</td>
                <td className="text-right">{qty(tq)}</td><td className="text-right">{money(tv)}</td>
                <td className="text-right">{buy ? '' : qty(cq)}</td><td className="text-right">{buy ? '' : money(cv)}</td>
                <td className="text-right">{qty(r.balance)}</td><td className="text-right">{money(r.stock_value)}</td>
                <td>{buy && r.in_book ? '' : <Link className="no-underline" to={docLink(r)}>{moveName(r)}</Link>}</td>
            </tr>
        );
    });
    return { rows, t };
}

/** Official Mushak-6.2: production / receipts fill cols 5-6, sales fill cols 9-18. */
function Book62Rows({ b, n0 }) {
    const S = ['SALES', 'CREDIT_NOTE'];
    const t = { pq: 0, pv: 0, q: 0, v: 0, sd: 0, vat: 0 };
    const rows = b.rows.map((r, i) => {
        const sale = S.includes(r.vtype) || r.qty < 0;
        const sign = r.qty > 0 ? -1 : 1;
        const pq = sale ? 0 : r.qty; const pv = sale ? 0 : r.move_value;
        const sq = sale ? -r.qty : 0;
        t.pq += pq; t.pv += pv; t.q += sq;
        if (r.in_book) { t.v += sign * r.value; t.sd += sign * r.sd; t.vat += sign * r.vat; }
        return (
            <tr key={i}>
                <td className="text-center">{n0 + i + 1}</td><td className="nowrap">{dmy(r.date)}</td>
                <td className="text-right">{qty(r.open_qty)}</td><td className="text-right">{money(r.open_value)}</td>
                <td className="text-right">{sale ? '' : qty(pq)}</td><td className="text-right">{sale ? '' : money(pv)}</td>
                <td className="text-right">{qty(r.open_qty + pq)}</td><td className="text-right">{money(r.open_value + pv)}</td>
                <td>{r.in_book ? r.party_name : ''}</td><td>{r.in_book ? r.party_address : ''}</td><td>{r.in_book ? r.party_bin || '' : ''}</td>
                <td>{sale ? <Link className="no-underline" to={docLink(r)}>{r.in_book ? r.number : r.challan_no}</Link> : ''}</td><td className="nowrap">{sale ? dmy(r.date) : ''}</td>
                <td>{sale ? b.item.name : ''}</td>
                <td className="text-right">{sale ? qty(sq) : ''}</td>
                <td className="text-right">{r.in_book ? money(sign * r.value) : ''}</td>
                <td className="text-right">{r.in_book ? money(sign * r.sd) : ''}</td><td className="text-right">{r.in_book ? money(sign * r.vat) : ''}</td>
                <td className="text-right">{qty(r.balance)}</td><td className="text-right">{money(r.stock_value)}</td>
                <td>{r.in_book && r.vtype === 'SALES' ? '' : <Link className="no-underline" to={docLink(r)}>{moveName(r)}</Link>}</td>
            </tr>
        );
    });
    return { rows, t };
}

function OfficialBook({ books, is61 }) {
    let n = 0;
    const G = { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 };
    const body = books.map((b) => {
        const { rows, t } = is61 ? Book61Rows({ b, n0: n }) : Book62Rows({ b, n0: n });
        n += b.rows.length;
        const vals = is61 ? [t.q, t.v, t.sd, t.vat, t.cq, t.cv] : [t.pq, t.pv, t.q, t.v, t.sd, t.vat];
        Object.keys(G).forEach((k, i) => { G[k] += vals[i]; });
        return (
            <tbody key={b.item.id}>
                <tr className="bg-slate-50 font-semibold print:bg-transparent">
                    <td colSpan="11">Item Name : {b.item.name} {b.item.hs_code ? `· HS Code: ${b.item.hs_code}` : ''} · Unit: {b.item.unit?.name}</td>
                    <td colSpan="10" className="text-right">Opening Qty : {qty(b.opening_qty)} &nbsp; Opening Amount : {money(b.opening_value)}</td>
                </tr>
                {rows}
                <SubTotal is61={is61} label="Sub Total :" v={vals} />
            </tbody>
        );
    });
    return (
        <table className="grid-tbl book-tbl">
            <BookCols is61={is61} />
            <BookHead is61={is61} />
            {body}
            {books.length > 1 && <tbody><SubTotal is61={is61} label="Grand Total :" v={Object.values(G)} /></tbody>}
        </table>
    );
}

function SubTotal({ is61, label, v }) {
    const [a, b, c, d, e, f] = v;
    return is61 ? (
        <tr className="font-semibold"><td colSpan="10" className="text-right">{label}</td>
            <td className="text-right">{qty(a)}</td><td className="text-right">{money(b)}</td><td className="text-right">{money(c)}</td><td className="text-right">{money(d)}</td>
            <td colSpan="2"></td><td className="text-right">{qty(e)}</td><td className="text-right">{money(f)}</td><td colSpan="3"></td></tr>
    ) : (
        <tr className="font-semibold"><td colSpan="4" className="text-right">{label}</td>
            <td className="text-right">{qty(a)}</td><td className="text-right">{money(b)}</td><td colSpan="8"></td>
            <td className="text-right">{qty(c)}</td><td className="text-right">{money(d)}</td><td className="text-right">{money(e)}</td><td className="text-right">{money(f)}</td><td colSpan="3"></td></tr>
    );
}

/** Column widths (in % of the sheet) so 21 columns fit A4 landscape. */
function BookCols({ is61 }) {
    const w = is61 ? [2.2, 5.2, 4, 6, 6.5, 5.2, 6, 6, 5.5, 5, 4, 6, 4.2, 5, 4, 6, 4, 6, 4, 6, 3.6]
        : [2.2, 5.2, 4, 6, 4, 6, 4, 6, 6, 6, 5.5, 6.5, 5.2, 5, 4, 6, 4.2, 5, 4, 6, 3.6];
    return <colgroup>{w.map((x, i) => <col key={i} style={{ width: `${x}%` }} />)}</colgroup>;
}

function BookHead({ is61 }) {
    const nums = is61
        ? ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15=(3+11)', '16=(4+12)', '17', '18', '19=(15-17)', '20=(16-18)', '21']
        : ['1', '2', '3', '4', '5', '6', '7=(3+5)', '8=(4+6)', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19=(7-15)', '20=(8-16)', '21'];
    const V = 'Value (Excluding all type of taxes)';
    const ID = 'Registered /Enlisted/ National ID No.';
    return is61 ? (
        <thead>
            <tr><th rowSpan="3">SL No</th><th rowSpan="3">Date</th><th colSpan="2">Opening Balance of Input Stock</th><th colSpan="14">Purchased Stock</th><th colSpan="2">Closing Balance of Stock</th><th rowSpan="3">Comm.</th></tr>
            <tr><th rowSpan="2">Quantity (Unit)</th><th rowSpan="2">{V}</th><th rowSpan="2">Challan No/Goods Declaration No.</th><th rowSpan="2">Date</th><th colSpan="3">Seller/Supplier</th>
                <th rowSpan="2">Des.</th><th rowSpan="2">Quantity</th><th rowSpan="2">{V}</th><th rowSpan="2">Supplementary Duty (If applicable)</th><th rowSpan="2">VAT</th>
                <th colSpan="2">Total Stock quantity</th><th colSpan="2">Stock Consumption for production/process</th><th rowSpan="2">Quantity (Unit)</th><th rowSpan="2">{V}</th></tr>
            <tr><th>Name</th><th>Address</th><th>{ID}</th><th>Quantity (Unit)</th><th>{V}</th><th>Quantity (Unit)</th><th>{V}</th></tr>
            <tr>{nums.map((x) => <th key={x}>{x}</th>)}</tr>
        </thead>
    ) : (
        <thead>
            <tr><th colSpan="21"><b>Goods/Service Sales</b></th></tr>
            <tr><th rowSpan="2">SL No</th><th rowSpan="2">Date</th><th colSpan="2">Opening stock of Goods/Services</th><th colSpan="2">Production</th><th colSpan="2">Total Produced Goods/Services</th>
                <th colSpan="3">Buyer/Supply Recipient</th><th colSpan="2">Challan Details</th><th colSpan="5">Sold/Supplied Goods Description</th><th colSpan="2">Closing Balance of Goods/Services</th><th rowSpan="2">Comments</th></tr>
            <tr>{[1, 2, 3].map((k) => <Fragment key={k}><th>Quantity (Unit)</th><th>{V}</th></Fragment>)}
                <th>Name</th><th>Address</th><th>{ID}</th><th>Number</th><th>Date</th>
                <th>Des.</th><th>Quantity</th><th>Taxable Value</th><th>Supplementary Duty (If applicable)</th><th>VAT</th><th>Quantity (Unit)</th><th>{V}</th></tr>
            <tr>{nums.map((x) => <th key={x}>{x}</th>)}</tr>
        </thead>
    );
}

/** Mushak-6.1 (purchase register), Mushak-6.2 (sales register) and Mushak-6.2.1 — all items or one item */
export function MushakBook() {
    const { form } = useParams();
    const is61 = form === '6.1';
    const is621 = form === '6.2.1';
    const { me } = useAuth();
    const [items, setItems] = useState([]);
    const [p, setP] = useState({ from: monthStart(), to: today(), item_id: '' });
    useEffect(() => { api.get('/lookups').then((r) => setItems(r.data.items)); }, []);
    const [d, err] = useReport(`/reports/mushak/${form}`, p, !is621 || !!p.item_id);
    const opts = useMemo(() => [...(is621 ? [] : [{ value: '', label: 'All items' }]),
        ...items.filter((i) => i.item_type !== 'service').map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code }))], [items, is621]);
    const c = me.company;
    const books = d ? (d.all ? d.books : [d]) : [];
    const title = is621 ? 'Purchase, Sales Accounts Book' : is61 ? 'Purchase Register' : 'Sales Register';

    return (
        <>
            <PageHeader title={`Mushak-${form} ${title}`}>{d && <><ExportBtn name={`mushak-${form}`} /><PrintBtn /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Item" className="w-80"><SearchSelect options={opts} value={p.item_id} onChange={(v) => setP({ ...p, item_id: v || '' })} placeholder={is621 ? 'Select...' : 'All items'} /></Field>
            </DateRange>
            {is621 && !p.item_id ? <Empty text="Select an item" /> : err ? <div className="text-rose-600">{err}</div> : !d ? <Spinner /> : (
                <div className="overflow-x-auto"><div className="print-sheet nbr">
                    <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-end gap-4">
                        <div className="text-[12px] leading-snug">
                            <div className="text-[13px] font-bold">{c.name}</div>
                            <div className="max-w-[260px]">{c.address}</div>
                            <div>BIN : {c.bin}</div>
                            {!is621 && <div>Date : {dmy(p.from)} To {dmy(p.to)}</div>}
                        </div>
                        <div className="text-center leading-snug">
                            <div className="text-[16px] font-bold">Government of the People's Republic of Bangladesh</div>
                            <div className="text-[16px] font-bold">National Board of Revenue</div>
                            <div className="mt-1 text-[13px] font-bold">{title}</div>
                            <div className={`text-[12px] ${is621 ? 'font-bold' : ''}`}>Applicable for the registered / listed person involved in {is621 ? 'trading' : 'product / service processing'}</div>
                            <div className={`text-[12px] ${is621 ? 'font-bold' : ''}`}>[{is621 ? 'See Clauses (a) and (b) of Sub-Rule (1) of Rule 40 and Clause (c) of Rule 41' : is61 ? 'See Clause (a) of Sub-Rule (1) of Rule 40 and Clause (a) of Rule 41' : 'See Clause (b) of Sub-Rule (1) of Rule 40 and Clause (b) of Rule 41'}]</div>
                            {is61 && <div className="mt-1 text-[10px] font-bold">Goods/Services input Purchase</div>}
                            {is621 && <div className="mt-1 text-[12px]">Date : {dmy(p.from)} To {dmy(p.to)}</div>}
                        </div>
                        <div className="self-center text-right"><span className="inline-block border border-black px-3 py-1 text-[14px] font-bold">MUSHAK-{form}</span></div>
                    </div>
                    {is621 ? <Book621 d={d} /> : books.length === 0 ? <Empty text="No movement in this period" /> : <OfficialBook books={books} is61={is61} />}
                    <div className="mt-2 flex justify-between text-[10px] text-slate-500"><span>Printed from SmartVAT365</span><span>Report date: {dmy(today())}</span></div>
                </div></div>
            )}
        </>
    );
}

export function VatSummary() {
    const [p, setP] = useState({ from: monthStart(), to: today() });
    const [d] = useReport('/reports/vat-summary', p);
    const Row = ({ label, v, bold }) => <tr className={bold ? 'font-semibold' : ''}><td>{label}</td><td className="num">{money(v)}</td></tr>;
    return (
        <>
            <PageHeader title="VAT Summary (Mushak-9.1 working)" subtitle="Quick summary — file the return from VAT Return (Mushak-9.1)"><ExportBtn name="vat-summary" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP} />
            {!d ? <Spinner /> : (
                <div className="grid gap-4 lg:grid-cols-2">
                    <div className="card overflow-x-auto">
                        <div className="border-b px-4 py-3 font-semibold">Supply – Output tax (Part 3)</div>
                        <table className="tbl"><thead><tr><th>VAT rate</th><th className="num">Value</th><th className="num">SD</th><th className="num">VAT</th></tr></thead>
                            <tbody>{d.sales_by_rate.map((r, i) => <tr key={i}><td>{Number(r.rate) === 0 ? 'Zero rated / exempt' : `${Number(r.rate)}%`}</td><td className="num">{money(r.value)}</td><td className="num">{money(r.sd)}</td><td className="num">{money(r.vat)}</td></tr>)}
                                {d.sales_by_rate.length === 0 && <tr><td colSpan="4" className="text-center text-slate-400">No sales</td></tr>}</tbody></table>
                    </div>
                    <div className="card overflow-x-auto">
                        <div className="border-b px-4 py-3 font-semibold">Purchase – Input tax (Part 4)</div>
                        <table className="tbl"><thead><tr><th>VAT rate</th><th>Rebate</th><th className="num">Value</th><th className="num">VAT</th><th className="num">Rebate</th></tr></thead>
                            <tbody>{d.purchase_by_rate.map((r, i) => <tr key={i}><td>{Number(r.rate)}%</td><td>{r.rebatable ? 'Yes' : 'No'}</td><td className="num">{money(r.value)}</td><td className="num">{money(r.vat)}</td><td className="num">{money(r.rebate)}</td></tr>)}
                                {d.purchase_by_rate.length === 0 && <tr><td colSpan="5" className="text-center text-slate-400">No purchases</td></tr>}</tbody></table>
                    </div>
                    <div className="card lg:col-span-2">
                        <div className="border-b px-4 py-3 font-semibold">Net tax calculation (Part 7)</div>
                        <table className="tbl"><tbody>
                            <Row label="Output VAT on supplies" v={d.calc.output_vat} />
                            <Row label="Less: Input VAT (rebate)" v={-d.calc.input_vat} />
                            <Row label={`Increasing adjustment – debit notes (${d.debit_notes.n})`} v={d.calc.increasing_adjustment} />
                            <Row label={`Decreasing adjustment – credit notes (${d.credit_notes.n})`} v={-d.calc.decreasing_adjustment} />
                            <Row label="Net VAT payable" v={d.calc.net_vat_payable} bold />
                            <Row label="SD payable" v={d.calc.sd_payable} bold />
                            <Row label="Total payable to treasury" v={d.calc.total_payable} bold />
                        </tbody></table>
                    </div>
                </div>
            )}
            <p className="no-print mt-3 text-xs text-slate-500">Working figures from vouchers in this period. VDS, treasury deposits and previous-period balance come in the next phase.</p>
        </>
    );
}

export function LedgerStatement() {
    const [ledgers, setLedgers] = useState([]);
    const [p, setP] = useState({ from: monthStart(), to: today(), ledger_id: +new URLSearchParams(location.search).get('ledger_id') || '' });
    useEffect(() => { api.get('/lookups').then((r) => setLedgers(r.data.ledgers)); }, []);
    const [d] = useReport('/reports/ledger', p, !!p.ledger_id);
    const dc = (v) => `${money(Math.abs(v))} ${v >= 0 ? 'Dr' : 'Cr'}`;
    return (
        <>
            <PageHeader title="Ledger Statement">{d && <><ExportBtn name={`ledger-${d.ledger?.name || ""}`} /><PrintBtn /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Ledger" className="w-80"><SearchSelect options={ledgers.map((l) => ({ value: l.id, label: l.name, sub: l.kind }))} value={p.ledger_id} onChange={(v) => setP({ ...p, ledger_id: v })} /></Field>
            </DateRange>
            {!p.ledger_id ? <Empty text="Select a ledger" /> : !d ? <Spinner /> : (
                <div className="card overflow-x-auto">
                    <div className="border-b px-4 py-3"><b>{d.ledger.name}</b> <span className="text-sm text-slate-500">({d.ledger.group.name}) · {dmy(p.from)} – {dmy(p.to)}</span></div>
                    <table className="tbl">
                        <thead><tr><th>Date</th><th>Voucher</th><th>Particulars</th><th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th></tr></thead>
                        <tbody>
                            <tr className="font-medium"><td>{dmy(p.from)}</td><td colSpan="4">Opening balance</td><td className="num">{dc(d.opening)}</td></tr>
                            {d.rows.map((r, i) => (
                                <tr key={i}><td>{dmy(r.date)}</td>
                                    <td><Link className="text-brand-600 hover:underline" to={`/vouchers/${SLUG[r.vtype]}/${r.voucher_id}`}>{r.number}</Link></td>
                                    <td>{r.particulars}</td><td className="num">{r.debit ? money(r.debit) : ''}</td><td className="num">{r.credit ? money(r.credit) : ''}</td><td className="num">{dc(r.balance)}</td></tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="3" className="px-3 py-2">Closing balance</td>
                            <td className="num px-3">{money(d.rows.reduce((a, r) => a + r.debit, 0))}</td><td className="num px-3">{money(d.rows.reduce((a, r) => a + r.credit, 0))}</td>
                            <td className="num px-3">{dc(d.closing)}</td></tr></tfoot>
                    </table>
                </div>
            )}
        </>
    );
}

const drcr = (v) => (Math.abs(v) < 0.005 ? '0.00' : `${money(Math.abs(v))} ${v > 0 ? 'Dr' : 'Cr'}`);
const blank = (v) => (v ? money(v) : '0.00');

/** Trial balance / group summary: opening, transaction and closing columns, group-wise or ledger-wise (as the reference layout). */
export function TrialBalance({ summary = false }) {
    const { me } = useAuth();
    const fy = fyOf(me);
    const [p, setP] = useState({ from: fy.start, to: today() < fy.end ? today() : fy.end });
    const [mode, setMode] = useState('group');
    const [d] = useReport('/reports/trial-balance', p);
    const diff = d ? Math.round((d.total_debit - d.total_credit) * 100) / 100 : 0;
    const tot = (rs) => ({ opening: rs.reduce((a, r) => a + r.opening, 0), period_debit: rs.reduce((a, r) => a + r.period_debit, 0),
        period_credit: rs.reduce((a, r) => a + r.period_credit, 0), debit: rs.reduce((a, r) => a + r.debit, 0), credit: rs.reduce((a, r) => a + r.credit, 0) });
    const net = (t) => { const c = t.debit - t.credit; return { ...t, debit: c > 0 ? c : 0, credit: c < 0 ? -c : 0 }; };
    const cells = (t) => <><td className="num">{drcr(t.opening)}</td><td className="num">{blank(t.period_debit)}</td><td className="num">{blank(t.period_credit)}</td>
        <td className="num">{blank(t.debit)}</td><td className="num">{blank(t.credit)}</td></>;
    const groups = useMemo(() => {
        const m = new Map();
        (d?.rows || []).forEach((r) => { if (!m.has(r.root)) m.set(r.root, []); m.get(r.root).push(r); });
        return [...m.entries()];
    }, [d]);
    // group summary: closing per sub-group (net, as one figure) under each top-level group
    const subRows = (rs) => {
        const m = new Map();
        rs.forEach((r) => { const k = r.group; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
        return [...m.entries()].map(([name, x]) => {
            const t = tot(x); const c = t.debit - t.credit;
            return { id: name, name, ...t, debit: c > 0 ? c : 0, credit: c < 0 ? -c : 0 };
        });
    };
    const title = summary ? 'Group Summary' : 'Trial Balance';
    return (
        <>
            <PageHeader title={title}><ExportBtn name={summary ? 'group-summary' : 'trial-balance'} /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Show">
                    <div className="flex h-9 items-center gap-3 text-sm">
                        <label><input type="radio" checked={mode === 'group'} onChange={() => setMode('group')} /> Group-wise</label>
                        <label><input type="radio" checked={mode === 'ledger'} onChange={() => setMode('ledger')} /> Ledger-wise</label>
                    </div>
                </Field>
            </DateRange>
            {!d ? <Spinner /> : d.rows.length === 0 ? <Empty /> : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <StatementHead title={`${title} (${mode === 'group' ? 'Groupwise' : 'Ledgerwise'})`} sub={`${dmy(d.from)} to ${dmy(d.to)}`} />
                    <table className="grid-tbl text-[11px]">
                        <thead>
                            <tr><th rowSpan="2" className="text-left">Particulars</th><th rowSpan="2" className="w-28">Opening Balance</th>
                                <th colSpan="2">Transaction Details</th><th colSpan="2">Closing</th></tr>
                            <tr><th className="w-24">Debit (in BDT)</th><th className="w-24">Credit (in BDT)</th><th className="w-24">Debit (in BDT)</th><th className="w-24">Credit (in BDT)</th></tr>
                        </thead>
                        <tbody>
                            {mode === 'ledger' ? d.rows.map((r) => (
                                <tr key={r.id}><td><Link className="hover:underline" to={`/reports/ledger?ledger_id=${r.id}`}>{r.name}</Link></td>{cells(r)}</tr>
                            )) : groups.map(([g, rs]) => (
                                <Fragment key={g}>
                                    <tr><td colSpan="6" className="font-bold">{g}</td></tr>
                                    {(summary ? subRows(rs) : rs).map((r) => (
                                        <tr key={r.id}><td className="pl-4">{summary ? r.name : <Link className="hover:underline" to={`/reports/ledger?ledger_id=${r.id}`}>{r.name}</Link>}</td>{cells(r)}</tr>
                                    ))}
                                    <tr className="font-semibold"><td className="pl-4">Total</td>{cells(net(tot(rs)))}</tr>
                                </Fragment>
                            ))}
                            <tr className="font-bold"><td>Grand Total :</td>{cells(tot(d.rows))}</tr>
                        </tbody>
                    </table>
                    {diff !== 0 && <div className="no-print mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">Difference {money(diff)}: opening balances are not balanced yet (enter capital / opening stock ledgers so debits equal credits).</div>}
                </div></div>
            )}
        </>
    );
}

export function GroupSummary() {
    return <TrialBalance summary />;
}

/** Two-sided (horizontal) statement: each side is a list of { label, amount, lines?: [{ name, amount }] }. */
function TStatement({ lh, rh, left, right, total }) {
    const flat = (side) => side.flatMap((x) => [
        { label: x.label, b: x.amount, bold: true },
        ...(x.lines || []).map((l) => ({ label: l.name, a: l.amount, indent: true })),
    ]);
    const L = flat(left), R = flat(right);
    const n = Math.max(L.length, R.length);
    const cell = (x) => x ? <>
        <td className={`${x.indent ? 'pl-5' : 'font-semibold'}`}>{x.label}</td>
        <td className="num">{x.a !== undefined ? amt(x.a) : ''}</td>
        <td className="num">{x.b !== undefined ? amt(x.b) : ''}</td>
    </> : <><td></td><td></td><td></td></>;
    return (
        <table className="grid-tbl tstate table-fixed text-[11px]">
            <colgroup><col /><col className="w-[13%]" /><col className="w-[13%]" /><col /><col className="w-[13%]" /><col className="w-[13%]" /></colgroup>
            <thead><tr>
                <th className="text-left">{lh}</th><th>Amount (in BDT)</th><th>Amount (in BDT)</th>
                <th className="text-left">{rh}</th><th>Amount (in BDT)</th><th>Amount (in BDT)</th>
            </tr></thead>
            <tbody>
                {Array.from({ length: n }, (_, i) => <tr key={i}>{cell(L[i])}{cell(R[i])}</tr>)}
                <tr className="font-bold"><td>Total :</td><td></td><td className="num">{amt(total[0])}</td><td>Total :</td><td></td><td className="num">{amt(total[1])}</td></tr>
            </tbody>
        </table>
    );
}

function ViewToggle({ v, set }) {
    return (
        <Field label="Layout">
            <div className="flex h-9 items-center gap-3 text-sm">
                <label><input type="radio" checked={v === 'h'} onChange={() => set('h')} /> Horizontal</label>
                <label><input type="radio" checked={v === 'v'} onChange={() => set('v')} /> Vertical</label>
            </div>
        </Field>
    );
}

/** Receipt and payment account: opening cash / bank, receipts and payments by ledger, closing cash / bank. */
export function ReceiptPayment() {
    const { me } = useAuth();
    const fy = fyOf(me);
    const [p, setP] = useState({ from: fy.start, to: today() < fy.end ? today() : fy.end });
    const [d, err] = useReport('/reports/receipt-payment', p);
    const bl = (k) => (d?.balances || []).map((b) => ({ name: b.name, amount: b[k] }));
    return (
        <>
            <PageHeader title="Receipt & Payment"><ExportBtn name="receipt-payment" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP} />
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <StatementHead title="Receipt And Payment" sub={`${dmy(d.from)} to ${dmy(d.to)}`} />
                    <TStatement lh="Receipts" rh="Payments"
                        left={[{ label: 'Opening Balance', amount: d.opening, lines: bl('opening') }, { label: 'Receipts', amount: sum(d.receipts), lines: d.receipts }]}
                        right={[{ label: 'Payments', amount: sum(d.payments), lines: d.payments }, { label: 'Closing Balance', amount: d.closing, lines: bl('closing') }]}
                        total={[d.opening + sum(d.receipts), sum(d.payments) + d.closing]} />
                    <p className="mt-2 text-[10px] text-slate-500">Money moved between cash and bank ledgers is not shown as a receipt or payment.</p>
                </div></div>
            )}
        </>
    );
}

/** Cash flow statement, direct method. */
export function CashFlow() {
    const { me } = useAuth();
    const fy = fyOf(me);
    const [p, setP] = useState({ from: fy.start, to: today() < fy.end ? today() : fy.end });
    const [d, err] = useReport('/reports/cash-flow', p);
    const sec = (title, x) => (
        <>
            <tr className="bg-slate-50"><td colSpan="3" className="font-bold">{title}</td></tr>
            {x.lines.map((l) => <tr key={l.id}><td className="pl-6">{l.amount >= 0 ? 'Received from' : 'Paid for'} {l.name} <span className="text-slate-500">({l.group})</span></td><td className="num">{amt(l.amount)}</td><td></td></tr>)}
            {x.lines.length === 0 && <tr><td className="pl-6 text-slate-500">No movement</td><td></td><td></td></tr>}
            <tr className="font-semibold"><td className="pl-6">Net cash {x.net < 0 ? 'used in' : 'from'} {title.toLowerCase()}</td><td></td><td className="num">{amt(x.net)}</td></tr>
        </>
    );
    return (
        <>
            <PageHeader title="Cash Flow"><ExportBtn name="cash-flow" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP} />
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <StatementHead title="Cash Flow Statement" sub={`${dmy(d.from)} to ${dmy(d.to)}`} />
                    <table className="grid-tbl text-[11px]">
                        <thead><tr><th className="text-left">Particulars</th><th className="w-28">Amount (in BDT)</th><th className="w-28">Amount (in BDT)</th></tr></thead>
                        <tbody>
                            {sec('Operating Activities', d.operating)}
                            {sec('Investing Activities', d.investing)}
                            {sec('Financing Activities', d.financing)}
                            <tr className="font-bold"><td>Net increase / (decrease) in cash and bank</td><td></td><td className="num">{amt(d.operating.net + d.investing.net + d.financing.net)}</td></tr>
                            <tr><td>Add: Opening cash and bank balance</td><td></td><td className="num">{amt(d.opening)}</td></tr>
                            <tr className="font-bold"><td>Closing cash and bank balance</td><td></td><td className="num">{amt(d.closing)}</td></tr>
                        </tbody>
                    </table>
                </div></div>
            )}
        </>
    );
}

const OUT = {
    customer: { title: 'Receivable (Customers)', party: 'Customer', list: 'customers', bal: 'Receivable', adv: 'Advance received' },
    supplier: { title: 'Payable (Suppliers)', party: 'Supplier', list: 'suppliers', bal: 'Payable', adv: 'Advance paid' },
};

/** Party outstanding: balance, bill-wise dues and ageing as on a date. */
export function Outstanding() {
    const { type = 'customer' } = useParams();
    const o = OUT[type] || OUT.customer;
    const { me } = useAuth();
    const [p, setP] = useState({ as_on: today(), party_id: '', all: 0 });
    const [parties, setParties] = useState([]);
    const [open, setOpen] = useState({});
    const [detail, setDetail] = useState(false);
    useEffect(() => { api.get('/lookups').then((r) => setParties(r.data[o.list])); setP((x) => ({ ...x, party_id: '' })); setOpen({}); }, [type]);
    const [d, err] = useReport('/reports/outstanding', { type, ...p });
    const sign = (v) => (v < 0 ? `(${money(-v)})` : money(v));

    return (
        <>
            <PageHeader title="Party Outstanding" subtitle="Balance as on a date, split into open bills (aged by bill date) and amounts not tied to a bill.">
                <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={detail} onChange={(e) => setDetail(e.target.checked)} /> Bill-wise detail</label>
                <ExportBtn name={`outstanding-${type}`} />
                <PrintBtn />
            </PageHeader>
            <div className="no-print mb-3 flex gap-1 border-b border-slate-200">
                {Object.entries(OUT).map(([k, x]) => (
                    <Link key={k} to={`/reports/outstanding/${k}`} className={`-mb-px border-b-2 px-4 py-2 text-sm ${type === k ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{x.title}</Link>
                ))}
            </div>
            <div className="no-print card mb-4 flex flex-wrap items-end gap-3 p-3">
                <Field label="As on"><input type="date" className="input" value={p.as_on} onChange={(e) => setP({ ...p, as_on: e.target.value })} /></Field>
                <Field label={o.party} className="w-80">
                    <SearchSelect options={[{ value: '', label: `All ${o.list}` }, ...parties.map((x) => ({ value: x.id, label: x.name, sub: x.bin }))]} value={p.party_id} onChange={(v) => setP({ ...p, party_id: v })} />
                </Field>
                <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" checked={!!p.all} onChange={(e) => setP({ ...p, all: e.target.checked ? 1 : 0 })} /> Include zero balances</label>
            </div>
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : d.rows.length === 0 ? <Empty text="No outstanding balance" /> : (
                <div className="card overflow-x-auto">
                    <div className="hidden px-1 pb-2 print:block">
                        <div className="text-base font-bold">{me.company?.name}</div>
                        <div>Party Outstanding · {o.title} · as on {dmy(d.as_on)}</div>
                    </div>
                    <table className="tbl">
                        <thead>
                            <tr>
                                <th rowSpan="2">{o.party}</th><th rowSpan="2">BIN</th><th rowSpan="2" className="num">{o.bal} Balance</th>
                                <th colSpan={d.buckets.length} className="text-center">Open bills by age (days)</th>
                                <th rowSpan="2" className="num">Opening / On-account</th><th rowSpan="2" className="num">Oldest (days)</th>
                            </tr>
                            <tr>{d.buckets.map((b) => <th key={b} className="num">{b}</th>)}</tr>
                        </thead>
                        <tbody>
                            {d.rows.map((r) => {
                                const show = detail || open[r.party_id];
                                return [
                                    <tr key={r.party_id} className={r.over_limit ? 'bg-rose-50' : ''}>
                                        <td>
                                            <button className="no-print mr-1 w-4 text-slate-400" onClick={() => setOpen({ ...open, [r.party_id]: !open[r.party_id] })} disabled={!r.bills.length}>{r.bills.length ? (show ? '▾' : '▸') : ''}</button>
                                            <Link className="font-medium text-brand-700 hover:underline" to={`/reports/ledger?ledger_id=${r.party_id}`}>{r.name}</Link>
                                            {r.over_limit && <span className="badge ml-1 bg-rose-100 text-rose-700">over credit limit {money(r.credit_limit)}</span>}
                                        </td>
                                        <td>{r.bin}</td>
                                        <td className="num font-semibold">{sign(r.balance)}</td>
                                        {d.buckets.map((b) => <td key={b} className={`num ${r.buckets[b] && b !== '0-30' ? 'text-rose-700' : ''}`}>{r.buckets[b] ? money(r.buckets[b]) : ''}</td>)}
                                        <td className="num">{r.unallocated ? sign(r.unallocated) : ''}</td>
                                        <td className="num">{r.oldest_days ?? ''}</td>
                                    </tr>,
                                    show && r.bills.map((b) => (
                                        <tr key={`${r.party_id}-${b.id}`} className="bg-slate-50 text-xs">
                                            <td className="pl-10" colSpan="2">
                                                <Link className="text-brand-700 hover:underline" to={`/vouchers/${SLUG[b.vtype]}/${b.id}`}>{b.number}</Link> · {dmy(b.date)}{b.ref ? ` · ref ${b.ref}` : ''}
                                                <span className="ml-2 text-slate-500">bill {money(b.amount)}{b.notes ? ` − notes ${money(b.notes)}` : ''}{b.settled ? ` − settled ${money(b.settled)}` : ''}</span>
                                            </td>
                                            <td className="num">{sign(b.due)}</td>
                                            {d.buckets.map((k, i) => {
                                                const [lo, hi] = k === '180+' ? [181, Infinity] : k.split('-').map(Number);
                                                return <td key={k} className="num">{b.due > 0 && b.days >= lo && b.days <= hi ? money(b.due) : ''}</td>;
                                            })}
                                            <td className="num">{b.due < 0 ? `${o.adv} ${money(-b.due)}` : ''}</td>
                                            <td className="num">{b.days}</td>
                                        </tr>
                                    )),
                                ];
                            })}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold">
                            <tr>
                                <td colSpan="2" className="px-3 py-2">Total ({d.rows.length})</td>
                                <td className="num px-3">{sign(d.total.balance)}</td>
                                {d.buckets.map((b) => <td key={b} className="num px-3">{money(d.total.buckets[b])}</td>)}
                                <td className="num px-3">{sign(d.total.unallocated)}</td><td></td>
                            </tr>
                        </tfoot>
                    </table>
                    <div className="border-t px-4 py-2 text-xs text-slate-500">
                        Amounts in brackets are the other way round ({type === 'customer' ? 'we owe the customer / advance received' : 'the supplier owes us / advance paid'}).
                        "Opening / On-account" is the opening balance and payments not made against a bill. Click a name for its ledger.
                    </div>
                </div>
            )}
        </>
    );
}

/** Mushak-6.10: purchase and sale invoices above Tk 2 lakh in the period */
export function Mushak610() {
    const { me } = useAuth();
    const [p, setP] = useState({ from: monthStart(), to: today(), threshold: 200000 });
    const [d, err] = useReport('/reports/mushak-6-10', p);
    const c = me.company || {};
    const Part = ({ title, head, who, rows }) => (
        <>
            <div className="mt-4 mb-1 font-semibold">{title}</div>
            <table className="grid-tbl">
                <thead>
                    <tr><th rowSpan="2" className="w-8">SL No</th><th colSpan="6">{head}</th></tr>
                    <tr><th>Challan / Invoice No</th><th>Date of Issue</th><th>Value</th><th>Name of {who}</th><th>Address of {who}</th><th>BIN / National ID No of {who} *</th></tr>
                    <tr className="text-[10px]">{[1, 2, 3, 4, 5, 6, 7].map((n) => <th key={n}>{n}</th>)}</tr>
                </thead>
                <tbody>
                    {rows.length === 0 && <tr><td colSpan="7" className="text-center">Nil</td></tr>}
                    {rows.map((r, i) => (
                        <tr key={r.voucher_id}>
                            <td className="text-center">{i + 1}</td>
                            <td><Link className="no-underline" to={`/vouchers/${SLUG[r.vtype]}/${r.voucher_id}`}>{r.invoice_no}</Link></td><td>{dmy(r.invoice_date)}</td>
                            <td className="text-right">{money(r.total)}</td>
                            <td>{r.party_name}</td><td>{r.party_address}</td><td>{r.party_bin}</td>
                        </tr>
                    ))}
                    {rows.length > 0 && <tr className="font-semibold"><td colSpan="3" className="text-right">Total</td>
                        <td className="text-right">{money(rows.reduce((a, r) => a + r.total, 0))}</td><td colSpan="3"></td></tr>}
                </tbody>
            </table>
        </>
    );
    return (
        <>
            <PageHeader title="Mushak-6.10" subtitle="Purchase and sale invoices above the limit in a single invoice (approved vouchers)">{d && <><ExportBtn name="mushak-6.10" /><PrintBtn /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Limit (Tk)"><input type="number" min="0" className="input w-36" value={p.threshold} onChange={(e) => setP({ ...p, threshold: e.target.value })} /></Field>
            </DateRange>
            {err ? <div className="text-rose-600">{err}</div> : !d ? <Spinner /> : (
                <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
                    <NbrHead form="6.10" small title={`Invoice data for purchase / sales valued more than Taka ${money(d.threshold).replace('.00', '')}`}
                        sub={<><div>[See sub-rule (1) of rule 42]</div><div>{dmy(d.from)} To {dmy(d.to)}</div></>} />
                    <div className="mb-2 flex justify-between text-[12px]"><span>Name of Registered / Enlisted Person : <b>{c.name}</b></span><span>BIN : <b>{c.bin}</b></span></div>
                    <Part title="PART A: Purchase Information" head="Purchase" who="Seller" rows={d.purchases} />
                    <Part title="PART B: Sales Information" head="Sales" who="Purchaser" rows={d.sales} />
                    <div className="mt-8 text-[12px] leading-8">
                        <div>Signature of the responsible person :</div><div>Name : {c.authorized_person}</div><div>Date :</div>
                    </div>
                    <p className="mt-4 text-justify text-[10px] font-bold">* Where goods / services are purchased from or sold to an unregistered person, the full name, address and National ID number of that person must be given in the relevant columns.</p>
                </div></div>
            )}
        </>
    );
}

/* ---------------- Final accounts ---------------- */
const amt = (v) => (v < 0 ? `(${money(-v)})` : money(v));
export function fyOf(me) {
    const y = me.years?.find((x) => String(x.id) === String(me.year_id)) || me.years?.[0];
    const local = (v) => (v ? new Date(v).toLocaleDateString('en-CA') : null);   // dates come as UTC timestamps
    return { start: local(y?.start_date) || monthStart(), end: local(y?.end_date) || today() };
}
export function StatementHead({ title, sub }) {
    const { me } = useAuth();
    return (
        <div className="mb-3 text-center">
            <div className="text-lg font-bold">{me.company?.name}</div>
            <div className="text-xs">{me.company?.address}</div>
            <div className="mt-1 font-semibold">{title}</div>
            <div className="text-xs">{sub}</div>
        </div>
    );
}
function Block({ title, rows, total }) {
    if (!rows?.length) return null;
    return (
        <>
            <tr className="bg-slate-50"><td className="font-semibold" colSpan="2">{title}</td><td className="num font-semibold">{amt(total)}</td></tr>
            {rows.map((r) => (
                <tr key={r.id}><td className="pl-8">{r.name}</td><td className="num">{amt(r.amount)}</td><td></td></tr>
            ))}
        </>
    );
}
const sum = (rows) => (rows || []).reduce((a, r) => a + Number(r.amount), 0);

export function ProfitLoss() {
    const { me } = useAuth();
    const fy = fyOf(me);
    const [p, setP] = useState({ from: fy.start, to: today() < fy.end ? today() : fy.end });
    const [d, err] = useReport('/reports/profit-loss', p);
    const [view, setView] = useState('h');
    const L = (rows) => (rows || []).map((r) => ({ name: r.name, amount: r.amount }));
    return (
        <>
            <PageHeader title="Profit & Loss Account"><ExportBtn name="profit-loss" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP}><ViewToggle v={view} set={setView} /></DateRange>
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : view === 'h' ? (() => {
                const tradeL = [{ label: 'Opening Stock', amount: d.opening_stock }, { label: 'Purchase Accounts', amount: sum(d.purchases), lines: L(d.purchases) },
                    ...(d.direct.length ? [{ label: 'Direct Expenses', amount: sum(d.direct), lines: L(d.direct) }] : []),
                    ...(d.gross >= 0 ? [{ label: 'Gross Profit c/o', amount: d.gross }] : [])];
                const tradeR = [{ label: 'Sales Accounts', amount: sum(d.sales), lines: L(d.sales) },
                    ...(d.directInc.length ? [{ label: 'Direct Incomes', amount: sum(d.directInc), lines: L(d.directInc) }] : []),
                    { label: 'Closing Stock', amount: d.closing_stock }, ...(d.gross < 0 ? [{ label: 'Gross Loss c/o', amount: -d.gross }] : [])];
                const plL = [...(d.gross < 0 ? [{ label: 'Gross Loss b/d', amount: -d.gross }] : []),
                    ...(d.indirectExp.length ? [{ label: 'Indirect Expenses', amount: sum(d.indirectExp), lines: L(d.indirectExp) }] : []),
                    ...(d.net >= 0 ? [{ label: 'Net Profit', amount: d.net }] : [])];
                const plR = [...(d.gross >= 0 ? [{ label: 'Gross Profit b/d', amount: d.gross }] : []),
                    ...(d.indirectInc.length ? [{ label: 'Indirect Incomes', amount: sum(d.indirectInc), lines: L(d.indirectInc) }] : []),
                    ...(d.net < 0 ? [{ label: 'Net Loss', amount: -d.net }] : [])];
                const t = (x) => x.reduce((a, r) => a + r.amount, 0);
                return (
                    <div className="overflow-x-auto"><div className="print-sheet portrait">
                        <StatementHead title="Profit And Loss" sub={`${dmy(d.from)} to ${dmy(d.to)}`} />
                        <TStatement lh="Particulars" rh="Particulars" left={tradeL} right={tradeR} total={[t(tradeL), t(tradeR)]} />
                        <div className="h-3" />
                        <TStatement lh="Particulars" rh="Particulars" left={plL} right={plR} total={[t(plL), t(plR)]} />
                    </div></div>
                );
            })() : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <StatementHead title="Trading and Profit & Loss Account" sub={`For the period ${dmy(d.from)} to ${dmy(d.to)}`} />
                    <table className="grid-tbl">
                        <thead><tr><th className="text-left">Particulars</th><th className="w-36">Amount (Tk)</th><th className="w-36">Amount (Tk)</th></tr></thead>
                        <tbody>
                            <Block title="Sales" rows={d.sales} total={sum(d.sales)} />
                            <Block title="Direct Incomes" rows={d.directInc} total={sum(d.directInc)} />
                            <tr><td className="font-semibold" colSpan="2">Less: Cost of goods sold</td><td></td></tr>
                            <tr><td className="pl-8">Opening stock</td><td className="num">{amt(d.opening_stock)}</td><td></td></tr>
                            {d.purchases.map((r) => <tr key={r.id}><td className="pl-8">Add: {r.name}</td><td className="num">{amt(r.amount)}</td><td></td></tr>)}
                            {d.direct.map((r) => <tr key={r.id}><td className="pl-8">Add: {r.name}</td><td className="num">{amt(r.amount)}</td><td></td></tr>)}
                            <tr><td className="pl-8">Less: Closing stock</td><td className="num">({money(d.closing_stock)})</td><td></td></tr>
                            <tr><td className="pl-8 italic">Cost of goods sold</td><td></td><td className="num">({money(d.opening_stock + sum(d.purchases) + sum(d.direct) - d.closing_stock)})</td></tr>
                            <tr className="bg-slate-100 font-bold"><td colSpan="2">Gross {d.gross < 0 ? 'Loss' : 'Profit'}</td><td className="num">{amt(d.gross)}</td></tr>
                            <Block title="Add: Indirect Incomes" rows={d.indirectInc} total={sum(d.indirectInc)} />
                            <Block title="Less: Indirect Expenses" rows={d.indirectExp} total={-sum(d.indirectExp)} />
                            <tr className="bg-slate-100 font-bold"><td colSpan="2">Net {d.net < 0 ? 'Loss' : 'Profit'}</td><td className="num">{amt(d.net)}</td></tr>
                        </tbody>
                    </table>
                    <p className="mt-2 text-xs text-slate-500">Stock is valued at weighted average cost. Amounts in brackets are negative.</p>
                </div></div>
            )}
        </>
    );
}

export function BalanceSheet() {
    const { me } = useAuth();
    const fy = fyOf(me);
    const [to, setTo] = useState(today() < fy.end ? today() : fy.end);
    const [d, err] = useReport('/reports/balance-sheet', { to });
    const diff = d ? Math.round((d.total_assets - d.total_liabilities) * 100) / 100 : 0;
    const group = (g) => <Block key={g.group} title={g.group} rows={g.ledgers} total={g.total} />;
    const [view, setView] = useState('h');
    const side = (gs) => gs.map((g) => ({ label: g.group, amount: g.total, lines: g.ledgers }));
    return (
        <>
            <PageHeader title="Balance Sheet"><ExportBtn name="balance-sheet" /><PrintBtn /></PageHeader>
            <div className="no-print card mb-4 flex gap-6 p-3"><Field label="As on"><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field><ViewToggle v={view} set={setView} /></div>
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : view === 'h' ? (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <StatementHead title="Balance Sheet Report" sub={dmy(d.to)} />
                    <TStatement lh="Liabilities" rh="Assets"
                        left={[...side(d.liabilities),
                            { label: 'Profit & Loss A/c', amount: d.profit_before + d.profit_year, lines: [{ name: 'Opening Balance', amount: d.profit_before }, { name: 'Current Period', amount: d.profit_year }] },
                            ...(d.opening_difference > 0 ? [{ label: 'Diff. in Opening Bal.', amount: d.opening_difference }] : [])]}
                        right={[...side(d.assets), { label: 'Closing Stock', amount: d.closing_stock },
                            ...(d.opening_difference < 0 ? [{ label: 'Diff. in Opening Bal.', amount: -d.opening_difference }] : [])]}
                        total={[d.total_liabilities, d.total_assets]} />
                    {diff !== 0 && <div className="mt-2 text-sm text-rose-600">Totals differ by {money(diff)}.</div>}
                </div></div>
            ) : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <StatementHead title="Balance Sheet" sub={`As on ${dmy(d.to)}`} />
                    <table className="grid-tbl">
                        <thead><tr><th className="text-left">Particulars</th><th className="w-36">Amount (Tk)</th><th className="w-36">Amount (Tk)</th></tr></thead>
                        <tbody>
                            <tr className="bg-slate-200 font-bold"><td colSpan="3">CAPITAL AND LIABILITIES</td></tr>
                            {d.liabilities.map(group)}
                            <tr className="bg-slate-50"><td className="font-semibold" colSpan="2">Profit & Loss Account</td><td className="num font-semibold">{amt(d.profit_before + d.profit_year)}</td></tr>
                            <tr><td className="pl-8">Up to the start of this fiscal year</td><td className="num">{amt(d.profit_before)}</td><td></td></tr>
                            <tr><td className="pl-8">This fiscal year ({dmy(d.fy_start)} - {dmy(d.to)})</td><td className="num">{amt(d.profit_year)}</td><td></td></tr>
                            {d.opening_difference > 0 && <tr className="bg-slate-50"><td className="font-semibold" colSpan="2">Difference in opening balances (incl. opening stock)</td><td className="num font-semibold">{money(d.opening_difference)}</td></tr>}
                            <tr className="bg-slate-100 font-bold"><td colSpan="2">Total</td><td className="num">{amt(d.total_liabilities)}</td></tr>
                            <tr className="bg-slate-200 font-bold"><td colSpan="3">ASSETS</td></tr>
                            {d.assets.map(group)}
                            <tr className="bg-slate-50"><td className="font-semibold" colSpan="2">Closing Stock</td><td className="num font-semibold">{money(d.closing_stock)}</td></tr>
                            {d.opening_difference < 0 && <tr className="bg-slate-50"><td className="font-semibold" colSpan="2">Difference in opening balances</td><td className="num font-semibold">{money(-d.opening_difference)}</td></tr>}
                            <tr className="bg-slate-100 font-bold"><td colSpan="2">Total</td><td className="num">{amt(d.total_assets)}</td></tr>
                        </tbody>
                    </table>
                    {diff !== 0 && <div className="mt-2 text-sm text-rose-600">Totals differ by {money(diff)}.</div>}
                    {d.opening_difference !== 0 && <p className="no-print mt-2 text-xs text-slate-500">"Difference in opening balances" goes away once capital and other opening balances are entered so that debits equal credits (opening stock included).</p>}
                </div></div>
            )}
        </>
    );
}

/* ---------------- Batch stock & expiry ---------------- */
export function BatchReport() {
    const [p, setP] = useState({ show: 'all', days: 90, as_on: today() });
    const [d, err] = useReport('/reports/batches', p);
    const tone = (x) => (x.days_left === null ? '' : x.days_left < 0 ? 'text-rose-700' : x.days_left <= p.days ? 'text-amber-700' : '');
    return (
        <>
            <PageHeader title="Batch Stock & Expiry"><ExportBtn name="batch-expiry" /><PrintBtn /></PageHeader>
            <div className="no-print card mb-4 flex flex-wrap items-end gap-3 p-3">
                <Field label="As on"><input type="date" className="input" value={p.as_on} onChange={(e) => setP({ ...p, as_on: e.target.value })} /></Field>
                <Field label="Show">
                    <select className="input" value={p.show} onChange={(e) => setP({ ...p, show: e.target.value })}>
                        <option value="all">All batches</option><option value="expiring">Expiring soon (with stock)</option><option value="expired">Expired (with stock)</option>
                    </select>
                </Field>
                <Field label="Expiring within (days)"><input type="number" min="0" className="input w-28" value={p.days} onChange={(e) => setP({ ...p, days: e.target.value })} /></Field>
            </div>
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : d.length === 0 ? <Empty /> : (
                <div className="card overflow-x-auto">
                    <table className="tbl">
                        <thead><tr><th>Item</th><th>Batch No</th><th>Mfg Date</th><th>Expiry Date</th><th className="num">Days Left</th><th className="num">Stock</th><th>Status</th></tr></thead>
                        <tbody>
                            {d.map((x) => (
                                <tr key={x.id} className={tone(x)}>
                                    <td>{x.code} - {x.item}</td><td>{x.batch_no}</td><td>{dmy(x.mfg_date)}</td><td>{dmy(x.expiry_date)}</td>
                                    <td className="num">{x.days_left === null ? '' : x.days_left < 0 ? `Expired ${-x.days_left}d ago` : x.days_left}</td>
                                    <td className="num">{qty(x.stock)} {x.unit}</td><td className="capitalize">{x.status}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </>
    );
}

/* ---------------- Cost centre summary ---------------- */
export function CostCentreReport() {
    const { me } = useAuth();
    const fy = fyOf(me);
    const [p, setP] = useState({ from: fy.start, to: today() < fy.end ? today() : fy.end });
    const [d, err] = useReport('/reports/cost-centres', p);
    const [open, setOpen] = useState({});
    return (
        <>
            <PageHeader title="Cost Centre Summary"><ExportBtn name="cost-centres" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP} />
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : d.length === 0 ? <Empty /> : (
                <div className="card overflow-x-auto">
                    <table className="tbl">
                        <thead><tr><th>Cost Centre</th><th>Category</th><th className="num">Income</th><th className="num">Expense</th><th className="num">Net</th></tr></thead>
                        <tbody>
                            {d.map((c) => (
                                <Fragment key={c.id}>
                                    <tr className="cursor-pointer font-medium" onClick={() => setOpen({ ...open, [c.id]: !open[c.id] })}>
                                        <td>{open[c.id] ? '▾' : '▸'} {c.name}</td><td className="text-slate-500">{c.category}</td>
                                        <td className="num">{money(c.income)}</td><td className="num">{money(c.expense)}</td><td className={`num ${c.net < 0 ? 'text-rose-700' : ''}`}>{amt(c.net)}</td>
                                    </tr>
                                    {open[c.id] && c.ledgers.map((l) => (
                                        <tr key={`${c.id}-${l.id}`} className="text-slate-600"><td className="pl-8">{l.name}</td><td>{l.nature}</td>
                                            <td className="num">{l.nature === 'income' ? money(l.amount) : ''}</td><td className="num">{l.nature !== 'income' ? money(l.amount) : ''}</td><td></td></tr>
                                    ))}
                                </Fragment>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="2" className="px-3 py-2">Total</td>
                            <td className="num px-3">{money(d.reduce((a, c) => a + c.income, 0))}</td><td className="num px-3">{money(d.reduce((a, c) => a + c.expense, 0))}</td><td className="num px-3">{amt(d.reduce((a, c) => a + c.net, 0))}</td></tr></tfoot>
                    </table>
                </div>
            )}
        </>
    );
}
