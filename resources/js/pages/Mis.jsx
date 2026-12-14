import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, today } from '../lib/format';
import { DateRange, Empty, ExportBtn, Field, PageHeader, Spinner } from '../components/ui';
import { fyOf } from './Reports';
import { VTYPE_SLUG } from './voucherTypes';

const dash = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('-') : '');
const f6 = (v) => Number(v || 0).toFixed(6);

// column helper: key, label, type, totalled?, parent header (two-row heading)
const C = (k, l, t = 'text', total = false, h = null) => ({ k, l, t, total, h });
const D = (k = 'date', l = 'Date') => C(k, l, 'date');
const V = (l = 'Voucher No.') => C('number', l, 'voucher');
const M = (k, l, h = null) => C(k, l, 'money', true, h);
const Q = (l = 'Quantity') => C('qty', l, 'qty', true);

const SALE = [D(), V('Challan No.'), C('location', 'Location'), C('party_name', 'Customer Name'), C('destination', 'Destination'), C('vehicle_no', 'Vehicle No.'),
    C('item', 'Item Name'), Q(), C('rate', 'Rate', 'money'), M('value', 'Total Value'), M('sd', 'SD'), M('vat', 'VAT'), M('net', 'Net Amount')];
const EXPORT = [D(), V('Challan No.'), C('location', 'Location'), C('party_name', 'Customer Name'), C('destination', 'Destination'), C('vehicle_no', 'Vehicle No.'),
    C('lc_no', 'L/C No.'), D('lc_date', 'L/C Date'), C('challan_no', 'B.Exp. No.'), D('challan_date', 'B.Exp. Date'), C('item', 'Item Name'), Q(),
    C('rate', 'Rate', 'money'), M('value', 'Total Value')];
const IMPORT_TAX = [M('value', 'Asses. Value'), M('cd', 'CD'), M('rd', 'RD'), M('sd', 'SD'), M('ait', 'AIT'), M('at', 'AT'), M('vat', 'VAT'), M('rebate', 'Rebate'), M('net', 'Total Value')];

