import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, monthStart, qty, today } from '../lib/format';
import { DateRange, Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner } from '../components/ui';
import { VTYPE_SLUG } from './voucherTypes';

const TYPE_NAME = { SALES: 'Sales', PURCHASE: 'Purchase', IMPORT: 'Import', CREDIT_NOTE: 'Credit Note', DEBIT_NOTE: 'Debit Note', PAYMENT: 'Payment', RECEIPT: 'Receipt', JOURNAL: 'Journal', CONTRA: 'Contra' };
const vlink = (r) => `/vouchers/${VTYPE_SLUG[r.vtype]}/${r.voucher_id}`;
const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] || 0), 0);

function useData(url, params, ready = true) {
    const [d, setD] = useState(null);
    const [err, setErr] = useState('');
    const key = JSON.stringify(params);
    useEffect(() => {
        if (!ready) return;
        setD(null); setErr('');
        api.get(url, { params }).then((r) => setD(r.data)).catch((x) => setErr(errorOf(x).message));
    }, [url, key, ready]);
    return [d, err];
}

/** Company name, address and BIN over the report title, as on the printed books. */
function BookHead({ title, from, to }) {
    const { me } = useAuth();
    const c = me.company || {};
    return (
        <div className="mb-3 text-center">
            <div className="text-lg font-bold">{c.name}</div>
            <div className="text-xs">{c.address}</div>
            <div className="text-xs">BIN : {c.bin}</div>
            <div className="mt-1 font-semibold">{title}</div>
            <div className="text-xs">From {dmy(from)} To {dmy(to)}</div>
        </div>
    );
}

const Print = () => <button className="btn-primary" onClick={() => window.print()}>Print</button>;

