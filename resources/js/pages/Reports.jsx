import { Fragment, useEffect, useMemo, useState } from 'react';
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
    const { me } = useAuth();
    const [rows] = useReport('/reports/stock-summary', p);
    const total = (rows || []).reduce((a, r) => a + r.value, 0);
    return (
        <>
            <PageHeader title="Stock Summary"><ExportBtn name="stock-summary" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Location">
                    <select className="input" value={p.location_id} onChange={(e) => setP({ ...p, location_id: e.target.value })}>
                        <option value="">All locations</option>{me.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                </Field>
            </DateRange>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>Code</th><th>Item</th><th>Unit</th><th className="num">Opening</th><th className="num">Inward</th>
                            <th className="num">Outward</th><th className="num">Closing</th><th className="num">Avg Rate</th><th className="num">Value</th></tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} className={r.closing < 0 ? 'bg-rose-50' : r.low ? 'bg-amber-50' : ''}>
                                    <td>{r.code}</td><td>{r.name}</td><td>{r.unit}</td>
                                    <td className="num">{qty(r.opening)}</td><td className="num">{qty(r.inward)}</td><td className="num">{qty(r.outward)}</td>
                                    <td className="num font-medium">{qty(r.closing)}</td><td className="num">{money(r.rate)}</td><td className="num">{money(r.value)}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="8" className="px-3 py-2 text-right">Total stock value</td><td className="num px-3">{money(total)}</td></tr></tfoot>
                    </table>
                )}
            </div>
            <p className="no-print mt-2 text-xs text-slate-500">Amber = at/below reorder level, red = negative stock. Value uses weighted average of opening and purchase cost.</p>
        </>
    );
}

/** Mushak-6.2.1: purchases and sales of a traded item in one register, with stock qty and value */
function Book621({ d, from }) {
    const P = ['PURCHASE', 'IMPORT', 'DEBIT_NOTE'];
    const blank = (n) => Array.from({ length: n }).map((_, i) => <td key={i}></td>);
    const side = (r) => [
        <td key="n"><Link className="no-underline" to={`/vouchers/${SLUG[r.vtype]}/${r.voucher_id}`}>{r.challan_no}</Link>{r.vtype.endsWith('NOTE') ? ` (${r.vtype === 'DEBIT_NOTE' ? 'DN' : 'CN'})` : ''}</td>,
        <td key="d">{dmy(r.challan_date)}</td>, <td key="p">{r.party_name}</td>, <td key="b">{r.party_bin}</td>,
        <td key="q" className="text-right">{qty(Math.abs(r.qty))}</td>, <td key="v" className="text-right">{money(r.value)}</td>,
        <td key="s" className="text-right">{money(r.sd)}</td>, <td key="t" className="text-right">{money(r.vat)}</td>,
    ];
    let prevQ = d.opening_qty; let prevV = d.opening_value;
    return (
        <table className="grid-tbl">
            <thead>
                <tr><th rowSpan="2">SL</th><th rowSpan="2">Date</th><th colSpan="2">Opening Stock</th><th colSpan="8">Purchase</th><th colSpan="8">Sale</th><th colSpan="2">Closing Stock</th></tr>
                <tr><th>Qty</th><th>Value</th>
                    <th>Challan No</th><th>Date</th><th>Seller</th><th>BIN</th><th>Qty</th><th>Value</th><th>SD</th><th>VAT</th>
                    <th>Invoice No</th><th>Date</th><th>Buyer</th><th>BIN</th><th>Qty</th><th>Value</th><th>SD</th><th>VAT</th>
                    <th>Qty</th><th>Value</th></tr>
            </thead>
            <tbody>
                <tr className="font-semibold"><td></td><td>{dmy(from)}</td><td className="text-right">{qty(d.opening_qty)}</td><td className="text-right">{money(d.opening_value)}</td>
                    <td colSpan="16">Opening Balance</td><td className="text-right">{qty(d.opening_qty)}</td><td className="text-right">{money(d.opening_value)}</td></tr>
                {d.rows.map((r, i) => {
                    const oq = prevQ; const ov = prevV; prevQ = r.balance; prevV = r.stock_value;
                    const purchase = P.includes(r.vtype);
                    return (
                        <tr key={i}>
                            <td className="text-center">{i + 1}</td><td>{dmy(r.date)}</td>
                            <td className="text-right">{qty(oq)}</td><td className="text-right">{money(ov)}</td>
                            {r.vtype === 'PRODUCTION'
                                ? <td colSpan="16" className="italic"><Link className="no-underline" to={`/productions/${r.voucher_id}`}>{r.number}</Link> · {r.qty > 0 ? 'Produced' : 'Used in production'} · {qty(Math.abs(r.qty))}</td>
                                : r.vtype === 'DISPOSAL'
                                ? <td colSpan="16" className="italic"><Link className="no-underline" to={`/disposals/${r.voucher_id}`}>{r.number}</Link> · Disposed (Mushak-4.4 / 4.5) · {qty(Math.abs(r.qty))}</td>
                                : <>{purchase ? side(r) : blank(8)}{purchase ? blank(8) : side(r)}</>}
                            <td className="text-right">{qty(r.balance)}</td><td className="text-right">{money(r.stock_value)}</td>
                        </tr>
                    );
                })}
                <tr className="font-semibold"><td colSpan="20" className="text-right">Closing Stock</td><td className="text-right">{qty(d.closing_qty)}</td><td className="text-right">{money(d.closing_value)}</td></tr>
            </tbody>
        </table>
    );
}