/** Report definitions as the reference MIS prints them: title, columns, grouping, orientation. */
export const MIS = {
    'local-sales': { title: 'Statement of Local Sales', cols: SALE, land: true },
    'direct-export': { title: 'Statement of Export Sales', menu: 'Statement of Direct Export', cols: EXPORT, land: true },
    'deemed-export': { title: 'Statement of Deemed Export Sales', menu: 'Statement of Deemed Export', cols: EXPORT, land: true },
    'sales-payable': { title: 'Sales Payable Report (All Location and Item Details)', menu: 'Statement of Sales Payable', land: true, group: 'item', groupLabel: 'Item Name',
        cols: [D(), V('Challan No.'), C('location', 'Location'), C('party_name', 'Customer Name'), C('destination', 'Destination'), C('vehicle_no', 'Vehicle No.'),
            C('item', 'Item Name'), C('challan_no', 'B/E No.'), C('lc_no', 'L/C No.'), Q(), C('rate', 'Rate (in BDT)', 'money'), M('value', 'Total Value'),
            M('sd', 'SD'), M('vat', 'VAT'), M('net', 'Net Amount')] },
    'comparative-sales': { title: 'Comparative Sales Statement', compare: ['qty', 'value', 'sd', 'vat'], land: true },
    'local-purchase': { title: 'Statement of Local Purchase', land: true,
        cols: [D(), V(), C('item', 'Item Name'), C('hs_code', 'H.S Code'), C('challan_no', 'VAT Challan No'), D('challan_date', 'Date'),
            C('party_name', 'Name', 'text', false, 'Supplier Information'), C('party_bin', 'BIN/NID', 'text', false, 'Supplier Information'),
            C('party_type', 'Type', 'text', false, 'Supplier Information'), Q(), M('value', 'Actual Value'), M('sd', 'SD'), M('vat', 'VAT'), M('rebate', 'Rebate'), M('net', 'Total Value')] },
    'import-purchase': { title: 'Statement of Import Purchase', land: true,
        cols: [D(), V(), C('item', 'Item Name'), C('hs_code', 'H.S Code'), C('challan_no', 'B/E No'), D('challan_date', 'B/E Date'), C('party_name', 'Supplier Name'),
            C('party_address', 'Address'), Q(), ...IMPORT_TAX] },
    'lc-purchase': { title: 'L/C Wise Purchase', menu: 'Statement of L/C Wise Purchase', land: true,
        cols: [D(), V(), C('item', 'Item Name'), C('challan_no', 'B/E No.'), D('challan_date', 'B/E Date'), C('lc_no', 'L/C No.'), D('lc_date', 'L/C Date'),
            C('party_name', 'Supplier Name'), Q(), ...IMPORT_TAX] },
    'rebate-adjustment': { title: 'Statement of Rebate Adjustment', land: true,
        cols: [D(), V('Vou. No.'), C('item', 'Item Name'), C('hs_code', 'H.S Code'), C('challan_no', 'BE No'), D('challan_date', 'BE Date'), C('party_name', 'Supplier Name'),
            Q(), M('value', 'Asses. Value'), M('cd', 'CD'), M('rd', 'RD'), M('sd', 'SD'), M('ait', 'AIT'), C('date', 'Date', 'date', false, 'AT'), M('at', 'Amount', 'AT'),
            M('vat', 'VAT'), C('date', 'Date', 'date', false, 'Rebate'), M('rebate', 'Amount', 'Rebate'), M('net', 'Total Value')] },
    'comparative-purchase': { title: 'Comparative Purchase Statement', compare: ['qty', 'value', 'sd', 'vat'], land: true, hidden: true },
    'reconciliation': { title: 'Item wise Reconciliation', group: 'group', land: true,
        cols: [C('name', 'Particulars'), C('unit', 'Unit'), C('opening', 'Opening', 'qty', true), C('purchase', 'Purchase', 'qty', true), C('production', 'Production', 'qty', true),
            C('sales_return', 'Sales Return', 'qty', true), C('contract_in', 'Contract Goods In (6.4)', 'qty', true), C('received', 'Total Received', 'qty', true), C('sales', 'Sales', 'qty', true), C('consumption', 'Consumption', 'qty', true),
            C('purchase_return', 'Purchase Return', 'qty', true), C('disposal', 'Wastage / Disposal', 'qty', true), C('contract_out', 'Contract Goods Out (6.4)', 'qty', true), C('issued', 'Total Issued', 'qty', true),
            C('closing', 'Closing', 'qty', true), M('value', 'Closing Value')] },
    'deviation': { title: 'Item Wise Deviation', land: true,
        cols: [D(), C('production', 'Production No.'), C('product', 'Finished Goods'), C('output', 'Output Qty', 'qty'), C('declaration', 'Mushak-4.3 No.'),
            C('input', 'Raw Material'), C('unit', 'Unit'), C('standard', 'As per Co-efficient', 'qty4', true), C('actual', 'Actual Used', 'qty4', true),
            C('deviation', 'Deviation', 'qty4', true), C('deviation_pct', 'Deviation %', 'pct')] },
    'stock-transfer': { title: 'Stock Transfer Report (All)', menu: 'Location wise Stock Transfer',
        cols: [D(), C('number', 'Voucher No'), C('from_location', 'From Location'), C('to_location', 'To Location'), C('item', 'Item Name'), Q(), M('value', 'Amount (in BDT)')] },
    'location-stock': { title: 'Stock Summary (Locationwise)', menu: 'Location wise Stock Summary' },
    'comparative-production': { title: 'Comparative Production Statement', menu: 'Comparative Production Report', compare: ['qty', 'value'] },
    'comparative-coefficient': { title: 'Comparative Co-efficient Statement', menu: 'Comparative Co-efficient Report', noDates: true },
    'coefficient-history': { title: 'Co-efficient History Statement', menu: 'Co-efficient History Report', noDates: true },
    'negative-stock': { title: 'Negative Stock', group: 'location', groupLabel: 'Location', hidden: true,
        cols: [C('name', 'Item Name'), C('unit', 'Unit'), C('closing', 'Closing Qty', 'qty', true), C('rate', 'Rate', 'money'), M('value', 'Value')] },
    'consumption-history': { title: 'Item Wise Consumption History', hidden: true, group: (r) => `${r.name} (${r.unit || ''})`, groupLabel: 'Raw Material',
        cols: [D(), C('number', 'Production No.'), C('product', 'Finished Goods'), C('output', 'Output Qty', 'qty'), C('qty', 'Consumed Qty', 'qty', true),
            C('rate', 'Rate', 'money'), M('amount', 'Amount')] },
    'local-service': { title: 'Statement of Service Purchase (Local)', menu: 'Statement of Local Service', land: true,
        cols: [D(), V('Vou No.'), C('item', 'Service Name'), C('item_code', 'Service Code'), C('challan_no', 'Challan No'), D('challan_date', 'Chln. Date'),
            C('party_name', 'Supplier Name'), C('party_address', 'Destination'), M('value', 'Total Amount'), M('sd', 'SD'), M('vat', 'VAT'), M('rebate', 'Rebate'), M('net', 'Net Amount')] },
    'import-service': { title: 'Statement of Service Purchase (Import)', menu: 'Statement of Import Service', land: true,
        cols: [D(), V('Vou No.'), C('item', 'Service Name'), C('item_code', 'Service Code'), C('challan_no', 'BE No.'), D('challan_date', 'BE Date'),
            C('party_name', 'Supplier Name'), C('custom_house', 'Custom House'), M('value', 'Asses. Value'), M('cd', 'CD'), M('rd', 'RD'), M('sd', 'SD'),
            M('vat', 'VAT'), M('at', 'AT'), M('rebate', 'Rebate'), M('net', 'Net Amount')] },
    'lc-service': { title: 'Statement of L/C Wise Service', land: true,
        cols: [D(), V('Vou No.'), C('item', 'Service Name'), C('item_code', 'Service Code'), C('challan_no', 'BE No.'), D('challan_date', 'BE Date'), C('lc_no', 'L/C No.'),
            D('lc_date', 'L/C Date'), C('party_name', 'Supplier Name'), M('value', 'Asses. Value'), M('cd', 'CD'), M('rd', 'RD'), M('sd', 'SD'), M('vat', 'VAT'),
            M('at', 'AT'), M('rebate', 'Rebate'), M('net', 'Net Amount')] },
    'revenue': { title: 'Revenue Statement',
        cols: [C('sl', 'SL No.'), D(), C('opening', 'Opening Bal.', 'money'), M('rebate', 'Rebate Amount'), M('payable', 'Payable Amount'), M('at', 'AT'),
            M('increase', 'Increase Adj.'), M('decrease', 'Decrease Adj.'), M('total_payable', 'Total Payable'), M('adj_186', 'Mushak-18.6 Adj.'),
            M('net_payable', 'Net Payable'), M('deposit', 'Treasury Deposit'), M('refund', 'Refund Amount'), C('closing', 'Closing Bal.', 'money')] },
    'vds-payable': { title: 'Statement of VAT Deduct At Source Payable', menu: 'Statement of VDS Payable', land: true,
        cols: [D(), V('Voucher No.'), C('party_name', "Supplier's Name"), C('credit_ledger', 'Credit Ledger'), C('cheque_no', 'Cheque No.'), D('cheque_date', 'Cheque Date'),
            C('bill_challan_no', 'Challan / Bill No.'), D('bill_challan_date', 'Challan / Bill Date'), C('cert_no', 'VDS Certificate No'), D('cert_date', 'VDS Certificate date'),
            M('bill_value', 'Bill Amount'), M('bill_vat', 'VAT Amount'), M('credit_amount', 'Credit Amount'), M('vds', 'VDS Amount')] },
    'comparative-service': { title: 'Comparative Service Statement', compare: ['qty', 'value', 'sd', 'vat'], land: true },
};