/** Sales Register / Purchase Register: voucher-wise, notes shown negative. */
export function Register() {
    const { kind } = useParams();
    const sales = kind === 'sales';
    const [p, setP] = useState({ from: monthStart(), to: today(), party_id: '' });
    const [parties, setParties] = useState([]);
    useEffect(() => { api.get('/lookups').then((r) => setParties(sales ? r.data.customers || [] : r.data.suppliers || [])); }, [sales]);
    const [d, err] = useData(`/reports/register/${kind}`, p);
    const title = sales ? 'Sales Register' : 'Purchase Register';
    const cols = sales
        ? [['qty', 'Qty', qty], ['value', 'Value', money], ['sd', 'SD', money], ['vat', 'VAT', money], ['total', 'Total', money]]
        : [['qty', 'Qty', qty], ['value', 'Value', money], ['cd', 'CD', money], ['rd', 'RD', money], ['sd', 'SD', money], ['vat', 'VAT', money],
            ['at', 'AT', money], ['rebate', 'Rebate', money], ['total', 'Total', money]];
    return (
        <>
            <PageHeader title={title} subtitle="Voucher-wise; credit / debit notes are shown as minus">{d && <><ExportBtn name={kind + '-register'} /><Print /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label={sales ? 'Customer' : 'Supplier'} className="w-72">
                    <SearchSelect options={[{ value: '', label: 'All' }, ...parties.map((x) => ({ value: x.id, label: x.name }))]} value={p.party_id} onChange={(v) => setP({ ...p, party_id: v || '' })} placeholder="All" />
                </Field>
            </DateRange>
            {err ? <div className="text-rose-600">{err}</div> : !d ? <Spinner /> : (
                <div className="overflow-x-auto"><div className="print-sheet">
                    <BookHead title={title} from={d.from} to={d.to} />
                    <table className="grid-tbl text-[12px]">
                        <thead><tr><th>SL</th><th>Date</th><th>Voucher No</th><th>Type</th>{!sales && <th>Challan / B/E No</th>}<th>{sales ? 'Customer' : 'Supplier'}</th><th>BIN</th>
                            {cols.map(([k, h]) => <th key={k}>{h}</th>)}</tr></thead>
                        <tbody>
                            {d.rows.length === 0 && <tr><td colSpan={20} className="text-center">Nil</td></tr>}
                            {d.rows.map((r, i) => (
                                <tr key={r.voucher_id}>
                                    <td className="text-center">{i + 1}</td><td className="whitespace-nowrap">{dmy(r.date)}</td>
                                    <td className="whitespace-nowrap"><Link className="no-underline" to={vlink(r)}>{r.number}</Link></td><td>{TYPE_NAME[r.vtype]}</td>
                                    {!sales && <td>{r.challan_no}</td>}<td>{r.party_name}</td><td>{r.party_bin}</td>
                                    {cols.map(([k, , f]) => <td key={k} className="text-right">{f(r[k])}</td>)}
                                </tr>
                            ))}
                            <tr className="font-semibold"><td colSpan={sales ? 6 : 7} className="text-right">Total</td>
                                {cols.map(([k, , f]) => <td key={k} className="text-right">{f(sum(d.rows, k))}</td>)}</tr>
                        </tbody>
                    </table>
                </div></div>
            )}
        </>
    );
}

/** Day Book: every voucher of the period with its Dr / Cr lines. */
export function DayBook() {
    const [p, setP] = useState({ from: today(), to: today(), vtype: '' });
    const [d, err] = useData('/reports/day-book', p);
    return (
        <>
            <PageHeader title="Day Book">{d && <><ExportBtn name="day-book" /><Print /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={(x) => setP({ ...p, ...x })}>
                <Field label="Voucher type">
                    <select className="input w-44" value={p.vtype} onChange={(e) => setP({ ...p, vtype: e.target.value })}>
                        <option value="">All</option>{Object.entries(TYPE_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                </Field>
            </DateRange>
            {err ? <div className="text-rose-600">{err}</div> : !d ? <Spinner /> : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <BookHead title="Day Book" from={d.from} to={d.to} />
                    <table className="grid-tbl">
                        <thead><tr><th>Date</th><th>Voucher No</th><th>Type</th><th>Particulars</th><th>Debit</th><th>Credit</th></tr></thead>
                        <tbody>
                            {d.rows.length === 0 && <tr><td colSpan="6" className="text-center">Nil</td></tr>}
                            {d.rows.map((r) => (
                                <Fragment key={r.voucher_id}>
                                    {r.entries.map((e, j) => (
                                        <tr key={j}>
                                            {j === 0 && <><td rowSpan={r.entries.length + 1} className="whitespace-nowrap">{dmy(r.date)}</td>
                                                <td rowSpan={r.entries.length + 1} className="whitespace-nowrap"><Link className="no-underline" to={vlink(r)}>{r.number}</Link></td>
                                                <td rowSpan={r.entries.length + 1}>{TYPE_NAME[r.vtype]}</td></>}
                                            <td className={e.credit ? 'pl-6' : ''}>{e.credit ? 'To ' : ''}{e.ledger}</td>
                                            <td className="text-right">{e.debit ? money(e.debit) : ''}</td><td className="text-right">{e.credit ? money(e.credit) : ''}</td>
                                        </tr>
                                    ))}
                                    <tr><td colSpan="3" className="text-[11px] italic">{r.party_name ? `${r.party_name}. ` : ''}{r.narration}</td></tr>
                                </Fragment>
                            ))}
                            <tr className="font-semibold"><td colSpan="4" className="text-right">Total</td>
                                <td className="text-right">{money(sum(d.rows, 'amount'))}</td><td className="text-right">{money(sum(d.rows, 'amount'))}</td></tr>
                        </tbody>
                    </table>
                </div></div>
            )}
        </>
    );
}

/** Cash Book / Bank Book: one section per cash or bank ledger. */
export function CashBook() {
    const { kind } = useParams();
    const [p, setP] = useState({ from: monthStart(), to: today() });
    const [d, err] = useData(`/reports/cash-book/${kind}`, p);
    const title = kind === 'bank' ? 'Bank Book' : 'Cash Book';
    const dc = (v) => `${money(Math.abs(v))} ${v >= 0 ? 'Dr' : 'Cr'}`;
    return (
        <>
            <PageHeader title={title}>{d && <><ExportBtn name={kind + '-book'} /><Print /></>}</PageHeader>
            <DateRange from={p.from} to={p.to} onChange={setP} />
            {err ? <div className="text-rose-600">{err}</div> : !d ? <Spinner /> : d.books.length === 0 ? <Empty text={`No ${kind} ledger has a balance or entry in this period`} /> : (
                <div className="overflow-x-auto"><div className="print-sheet portrait">
                    <BookHead title={title} from={d.from} to={d.to} />
                    {d.books.map((b) => (
                        <div key={b.ledger.id} className="mb-5">
                            <div className="mb-1 font-semibold">{b.ledger.name}</div>
                            <table className="grid-tbl">
                                <thead><tr><th>Date</th><th>Voucher No</th><th>Particulars</th><th>Receipt (Dr)</th><th>Payment (Cr)</th><th>Balance</th></tr></thead>
                                <tbody>
                                    <tr className="font-semibold"><td>{dmy(d.from)}</td><td colSpan="4">Opening Balance</td><td className="text-right">{dc(b.opening)}</td></tr>
                                    {b.rows.map((r, i) => (
                                        <tr key={i}>
                                            <td className="whitespace-nowrap">{dmy(r.date)}</td>
                                            <td className="whitespace-nowrap"><Link className="no-underline" to={vlink(r)}>{r.number}</Link></td>
                                            <td>{r.particulars}{r.narration ? <div className="text-[10px] italic">{r.narration}</div> : null}</td>
                                            <td className="text-right">{r.debit ? money(r.debit) : ''}</td><td className="text-right">{r.credit ? money(r.credit) : ''}</td>
                                            <td className="text-right whitespace-nowrap">{dc(r.balance)}</td>
                                        </tr>
                                    ))}
                                    <tr className="font-semibold"><td colSpan="3" className="text-right">Total / Closing Balance</td>
                                        <td className="text-right">{money(sum(b.rows, 'debit'))}</td><td className="text-right">{money(sum(b.rows, 'credit'))}</td>
                                        <td className="text-right">{dc(b.closing)}</td></tr>
                                </tbody>
                            </table>
                        </div>
                    ))}
                </div></div>
            )}
        </>
    );
}
