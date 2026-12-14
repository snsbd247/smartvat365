import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, today } from '../lib/format';
import { DateRange, Empty, ExportBtn, Field, PageHeader, Spinner } from '../components/ui';
import { StatementHead, fyOf } from './Reports';
import { VTYPE_SLUG } from './voucherTypes';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const month = (ym) => (ym ? `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}` : '');

// column helpers: [key, label, type, total?]
const C = (k, l, t = 'text', total = false) => ({ k, l, t, total });
const SALE = [C('date', 'Date', 'date'), C('number', 'Challan No.', 'voucher'), C('location', 'Location'), C('party_name', 'Customer Name'), C('destination', 'Destination'),
    C('vehicle_no', 'Vehicle No.'), C('item', 'Item Name'), C('qty', 'Quantity', 'qty', true), C('rate', 'Rate', 'money'), C('value', 'Total Value', 'money', true),
    C('sd', 'SD', 'money', true), C('vat', 'VAT', 'money', true), C('net', 'Net Amount', 'money', true)];
const PURCH = [C('date', 'Date', 'date'), C('number', 'Voucher No.', 'voucher'), C('item', 'Item Name'), C('hs_code', 'H.S Code'), C('supplier_challan_no', 'VAT Challan No.'),
    C('party_name', 'Supplier Name'), C('party_bin', 'BIN'), C('qty', 'Quantity', 'qty', true), C('rate', 'Rate', 'money'), C('value', 'Value', 'money', true),
    C('sd', 'SD', 'money', true), C('vat', 'VAT', 'money', true), C('rebate', 'Rebate', 'money', true), C('net', 'Total', 'money', true)];
const IMP = [C('date', 'Date', 'date'), C('number', 'Voucher No.', 'voucher'), C('bill_of_entry', 'B/E No.'), C('lc_no', 'L/C No.'), C('item', 'Item Name'), C('hs_code', 'H.S Code'),
    C('party_name', 'Supplier'), C('qty', 'Quantity', 'qty', true), C('value', 'Assessable Value', 'money', true), C('cd', 'CD', 'money', true), C('rd', 'RD', 'money', true),
    C('sd', 'SD', 'money', true), C('vat', 'VAT', 'money', true), C('at', 'AT', 'money', true), C('ait', 'AIT', 'money', true), C('rebate', 'Rebate', 'money', true)];
const SERV = [C('date', 'Date', 'date'), C('number', 'Voucher No.', 'voucher'), C('party_name', 'Service Provider'), C('party_bin', 'BIN'), C('item', 'Service Name'),
    C('value', 'Value', 'money', true), C('vat', 'VAT', 'money', true), C('rebate', 'Rebate', 'money', true), C('net', 'Total', 'money', true)];
const COMP = (extra = []) => [C('month', 'Month', 'month'), C('invoices', 'No. of Lines', 'int', true), C('qty', 'Quantity', 'qty', true), C('value', 'Value', 'money', true),
    C('sd', 'SD', 'money', true), C('vat', 'VAT', 'money', true), ...extra];
const RECON = [C('name', 'Particulars'), C('unit', 'Unit'), C('opening', 'Opening', 'qty', true), C('purchase', 'Purchase', 'qty', true), C('production', 'Production', 'qty', true),
    C('sales_return', 'Sales Return', 'qty', true), C('received', 'Total Received', 'qty', true), C('sales', 'Sales', 'qty', true), C('consumption', 'Consumption', 'qty', true),
    C('purchase_return', 'Purchase Return', 'qty', true), C('disposal', 'Wastage / Disposal', 'qty', true), C('issued', 'Total Issued', 'qty', true),
    C('closing', 'Closing', 'qty', true), C('value', 'Closing Value', 'money', true)];

