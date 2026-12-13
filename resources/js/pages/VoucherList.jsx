import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money } from '../lib/format';
import { Empty, ExportBtn, Field, PageHeader, Spinner, StatusBadge } from '../components/ui';
import { VTYPES } from './voucherTypes';

export default function VoucherList() {
    const { slug } = useParams();
    const t = VTYPES[slug];
    const { can, me } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ q: '', from: '', to: '', status: '' });

    useEffect(() => {
        setRows(null);
        const h = setTimeout(() => api.get(`/vouchers/${slug}`, { params: f }).then((r) => setRows(r.data)), 250);
        return () => clearTimeout(h);
    }, [slug, f, me.year_id]);

    const sum = (k) => (rows || []).filter((r) => r.status !== 'cancelled').reduce((a, r) => a + Number(r[k]), 0);

    return (
        <>
            <PageHeader title={`${t.title}${t.form ? ` (${t.form})` : ''}`}>
                {rows?.length > 0 && <ExportBtn name={slug} />}
                {can('operator') && <Link to={`/vouchers/${slug}/new`} className="btn-primary">+ New {t.title}</Link>}
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Search"><input className="input w-56" placeholder="No / party / BIN" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Field>
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
                <Field label="Status">
                    <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                        <option value="">All</option><option value="draft">Draft</option><option value="approved">Approved</option><option value="cancelled">Cancelled</option>
                    </select>
                </Field>
            </div>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        {t.accounts ? <>
                        <thead><tr><th>Voucher No</th><th>Date</th><th>Particulars</th><th>Reference</th><th>Branch</th><th className="num">Amount</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} className={r.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link className="font-medium text-brand-600 hover:underline" to={`/vouchers/${slug}/${r.id}`}>{r.number}</Link></td>
                                    <td>{dmy(r.date)}</td><td>{r.party_name}</td><td>{r.reference}</td><td>{r.branch?.name}</td>
                                    <td className="num font-medium">{money(r.net_amount)}</td><td><StatusBadge status={r.status} /></td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="5" className="px-3 py-2">Total ({rows.length})</td><td className="num px-3">{money(sum('net_amount'))}</td><td></td></tr></tfoot>
                        </> : <>
                        <thead><tr><th>Voucher No</th><th>Date</th><th>{t.partyLabel}</th><th>BIN</th><th>Branch</th>
                            <th className="num">Value</th><th className="num">SD</th><th className="num">VAT</th><th className="num">Net Amount</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} className={r.status === 'cancelled' ? 'text-slate-400 line-through' : ''}>
                                    <td><Link className="font-medium text-brand-600 hover:underline" to={`/vouchers/${slug}/${r.id}`}>{r.number}</Link></td>
                                    <td>{dmy(r.date)}</td><td>{r.party_name}</td><td>{r.party_bin}</td><td>{r.branch?.name}</td>
                                    <td className="num">{money(r.total_value)}</td><td className="num">{money(r.total_sd)}</td>
                                    <td className="num">{money(r.total_vat)}</td><td className="num font-medium">{money(r.net_amount)}</td>
                                    <td><StatusBadge status={r.status} /></td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold">
                            <tr><td colSpan="5" className="px-3 py-2">Total ({rows.length})</td>
                                <td className="num px-3">{money(sum('total_value'))}</td><td className="num px-3">{money(sum('total_sd'))}</td>
                                <td className="num px-3">{money(sum('total_vat'))}</td><td className="num px-3">{money(sum('net_amount'))}</td><td></td></tr>
                        </tfoot>
                        </>}
                    </table>
                )}
            </div>
        </>
    );
}
