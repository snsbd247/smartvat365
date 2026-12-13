import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { VTYPE_SLUG } from './voucherTypes';
import api from '../lib/api';
import { dmy, money } from '../lib/format';
import { PageHeader, Spinner, StatusBadge } from '../components/ui';

const SLUG = VTYPE_SLUG;
const TYPE = { SALES: 'Sales', PURCHASE: 'Purchase', CREDIT_NOTE: 'Credit Note', DEBIT_NOTE: 'Debit Note' };

function Stat({ label, value, tone = 'text-slate-800' }) {
    return (
        <div className="card p-4">
            <div className="text-xs font-medium text-slate-500 uppercase">{label}</div>
            <div className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>Tk {money(value)}</div>
        </div>
    );
}

export default function Dashboard() {
    const [d, setD] = useState(null);
    useEffect(() => { api.get('/reports/dashboard').then((r) => setD(r.data)); }, []);
    if (!d) return <Spinner />;

    return (
        <>
            <PageHeader title="Dashboard" subtitle={`This month: ${dmy(d.period[0])} – ${dmy(d.period[1])}`}>
                <Link to="/vouchers/sales/new" className="btn-primary">+ Sales Invoice</Link>
                <Link to="/vouchers/purchase/new" className="btn-light">+ Purchase</Link>
            </PageHeader>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
                <Stat label="Sales" value={d.sales} />
                <Stat label="Purchase" value={d.purchase} />
                <Stat label="Output VAT" value={d.output_vat} />
                <Stat label="SD" value={d.sd} />
                <Stat label="Input VAT (rebate)" value={d.input_vat} />
                <Stat label="Net Payable" value={d.net_payable} tone={d.net_payable > 0 ? 'text-rose-600' : 'text-emerald-600'} />
            </div>
            {d.drafts > 0 && (
                <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
                    {d.drafts} voucher(s) are waiting for approval.
                </div>
            )}
            <div className="card mt-4">
                <div className="border-b border-slate-200 px-4 py-3 font-semibold">Recent vouchers</div>
                <table className="tbl">
                    <thead><tr><th>Type</th><th>No</th><th>Date</th><th>Party</th><th className="num">Net</th><th>Status</th></tr></thead>
                    <tbody>
                        {d.recent.map((v) => (
                            <tr key={v.id}>
                                <td>{TYPE[v.vtype]}</td>
                                <td><Link className="text-brand-600 hover:underline" to={`/vouchers/${SLUG[v.vtype]}/${v.id}`}>{v.number}</Link></td>
                                <td>{dmy(v.date)}</td><td>{v.party_name}</td>
                                <td className="num">{money(v.net_amount)}</td><td><StatusBadge status={v.status} /></td>
                            </tr>
                        ))}
                        {d.recent.length === 0 && <tr><td colSpan="6" className="py-8 text-center text-slate-400">No vouchers yet. Start with a sales invoice.</td></tr>}
                    </tbody>
                </table>
            </div>
        </>
    );
}