/** Report definitions: title, columns, optional grouping field, landscape. */
export const MIS = {
    'local-sales': { title: 'Statement of Local Sales', cols: SALE, land: true },
    'direct-export': { title: 'Statement of Direct Export', cols: SALE, land: true },
    'deemed-export': { title: 'Statement of Deemed Export', cols: SALE, land: true },
    'sales-payable': { title: 'Statement of Sales Payable', cols: [C('item', 'Item Name'), C('hs_code', 'H.S Code'), C('unit', 'Unit'), C('qty', 'Quantity', 'qty', true),
        C('value', 'Value', 'money', true), C('sd', 'SD Payable', 'money', true), C('vat', 'VAT Payable', 'money', true), C('payable', 'Total Payable', 'money', true)] },
    'comparative-sales': { title: 'Comparative Sales Statement', cols: COMP() },
    'local-purchase': { title: 'Statement of Local Purchase', cols: PURCH, land: true },
    'import-purchase': { title: 'Statement of Import Purchase', cols: IMP, land: true },
    'lc-purchase': { title: 'Statement of L/C Wise Purchase', cols: IMP.filter((c) => c.k !== 'lc_no'), group: 'lc_no', groupLabel: 'L/C No.', land: true },
    'rebate-adjustment': { title: 'Statement of Rebate Adjustment', cols: [C('date', 'Date', 'date'), C('number', 'Voucher No.', 'voucher'), C('supplier_challan_no', 'Challan / B/E No.'),
        C('party_name', 'Supplier'), C('party_bin', 'BIN'), C('item', 'Item Name'), C('value', 'Value', 'money', true), C('vat', 'VAT Paid', 'money', true),
        C('rebate', 'Rebate Taken', 'money', true), C('not_taken', 'Rebate Not Taken', 'money', true), C('at', 'AT', 'money', true)], land: true },
    'comparative-purchase': { title: 'Comparative Purchase Statement', cols: COMP([C('rebate', 'Rebate', 'money', true)]) },
    'reconciliation': { title: 'Item wise Reconciliation', cols: RECON, group: 'group', land: true },
    'group-reconciliation': { title: 'Group Wise Reconciliation', cols: RECON.filter((c) => c.k !== 'unit'), land: true },
    'deviation': { title: 'Item Wise Deviation', cols: [C('date', 'Date', 'date'), C('production', 'Production No.'), C('product', 'Finished Goods'), C('output', 'Output Qty', 'qty'),
        C('declaration', 'Mushak-4.3 No.'), C('input', 'Raw Material'), C('unit', 'Unit'), C('standard', 'As per Co-efficient', 'qty4', true), C('actual', 'Actual Used', 'qty4', true),
        C('deviation', 'Deviation', 'qty4', true), C('deviation_pct', 'Deviation %', 'pct')], land: true },
    'stock-transfer': { title: 'Location wise Stock Transfer', cols: [C('date', 'Date', 'date'), C('number', 'Transfer No.'), C('vehicle_no', 'Vehicle No.'), C('item', 'Item Name'),
        C('unit', 'Unit'), C('qty', 'Quantity', 'qty', true), C('rate', 'Rate', 'money'), C('value', 'Value', 'money', true), C('tax', 'Tax', 'money', true)],
        group: (r) => `${r.from_location} → ${r.to_location}`, groupLabel: 'From → To' },
    'location-stock': { title: 'Location wise Stock Summary', land: true },
    'negative-stock': { title: 'Negative Stock', cols: [C('name', 'Item Name'), C('unit', 'Unit'), C('closing', 'Closing Qty', 'qty', true), C('rate', 'Rate', 'money'),
        C('value', 'Value', 'money', true)], group: 'location', groupLabel: 'Location' },
    'comparative-production': { title: 'Comparative Production Report', cols: [C('month', 'Month', 'month'), C('runs', 'No. of Production', 'int', true), C('qty', 'Quantity', 'qty', true),
        C('cost', 'Production Cost', 'money', true), C('unit_cost', 'Cost per Unit', 'money')], group: (r) => `${r.name} (${r.unit || ''})`, groupLabel: 'Item' },
    'coefficient-history': { title: 'Co-efficient History Report', cols: [C('number', 'Mushak-4.3 No.'), C('date', 'Date', 'date'), C('effective_date', 'Effective Date', 'date'),
        C('hs_code', 'H.S Code'), C('unit', 'Unit'), C('material', 'Raw Material / Unit', 'money4'), C('value_addition', 'Value Addition / Unit', 'money4'),
        C('cost', 'Cost / Unit', 'money4'), C('sale_price', 'Declared Price', 'money'), C('status', 'Status')], group: 'name', groupLabel: 'Item' },
    'consumption-history': { title: 'Item Wise Consumption History', cols: [C('date', 'Date', 'date'), C('number', 'Production No.'), C('product', 'Finished Goods'),
        C('output', 'Output Qty', 'qty'), C('qty', 'Consumed Qty', 'qty', true), C('rate', 'Rate', 'money'), C('amount', 'Amount', 'money', true)],
        group: (r) => `${r.name} (${r.unit || ''})`, groupLabel: 'Raw Material' },
    'local-service': { title: 'Statement of Local Service', cols: SERV, land: true },
    'import-service': { title: 'Statement of Import Service', cols: SERV, land: true },
    'comparative-service': { title: 'Comparative Service Statement', cols: COMP([C('rebate', 'Rebate', 'money', true)]) },
    'revenue': { title: 'Revenue Statement', cols: [C('month', 'Month', 'month'), C('sales', 'Sales Value', 'money', true), C('output_vat', 'Output VAT', 'money', true),
        C('sd', 'SD', 'money', true), C('rebate', 'Input Rebate', 'money', true), C('net_vat', 'Net VAT', 'money', true), C('vat_deposit', 'VAT Deposited', 'money', true),
        C('sd_deposit', 'SD Deposited', 'money', true), C('other_deposit', 'Other Deposits', 'money', true)] },
};