function fmt(c, r) {
    const v = r[c.k];
    if (c.t === 'date') return dash(v);
    if (c.t === 'money') return v || v === 0 ? money(v) : '';
    if (c.t === 'qty4') return v || v === 0 ? Number(v).toFixed(4) : '';
    if (c.t === 'qty') return qty(v);
    if (c.t === 'pct') return v === null || v === undefined ? '' : `${v}%`;
    if (c.t === 'voucher') return r.voucher_id ? <Link className="hover:underline" to={`/vouchers/${VTYPE_SLUG[r.vtype]}/${r.voucher_id}`}>{v}</Link> : v;
    return v ?? '';
}
const num = (c) => !['text', 'date', 'voucher'].includes(c.t);
const totalOf = (c, rs) => {
    const s = rs.reduce((a, r) => a + Number(r[c.k] || 0), 0);
    return c.t === 'qty' ? qty(s) : c.t === 'qty4' ? s.toFixed(4) : money(s);
};

/** Company name, address, BIN, title and period, as every reference MIS print starts. */
function MisHead({ title, sub }) {
    const { me } = useAuth();
    return (
        <div className="mb-3 text-center">
            <div className="text-lg font-bold">{me.company?.name}</div>
            <div className="text-xs">{me.company?.address}</div>
            {me.company?.bin && <div className="text-xs font-bold">BIN: {me.company.bin}</div>}
            <div className="mt-1 font-bold">{title}</div>
            {sub && <div className="text-xs">{sub}</div>}
        </div>
    );
}