/** Mushak-6.1 (purchase book) and Mushak-6.2 (sales book), item-wise */
export function MushakBook() {
    const { form } = useParams();
    const is61 = form === '6.1';
    const is621 = form === '6.2.1';
    const { me } = useAuth();
    const [items, setItems] = useState([]);
    const [p, setP] = useState({ from: monthStart(), to: today(), item_id: '' });
    useEffect(() => { api.get('/lookups').then((r) => setItems(r.data.items)); }, []);
    const [d, err] = useReport(`/reports/mushak/${form}`, p, !!p.item_id);
    const opts = useMemo(() => items.filter((i) => i.item_type !== 'service').map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code })), [items]);
    const c = me.company;

    return (
        <>
            <PageHeader title={is621 ? 'Mushak-6.2.1 Purchase-Sales Book' : is61 ? 'Mushak-6.1 Purchase Book' : 'Mushak-6.2 Sales Book'}>{d && <><ExportBtn name={`mushak-${form}-${d.item.code}`} /><PrintBtn /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Item" className="w-80"><SearchSelect options={opts} value={p.item_id} onChange={(v) => setP({ ...p, item_id: v })} /></Field>
            </DateRange>
            {!p.item_id ? <Empty text="Select an item" /> : err ? <div className="text-rose-600">{err}</div> : !d ? <Spinner /> : (
                <div className="overflow-x-auto"><div className="print-sheet">
                    <div className="relative mb-3 text-center">
                        <div className="absolute top-0 right-0 rounded border border-black px-2 py-0.5 font-semibold">MUSHAK-{form}</div>
                        <div>Government of the People's Republic of Bangladesh, National Board of Revenue</div>
                        <div className="text-lg font-bold">{is621 ? 'PURCHASE-SALES BOOK' : is61 ? 'PURCHASE BOOK' : 'SALES BOOK'}</div>
                        <div className="text-xs">[{is621 ? 'For registered persons engaged in trading; see clauses (a) and (b) of sub-rule (1) of rule 40' : `See clause (${is61 ? 'a' : 'b'}) of sub-rule (1) of rule 40`}]</div>
                        <div className="mt-2">Name of Registered Person: {c.name} · BIN: {c.bin}</div>
                        <div>Item: <b>{d.item.name}</b> · HS Code: {d.item.hs_code} · Unit: {d.item.unit.name} · Period: {dmy(p.from)} to {dmy(p.to)}</div>
                    </div>
                    {is621 ? <Book621 d={d} from={p.from} /> : <table className="grid-tbl">
                        <thead>
                            <tr>
                                <th>SL</th><th>Date</th><th>Opening Stock (Qty)</th>
                                <th>{is61 ? 'Seller' : 'Buyer'} Name</th><th>Address</th><th>BIN</th>
                                <th>Challan No</th><th>Challan Date</th><th>Description</th>
                                <th>Quantity</th><th>Value (excl. taxes)</th><th>SD</th><th>VAT</th>
                                {is61 && <th>Rebatable VAT</th>}
                                <th>Closing Stock (Qty)</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr className="font-semibold"><td></td><td>{dmy(p.from)}</td><td className="text-right">{qty(d.opening_qty)}</td><td colSpan={is61 ? 11 : 10}>Opening Balance</td><td className="text-right">{qty(d.opening_qty)}</td></tr>
                            {d.rows.map((r, i) => (
                                <tr key={i} className={r.in_book ? '' : 'text-gray-500 italic'}>
                                    <td className="text-center">{i + 1}</td><td>{dmy(r.date)}</td><td className="text-right">{qty(r.balance - r.qty)}</td>
                                    <td>{r.in_book ? r.party_name : ({ SALES: 'Sales', PURCHASE: 'Purchase', IMPORT: 'Import', CREDIT_NOTE: 'Sales Return', DEBIT_NOTE: 'Purchase Return', DISPOSAL: 'Disposal / Damage', PRODUCTION: r.qty > 0 ? 'Produced' : 'Used in production' })[r.vtype]}</td>
                                    <td>{r.in_book ? r.party_address : ''}</td><td>{r.in_book ? (r.party_bin || '') : ''}</td>
                                    <td><Link className="no-underline" to={r.vtype === 'DISPOSAL' ? `/disposals/${r.voucher_id}` : r.vtype === 'PRODUCTION' ? `/productions/${r.voucher_id}` : `/vouchers/${SLUG[r.vtype]}/${r.voucher_id}`}>{r.challan_no}</Link></td><td>{dmy(r.challan_date)}</td>
                                    <td>{({ SALES: 'Sales', PURCHASE: 'Purchase', IMPORT: 'Import', CREDIT_NOTE: 'Credit Note', DEBIT_NOTE: 'Debit Note', DISPOSAL: 'Disposal / Damage (4.4 / 4.5)', PRODUCTION: 'Production' })[r.vtype]}</td>
                                    <td className="text-right">{qty(Math.abs(r.qty))}</td>
                                    <td className="text-right">{r.in_book ? money(r.value) : ''}</td>
                                    <td className="text-right">{r.in_book ? money(r.sd) : ''}</td>
                                    <td className="text-right">{r.in_book ? money(r.vat) : ''}</td>
                                    {is61 && <td className="text-right">{r.in_book ? money(r.rebate) : ''}</td>}
                                    <td className="text-right">{qty(r.balance)}</td>
                                </tr>
                            ))}
                            <tr className="font-semibold"><td colSpan={is61 ? 14 : 13} className="text-right">Closing Stock</td><td className="text-right">{qty(d.closing_qty)}</td></tr>
                        </tbody>
                    </table>}
                    {!is621 && <p className="no-print mt-2 font-sans text-xs text-slate-500">Grey rows are other stock movements (sales/returns) shown so the running stock is correct.</p>}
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

export function TrialBalance() {
    const [to, setTo] = useState(today());
    const [d] = useReport('/reports/trial-balance', { to });
    const diff = d ? Math.round((d.total_debit - d.total_credit) * 100) / 100 : 0;
    return (
        <>
            <PageHeader title="Trial Balance"><ExportBtn name="trial-balance" /><PrintBtn /></PageHeader>
            <div className="no-print card mb-4 flex gap-3 p-3"><Field label="As on"><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
            {!d ? <Spinner /> : (
                <div className="card overflow-x-auto">
                    <table className="tbl">
                        <thead><tr><th>Ledger</th><th>Group</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
                        <tbody>{d.rows.map((r) => <tr key={r.id}><td>{r.name}</td><td className="text-slate-500">{r.group}</td><td className="num">{r.debit ? money(r.debit) : ''}</td><td className="num">{r.credit ? money(r.credit) : ''}</td></tr>)}</tbody>
                        <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="2" className="px-3 py-2">Total</td><td className="num px-3">{money(d.total_debit)}</td><td className="num px-3">{money(d.total_credit)}</td></tr></tfoot>
                    </table>
                    {diff !== 0 && <div className="border-t bg-amber-50 px-4 py-2 text-sm text-amber-800">Difference {money(diff)}: opening balances are not balanced yet (enter capital / opening stock ledgers so debits equal credits).</div>}
                </div>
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
    const Part = ({ title, who, rows }) => (
        <>
            <div className="mt-4 mb-1 font-semibold">{title}</div>
            <table className="grid-tbl">
                <thead>
                    <tr><th className="w-8">SL</th><th>{who} Name</th><th>{who} BIN</th><th>{who} Address</th><th>Invoice No</th><th>Invoice Date</th>
                        <th>Value incl. SD (Tk)</th><th>VAT (Tk)</th><th>Total Value (Tk)</th></tr>
                    <tr className="text-[10px]">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <th key={n}>({n})</th>)}</tr>
                </thead>
                <tbody>
                    {rows.length === 0 && <tr><td colSpan="9" className="text-center">Nil</td></tr>}
                    {rows.map((r, i) => (
                        <tr key={r.voucher_id}>
                            <td className="text-center">{i + 1}</td><td>{r.party_name}</td><td>{r.party_bin}</td><td>{r.party_address}</td>
                            <td><Link className="no-underline" to={`/vouchers/${SLUG[r.vtype]}/${r.voucher_id}`}>{r.invoice_no}</Link></td><td>{dmy(r.invoice_date)}</td>
                            <td className="text-right">{money(r.value)}</td><td className="text-right">{money(r.vat)}</td><td className="text-right">{money(r.total)}</td>
                        </tr>
                    ))}
                    {rows.length > 0 && <tr className="font-semibold"><td colSpan="6" className="text-right">Total</td>
                        {['value', 'vat', 'total'].map((k) => <td key={k} className="text-right">{money(rows.reduce((a, r) => a + r[k], 0))}</td>)}</tr>}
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
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <div className="relative mb-3 text-center">
                        <div className="absolute top-0 right-0 rounded border border-black px-2 py-0.5 font-semibold">MUSHAK-6.10</div>
                        <div>Government of the People's Republic of Bangladesh, National Board of Revenue</div>
                        <div className="text-lg font-bold">INFORMATION OF PURCHASE AND SALE INVOICES ABOVE TK {money(d.threshold).replace('.00', '')}</div>
                        <div className="text-xs">[See rule 42]</div>
                        <div className="mt-2">Name of Registered Person: {c.name} · BIN: {c.bin} · Tax period: {dmy(d.from)} to {dmy(d.to)}</div>
                    </div>
                    <Part title="Part 1: Purchase" who="Seller" rows={d.purchases} />
                    <Part title="Part 2: Sale" who="Buyer" rows={d.sales} />
                    <div className="mt-10 flex justify-end"><div className="w-56 border-t border-black pt-1 text-center text-xs">Signature &amp; Seal</div></div>
                </div></div>
            )}
        </>
    );
}

/* ---------------- Final accounts ---------------- */
const amt = (v) => (v < 0 ? `(${money(-v)})` : money(v));
function fyOf(me) {
    const y = me.years?.find((x) => String(x.id) === String(me.year_id)) || me.years?.[0];
    const local = (v) => (v ? new Date(v).toLocaleDateString('en-CA') : null);   // dates come as UTC timestamps
    return { start: local(y?.start_date) || monthStart(), end: local(y?.end_date) || today() };
}
function StatementHead({ title, sub }) {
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
    return (
        <>
            <PageHeader title="Profit & Loss Account"><ExportBtn name="profit-loss" /><PrintBtn /></PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP} />
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : (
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
    return (
        <>
            <PageHeader title="Balance Sheet"><ExportBtn name="balance-sheet" /><PrintBtn /></PageHeader>
            <div className="no-print card mb-4 flex gap-3 p-3"><Field label="As on"><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
            {err ? <div className="card p-4 text-rose-600">{err}</div> : !d ? <Spinner /> : (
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