function fmt(c, r) {
    const v = r[c.k];
    if (c.t === 'date') return dmy(v);
    if (c.t === 'month') return month(v);
    if (c.t === 'money') return v || v === 0 ? money(v) : '';
    if (c.t === 'money4' || c.t === 'qty4') return v || v === 0 ? Number(v).toFixed(4) : '';
    if (c.t === 'qty') return qty(v);
    if (c.t === 'pct') return v === null || v === undefined ? '' : `${v}%`;
    if (c.t === 'voucher') return r.voucher_id ? <Link className="hover:underline" to={`/vouchers/${VTYPE_SLUG[r.vtype]}/${r.voucher_id}`}>{v}</Link> : v;
    return v ?? '';
}
const num = (c) => !['text', 'date', 'month', 'voucher'].includes(c.t);

function Grid({ cols, rows }) {
    const tot = (rs, label = 'Total :') => <>{cols.map((c, i) => <td key={c.k} className={num(c) ? 'text-right' : ''}>{i === 0 ? label : c.total ? (c.t === 'qty' ? qty : c.t.endsWith('4') ? (x) => x.toFixed(4) : c.t === 'int' ? String : money)(rs.reduce((a, r) => a + Number(r[c.k] || 0), 0)) : ''}</td>)}</>;
    return { tot, body: (rs) => rs.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.k} className={num(c) ? 'text-right whitespace-nowrap' : ''}>{fmt(c, r)}</td>)}</tr>) };
}

