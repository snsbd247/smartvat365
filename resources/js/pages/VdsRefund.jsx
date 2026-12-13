import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { VTYPE_SLUG } from './voucherTypes';
import { Empty, ExportBtn, Field, Modal, PageHeader, Spinner, StatusBadge } from '../components/ui';

const DIR = {
    issued: { label: 'Issued (we deducted from a supplier)', note: 32, who: 'Supplier' },
    received: { label: 'Received (a customer deducted from us)', note: 27, who: 'Customer' },
};

function RefundForm({ onClose, onSaved }) {
    const toast = useToast();
    const [f, setF] = useState({ direction: 'issued', source_voucher_id: '', date: today(), amount: '', reason: '' });
    const [src, setSrc] = useState(null);
    const [errs, setErrs] = useState({});
    useEffect(() => { setSrc(null); api.get('/vds-refunds/sources', { params: { direction: f.direction } }).then((r) => setSrc(r.data)); }, [f.direction]);
    const pick = (src || []).find((x) => String(x.voucher_id) === String(f.source_voucher_id));
    const save = async (e) => {
        e.preventDefault(); setErrs({});
        try { await api.post('/vds-refunds', f); toast('VDS refund recorded'); onSaved(); } catch (er) { const x = errorOf(er); setErrs(x.fields || {}); toast(x.message, 'error'); }
    };
    return (
        <Modal title="New VDS Refund" onClose={onClose} wide>
            <form onSubmit={save} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Direction" required>
                    <select className="input" value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value, source_voucher_id: '', amount: '' })}>
                        {Object.entries(DIR).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
                    </select>
                </Field>
                <Field label="Refund Date" required error={errs.date}><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
                <Field label="VDS Deduction" required error={errs.source_voucher_id} className="sm:col-span-2">
                    {!src ? <Spinner /> : (
                        <select className="input" value={f.source_voucher_id} onChange={(e) => { const x = src.find((s) => String(s.voucher_id) === e.target.value); setF({ ...f, source_voucher_id: e.target.value, amount: x ? x.refundable : '' }); }}>
                            <option value="">{src.length ? '— select —' : f.direction === 'issued' ? 'No deposited VDS left to refund' : 'No VDS deduction left to refund'}</option>
                            {src.map((x) => <option key={x.voucher_id} value={x.voucher_id}>{x.number} · {dmy(x.date)} · {x.party_name}{x.bill_no ? ` · bill ${x.bill_no}` : ''} · VDS {money(x.vds)} · left {money(x.refundable)}</option>)}
                        </select>
                    )}
                </Field>
                {pick && <div className="text-xs text-slate-600 sm:col-span-2">{DIR[f.direction].who}: {pick.party_name} {pick.party_bin && `(BIN ${pick.party_bin})`}{pick.deposit && ` · deposited by ${pick.deposit.number}`}{pick.certificate && ` · Mushak-6.6 ${pick.certificate.number}`}</div>}
                <Field label="Amount" required error={errs.amount}><input type="number" step="0.01" min="0" className="input" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
                <Field label="Reason" required error={errs.reason}><input className="input" value={f.reason} placeholder="e.g. VDS deducted on the full bill instead of the VAT-able value" onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
                <p className="text-xs text-slate-500 sm:col-span-2">Posts a journal ({f.direction === 'issued' ? 'Dr VDS Payable, Cr Supplier' : 'Dr Customer, Cr VDS Receivable'}) and adds the amount to Mushak-9.1 note {DIR[f.direction].note} of the refund month.</p>
                <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!f.source_voucher_id}>Save</button></div>
            </form>
        </Modal>
    );
}

export function VdsRefundList() {
    const { can } = useAuth();
    const toast = useToast();
    const [dir, setDir] = useState('');
    const [rows, setRows] = useState(null);
    const [add, setAdd] = useState(false);
    const load = () => api.get('/vds-refunds', { params: { direction: dir || undefined } }).then((r) => setRows(r.data));
    useEffect(() => { setRows(null); load(); }, [dir]);
    const cancel = async (x) => {
        if (!confirm(`Cancel ${x.number} and its journal?`)) return;
        try { await api.post(`/vds-refunds/${x.id}/cancel`); toast('Cancelled'); load(); } catch (e) { toast(errorOf(e).message, 'error'); }
    };
    return (
        <>
            <PageHeader title="VDS Refunds" subtitle="Excess VAT deducted at source given back, with its Mushak-9.1 adjustment (note 32 issued, note 27 received).">
                <ExportBtn name="vds-refunds" />
                {can('manager') && <button className="btn-primary" onClick={() => setAdd(true)}>+ New Refund</button>}
            </PageHeader>
            <div className="card mb-4 flex items-end gap-3 p-3">
                <Field label="Direction"><select className="input" value={dir} onChange={(e) => setDir(e.target.value)}><option value="">All</option><option value="issued">Issued</option><option value="received">Received</option></select></Field>
            </div>
            {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                <div className="card overflow-x-auto">
                    <table className="tbl">
                        <thead><tr><th>Number</th><th>Date</th><th>Direction</th><th>Party</th><th>VDS Voucher</th><th>Reason</th><th className="num">Amount</th><th>Journal</th><th>Status</th><th></th></tr></thead>
                        <tbody>
                            {rows.map((x) => (
                                <tr key={x.id}>
                                    <td>{x.number}</td><td>{dmy(x.date)}</td><td className="capitalize">{x.direction}</td><td>{x.party?.name}</td>
                                    <td>{x.source && <Link className="text-brand-600 hover:underline" to={`/vouchers/${VTYPE_SLUG[x.source.vtype]}/${x.source.id}`}>{x.source.number}</Link>}</td>
                                    <td>{x.reason}</td><td className="num">{money(x.amount)}</td>
                                    <td>{x.voucher && <Link className="text-brand-600 hover:underline" to={`/vouchers/journal/${x.voucher.id}`}>{x.voucher.number}</Link>}</td>
                                    <td><StatusBadge status={x.status} /></td>
                                    <td className="text-right">{can('manager') && x.status === 'active' && <button className="text-rose-600 hover:underline" onClick={() => cancel(x)}>Cancel</button>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {add && <RefundForm onClose={() => setAdd(false)} onSaved={() => { setAdd(false); load(); }} />}
        </>
    );
}