/** Heading of one or two rows: columns sharing a parent header are spanned under it. */
function Head({ cols, lead = null }) {
    const two = cols.some((c) => c.h);
    if (!two) return <thead><tr>{lead}{cols.map((c, i) => <th key={i}>{c.l}</th>)}</tr></thead>;
    const top = [];
    cols.forEach((c, i) => {
        if (c.h && top.length && top[top.length - 1].h === c.h) top[top.length - 1].n += 1;
        else top.push({ h: c.h, n: 1, c, i });
    });
    return (
        <thead>
            <tr>{lead}{top.map((t) => (t.h ? <th key={t.i} colSpan={t.n}>{t.h}</th> : <th key={t.i} rowSpan={2}>{t.c.l}</th>))}</tr>
            <tr>{cols.filter((c) => c.h).map((c, i) => <th key={i}>{c.l}</th>)}</tr>
        </thead>
    );
}

function Table({ def, rows, summary }) {
    const cols = def.cols;
    const groups = useMemo(() => {
        if (!def.group) return null;
        const f = typeof def.group === 'function' ? def.group : (r) => r[def.group] || '-';
        const m = new Map();
        rows.forEach((r) => { const k = f(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
        return [...m.entries()];
    }, [rows, def]);
    const body = (rs) => rs.map((r, i) => <tr key={i}>{cols.map((c, j) => <td key={j} className={num(c) ? 'whitespace-nowrap text-right' : ''}>{fmt(c, r)}</td>)}</tr>);
    const tot = (rs, label) => cols.map((c, i) => <td key={i} className={num(c) ? 'whitespace-nowrap text-right' : ''}>{i === 0 ? label : c.total ? totalOf(c, rs) : ''}</td>);
    const hasTotal = cols.some((c) => c.total);
    if (groups && summary) {
        const tc = cols.filter((c) => c.total);
        return (
            <table className="grid-tbl text-[10px]">
                <thead><tr><th>{def.groupLabel || 'Group'}</th>{tc.map((c, i) => <th key={i}>{c.l}</th>)}</tr></thead>
                <tbody>
                    {groups.map(([k, rs]) => <tr key={k}><td>{k}</td>{tc.map((c, i) => <td key={i} className="text-right">{totalOf(c, rs)}</td>)}</tr>)}
                    <tr className="font-bold"><td className="text-right">Grand Total :</td>{tc.map((c, i) => <td key={i} className="text-right">{totalOf(c, rows)}</td>)}</tr>
                </tbody>
            </table>
        );
    }
    return (
        <table className="grid-tbl text-[10px]">
            <Head cols={cols} />
            <tbody>
                {!groups ? body(rows) : groups.map(([k, rs]) => (
                    <Fragment key={k}>
                        <tr><td colSpan={cols.length} className="font-bold">{def.groupLabel ? `${def.groupLabel}: ` : ''}{k}</td></tr>
                        {body(rs)}
                        {hasTotal && <tr className="font-semibold">{tot(rs, 'Sub Total :')}</tr>}
                    </Fragment>
                ))}
                {hasTotal && <tr className="font-bold">{tot(rows, 'Grand Total :')}</tr>}
            </tbody>
        </table>
    );
}

/** Period against period: item rows grouped by party / branch / location, each field for both periods and the difference. */
function Compare({ d, fields }) {
    const L = { qty: 'Quantity', value: 'Value', sd: 'SD', vat: 'VAT' };
    const groups = useMemo(() => {
        const m = new Map();
        d.rows.forEach((r) => { if (!m.has(r.group)) m.set(r.group, []); m.get(r.group).push(r); });
        return [...m.entries()];
    }, [d]);
    const cells = (rs, bold) => ['p1', 'p2', 'd'].flatMap((p) => fields.map((f) => {
        const v = rs.reduce((a, r) => a + Number(r[`${p}_${f}`] || 0), 0);
        return <td key={`${p}${f}`} className={`text-right ${bold ? 'font-bold' : ''}`}>{f === 'qty' ? qty(v) : money(v)}</td>;
    }));
    return (
        <table className="grid-tbl text-[10px]">
            <thead>
                <tr><th rowSpan={2}>Name Of Item</th><th colSpan={fields.length}>{dash(d.prev_from)} To {dash(d.prev_to)}</th>
                    <th colSpan={fields.length}>{dash(d.from)} To {dash(d.to)}</th><th colSpan={fields.length}>Difference</th></tr>
                <tr>{[0, 1, 2].flatMap((p) => fields.map((f) => <th key={`${p}${f}`}>{L[f]}</th>))}</tr>
            </thead>
            <tbody>
                {groups.map(([g, rs]) => (
                    <Fragment key={g}>
                        <tr><td colSpan={1 + fields.length * 3} className="font-bold">{g}</td></tr>
                        {rs.map((r) => <tr key={r.id}><td>{r.name}</td>{cells([r])}</tr>)}
                        <tr><td className="text-right font-bold">Sub Total :</td>{cells(rs, true)}</tr>
                    </Fragment>
                ))}
                <tr><td className="text-right font-bold">Grand Total :</td>{cells(d.rows, true)}</tr>
            </tbody>
        </table>
    );
}

/** Location → stock group → item: opening, inward and outward (with SD and VAT) and closing, with group totals and location sub-totals. */
function LocationStock({ rows }) {
    const F = [['opening', 'Qty'], ['opening_value', 'Value (in BDT)'], ['inward', 'Qty'], ['inward_value', 'Value (in BDT)'], ['inward_sd', 'SD'], ['inward_vat', 'VAT'],
        ['outward', 'Qty'], ['outward_value', 'Value (in BDT)'], ['outward_sd', 'SD'], ['outward_vat', 'VAT'], ['closing', 'Qty'], ['value', 'Value (in BDT)']];
    const by = (rs, k) => { const m = new Map(); rs.forEach((r) => { if (!m.has(r[k])) m.set(r[k], []); m.get(r[k]).push(r); }); return [...m.entries()]; };
    const sums = (rs, cls) => F.map(([k]) => <td key={k} className={`text-right ${cls}`}>{['opening', 'inward', 'outward', 'closing'].includes(k) ? qty(rs.reduce((a, r) => a + r[k], 0)) : money(rs.reduce((a, r) => a + r[k], 0))}</td>);
    return (
        <table className="grid-tbl text-[9px]">
            <thead>
                <tr><th rowSpan={2}>Particulars</th><th rowSpan={2}>Unit</th><th rowSpan={2}>Alias</th><th colSpan={2}>Opening</th><th colSpan={4}>Inward</th><th colSpan={4}>Outward</th><th colSpan={2}>Closing</th></tr>
                <tr>{F.map(([k, l]) => <th key={k}>{l}</th>)}</tr>
            </thead>
            <tbody>
                {by(rows, 'location').map(([loc, lr]) => (
                    <Fragment key={loc}>
                        <tr><td colSpan={15} className="font-bold">{loc}</td></tr>
                        {by(lr, 'group').map(([g, gr]) => (
                            <Fragment key={g}>
                                <tr><td colSpan={15} className="pl-2 font-semibold italic">{g}</td></tr>
                                {gr.map((r) => <tr key={r.id}><td className="pl-3">{r.name}</td><td className="text-center">{r.unit}</td><td>{r.code}</td>{sums([r], '')}</tr>)}
                                <tr><td colSpan={3} className="text-right font-semibold">Total :</td>{sums(gr, 'font-semibold')}</tr>
                            </Fragment>
                        ))}
                        <tr><td colSpan={3} className="text-right font-bold">Sub Total :</td>{sums(lr, 'font-bold')}</tr>
                    </Fragment>
                ))}
            </tbody>
        </table>
    );
}

/** Each submitted co-efficient of the item: raw materials per unit (with wastage) beside the value-addition heads. */
function CoefficientHistory({ list }) {
    if (!list.length) return <Empty />;
    return list.map((d) => {
        const n = Math.max(d.inputs.length, d.heads.length, 1);
        return (
            <div key={d.id} className="mb-4" style={{ breakInside: 'avoid' }}>
                <div className="mb-1 text-center text-xs font-bold">Name Of Product: {d.item}</div>
                <table className="grid-tbl text-[10px]">
                    <thead>
                        <tr><th rowSpan={2}>SL No</th><th colSpan={5}>Description, quantity and purchase value of all inputs (raw materials and packing materials) used in the supply of one unit of product (including wastage percentage)</th><th colSpan={2}>Description of value addition</th></tr>
                        <tr><th>Description</th><th>Quantity with wastage</th><th>Purchase Value</th><th>Wastage Qty</th><th>Percentage Rate</th><th>Fields of Value addition</th><th>Value</th></tr>
                    </thead>
                    <tbody>
                        <tr><td colSpan={8} className="font-semibold">Process Name: {d.item} &nbsp;|&nbsp; Process SL: {d.number} &nbsp;|&nbsp; Submission Date: {dash(d.date)} &nbsp;|&nbsp; First Delivery Date: {dash(d.effective_date)}</td></tr>
                        {Array.from({ length: n }, (_, i) => {
                            const x = d.inputs[i];
                            const h = d.heads[i];
                            return (
                                <tr key={i}><td className="text-center">{i + 1}</td><td>{x?.name}</td><td className="text-right">{x && `${f6(x.qty)} ${x.unit || ''}`}</td>
                                    <td className="text-right">{x && f6(x.value)}</td><td className="text-right">{x && f6(x.wastage)}</td><td className="text-right">{x && `${x.wastage_pct.toFixed(2)} %`}</td>
                                    <td>{h?.head}</td><td className="text-right">{h && money(h.value)}</td></tr>
                            );
                        })}
                        <tr className="font-bold"><td colSpan={2} className="text-right">Total :</td><td /><td className="text-right">{f6(d.material)}</td><td colSpan={3} /><td className="text-right">{money(d.value_addition)}</td></tr>
                        <tr><td colSpan={8} className="font-bold">Total Price : {money(d.material + d.value_addition)} &nbsp;&nbsp; Declared Sale Price : {money(d.sale_price)}</td></tr>
                    </tbody>
                </table>
            </div>
        );
    });
}

/** Two co-efficients of each item: raw materials per unit under the first and second declaration, and the difference. */
function CompareCoefficient({ items }) {
    if (!items.length) return <Empty />;
    return items.map((it) => (
        <div key={it.item} className="mb-4" style={{ breakInside: 'avoid' }}>
            <div className="mb-1 text-center text-xs font-bold">Name Of Product: {it.item}</div>
            <table className="grid-tbl text-[10px]">
                <thead>
                    <tr><th rowSpan={2}>Raw Material</th><th rowSpan={2}>Unit</th><th colSpan={2}>{it.first.number} ({dash(it.first.date)})</th><th colSpan={2}>{it.second.number} ({dash(it.second.date)})</th><th colSpan={2}>Difference</th></tr>
                    <tr><th>Qty / Unit</th><th>Value</th><th>Qty / Unit</th><th>Value</th><th>Qty</th><th>Value</th></tr>
                </thead>
                <tbody>
                    {it.lines.map((l) => (
                        <tr key={l.name}><td>{l.name}</td><td className="text-center">{l.unit}</td><td className="text-right">{f6(l.a_qty)}</td><td className="text-right">{f6(l.a_value)}</td>
                            <td className="text-right">{f6(l.b_qty)}</td><td className="text-right">{f6(l.b_value)}</td><td className="text-right">{f6(l.d_qty)}</td><td className="text-right">{f6(l.d_value)}</td></tr>
                    ))}
                    {[['Raw Material Cost', 'material'], ['Value Addition', 'value_addition']].map(([l, k]) => (
                        <tr key={k} className="font-semibold"><td colSpan={2}>{l}</td><td /><td className="text-right">{money(it.first[k])}</td><td /><td className="text-right">{money(it.second[k])}</td><td />
                            <td className="text-right">{money(it.second[k] - it.first[k])}</td></tr>
                    ))}
                    <tr className="font-bold"><td colSpan={2}>Total Price</td><td /><td className="text-right">{money(it.first.material + it.first.value_addition)}</td><td />
                        <td className="text-right">{money(it.second.material + it.second.value_addition)}</td><td />
                        <td className="text-right">{money(it.second.material + it.second.value_addition - it.first.material - it.first.value_addition)}</td></tr>
                </tbody>
            </table>
        </div>
    ));
}

const shift = (d) => { const x = new Date(d); x.setFullYear(x.getFullYear() - 1); return x.toLocaleDateString('en-CA'); };

export default function MisReport() {
    const { key } = useParams();
    const def = MIS[key];
    const { me } = useAuth();
    const fy = fyOf(me);
    const to0 = today() < fy.end ? today() : fy.end;
    const [p, setP] = useState({ from: fy.start, to: to0, prev_from: shift(fy.start), prev_to: shift(to0), item_id: '' });
    const [d, setD] = useState(null);
    const [err, setErr] = useState('');
    const [summary, setSummary] = useState(false);
    const [items, setItems] = useState([]);
    useEffect(() => { if (def?.noDates) api.get('/lookups').then((r) => setItems((r.data.items || []).filter((i) => i.item_type !== 'service'))); }, [key]);
    useEffect(() => {
        if (!def) return;
        setD(null); setErr('');
        const params = { from: p.from, to: p.to, ...(def.compare ? { prev_from: p.prev_from, prev_to: p.prev_to } : {}), ...(p.item_id ? { item_id: p.item_id } : {}) };
        api.get(`/mis/${key}`, { params }).then((r) => setD(key === 'vds-payable'
            ? { ...r.data, rows: r.data.rows.map((x) => ({ ...x, bill_challan_no: x.bill_challan_no || x.bill_no, bill_challan_date: x.bill_challan_date || x.bill_date,
                cert_no: x.certificate?.number, cert_date: x.certificate?.date })) } : r.data)).catch((x) => setErr(errorOf(x).message));
    }, [key, p.from, p.to, p.prev_from, p.prev_to, p.item_id]);
    if (!def) return <Empty text="Unknown report" />;
    const empty = d && (def.noDates ? !(d.declarations?.length || d.items?.length) : d.rows.length === 0);
    const portrait = !def.land;

    return (
        <>
            <PageHeader title={def.menu || def.title}><ExportBtn name={key} /><button className="btn-primary" onClick={() => window.print()}>Print</button></PageHeader>
            {def.noDates ? (
                <div className="no-print card mb-4 flex flex-wrap items-end gap-3 p-3">
                    <Field label="Product Name">
                        <select className="input min-w-64" value={p.item_id} onChange={(e) => setP({ ...p, item_id: e.target.value })}>
                            <option value="">All products</option>
                            {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                        </select>
                    </Field>
                </div>
            ) : (
                <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                    {def.compare && <Field label="Compare From"><input type="date" className="input" value={p.prev_from} onChange={(e) => setP({ ...p, prev_from: e.target.value })} /></Field>}
                    {def.compare && <Field label="Compare To"><input type="date" className="input" value={p.prev_to} onChange={(e) => setP({ ...p, prev_to: e.target.value })} /></Field>}
                    {def.group && <Field label="Show"><label className="flex h-9 items-center gap-2 text-sm"><input type="checkbox" checked={summary} onChange={(e) => setSummary(e.target.checked)} /> Summary</label></Field>}
                </DateRange>
            )}
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : empty ? <Empty /> : (
                <div className="overflow-x-auto"><div className={`print-sheet ${portrait ? 'portrait' : ''}`}>
                    <MisHead title={def.title} sub={def.noDates ? null : `${dash(d.from)} To ${dash(d.to)}`} />
                    {key === 'location-stock' ? <LocationStock rows={d.rows} />
                        : key === 'coefficient-history' ? <CoefficientHistory list={d.declarations} />
                            : key === 'comparative-coefficient' ? <CompareCoefficient items={d.items} />
                                : def.compare ? <Compare d={d} fields={def.compare} />
                                    : <Table def={def} rows={d.rows} summary={summary} />}
                </div></div>
            )}
        </>
    );
}

/** MIS menu, by module, in the reference MIS dashboard's order. */
export const MIS_MENU = [
    ['Sales', ['local-sales', 'direct-export', 'deemed-export', 'sales-payable', 'comparative-sales']],
    ['Purchase', ['local-purchase', 'import-purchase', 'lc-purchase', 'rebate-adjustment']],
    ['Stock', ['reconciliation', 'group-reconciliation', 'deviation', 'stock-transfer', 'location-stock', 'comparative-production', 'comparative-coefficient', 'coefficient-history']],
    ['Accounts', ['local-service', 'import-service', 'lc-service', 'vds-payable', 'revenue', 'comparative-service']],
];
export const misLink = (k) => [MIS[k].menu || MIS[k].title, `/mis/${k}`];

export function MisIndex() {
    return (
        <>
            <PageHeader title="MIS Report" />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {MIS_MENU.map(([t, keys]) => (
                    <div key={t} className="card p-4">
                        <div className="mb-2 font-semibold">{t}</div>
                        {keys.map((k) => { const [l, to] = misLink(k); return <Link key={k} className="block py-1 text-sm text-brand-600 hover:underline" to={to}>{l}</Link>; })}
                    </div>
                ))}
            </div>
        </>
    );
}