export default function MisReport() {
    const { key } = useParams();
    const def = MIS[key];
    const { me } = useAuth();
    const fy = fyOf(me);
    const [p, setP] = useState({ from: fy.start, to: today() < fy.end ? today() : fy.end });
    const [d, setD] = useState(null);
    const [err, setErr] = useState('');
    const [summary, setSummary] = useState(false);
    useEffect(() => {
        if (!def) return;
        setD(null); setErr('');
        api.get(`/mis/${key}`, { params: p }).then((r) => setD(r.data)).catch((x) => setErr(errorOf(x).message));
    }, [key, p.from, p.to]);
    const groups = useMemo(() => {
        if (!d || !def?.group) return null;
        const f = typeof def.group === 'function' ? def.group : (r) => r[def.group] || '-';
        const m = new Map();
        d.rows.forEach((r) => { const k = f(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
        return [...m.entries()];
    }, [d, def]);
    if (!def) return <Empty text="Unknown report" />;
    const cols = def.cols;
    const g = cols ? Grid({ cols, rows: d?.rows || [] }) : null;

    return (
        <>
            <PageHeader title={def.title}><ExportBtn name={key} /><button className="btn-primary" onClick={() => window.print()}>Print</button></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP}>
                {def.group && <Field label="Show"><label className="flex h-9 items-center gap-2 text-sm"><input type="checkbox" checked={summary} onChange={(e) => setSummary(e.target.checked)} /> Summary only</label></Field>}
            </DateRange>
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : d.rows.length === 0 ? <Empty /> : (
                <div className="overflow-x-auto"><div className={`print-sheet ${def.land ? '' : 'portrait'}`}>
                    <StatementHead title={def.title} sub={`${dmy(d.from)} To ${dmy(d.to)}`} />
                    {key === 'location-stock' ? <LocationStock d={d} /> : (
                        <table className="grid-tbl text-[10px]">
                            <thead><tr>{groups && summary && <th className="text-left">{def.groupLabel || 'Group'}</th>}
                                {(groups && summary ? cols.filter((c) => c.total) : cols).map((c) => <th key={c.k}>{c.l}</th>)}</tr></thead>
                            <tbody>
                                {!groups ? g.body(d.rows) : summary ? groups.map(([k, rs]) => (
                                    <tr key={k}><td>{k}</td>{cols.filter((c) => c.total).map((c) => <td key={c.k} className="text-right">{fmt({ ...c, t: c.t === 'int' ? 'text' : c.t }, { [c.k]: rs.reduce((a, r) => a + Number(r[c.k] || 0), 0) })}</td>)}</tr>
                                )) : groups.map(([k, rs]) => (
                                    <Fragment key={k}>
                                        <tr><td colSpan={cols.length} className="font-bold">{def.groupLabel ? `${def.groupLabel}: ` : ''}{k}</td></tr>
                                        {g.body(rs)}
                                        {cols.some((c) => c.total) && <tr className="font-semibold">{g.tot(rs)}</tr>}
                                    </Fragment>
                                ))}
                                {cols.some((c) => c.total) && !(groups && summary) && <tr className="font-bold">{Grid({ cols }).tot(d.rows, groups ? 'Grand Total :' : 'Total :')}</tr>}
                                {groups && summary && <tr className="font-bold"><td>Grand Total :</td>{cols.filter((c) => c.total).map((c) => <td key={c.k} className="text-right">{fmt({ ...c, t: c.t === 'int' ? 'text' : c.t }, { [c.k]: d.rows.reduce((a, r) => a + Number(r[c.k] || 0), 0) })}</td>)}</tr>}
                            </tbody>
                        </table>
                    )}
                </div></div>
            )}
        </>
    );
}

function LocationStock({ d }) {
    return (
        <table className="grid-tbl text-[10px]">
            <thead><tr><th className="text-left">Item Name</th><th>Unit</th>{d.locations.map((l) => <th key={l.id}>{l.name}</th>)}<th>Total Qty</th><th>Rate</th><th>Value</th></tr></thead>
            <tbody>
                {d.rows.map((r) => (
                    <tr key={r.id}><td>{r.name}</td><td className="text-center">{r.unit}</td>
                        {d.locations.map((l) => <td key={l.id} className="text-right">{qty(r.locations[l.id] || 0)}</td>)}
                        <td className="text-right font-semibold">{qty(r.closing)}</td><td className="text-right">{money(r.rate)}</td><td className="text-right">{money(r.value)}</td></tr>
                ))}
                <tr className="font-bold"><td colSpan={2 + d.locations.length + 2}>Total :</td><td className="text-right">{money(d.rows.reduce((a, r) => a + r.value, 0))}</td></tr>
            </tbody>
        </table>
    );
}

/** MIS Report menu page: every statement by module, as the reference MIS dashboard. */
export function MisIndex() {
    const sec = [
        ['Sales', ['local-sales', 'direct-export', 'deemed-export', 'sales-payable', 'comparative-sales']],
        ['Purchase', ['local-purchase', 'import-purchase', 'lc-purchase', 'rebate-adjustment', 'comparative-purchase']],
        ['Stock', ['reconciliation', 'group-reconciliation', 'deviation', 'stock-transfer', 'location-stock', 'negative-stock', 'comparative-production', 'coefficient-history', 'consumption-history']],
        ['Accounts', ['local-service', 'import-service', 'comparative-service', 'revenue']],
    ];
    return (
        <>
            <PageHeader title="MIS Report" />
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {sec.map(([t, keys]) => (
                    <div key={t} className="card p-4">
                        <div className="mb-2 font-semibold">{t}</div>
                        {keys.map((k) => <Link key={k} className="block py-1 text-sm text-brand-600 hover:underline" to={`/mis/${k}`}>{MIS[k].title}</Link>)}
                        {t === 'Accounts' && <Link className="block py-1 text-sm text-brand-600 hover:underline" to="/vds/register">Statement of VDS Payable</Link>}
                    </div>
                ))}
            </div>
        </>
    );
}
