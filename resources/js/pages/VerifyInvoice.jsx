import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { dmy, money, qty } from '../lib/format';

/** Public page opened by the QR code on a Mushak-6.3 tax invoice: is it genuine, and what does it say. */
export default function VerifyInvoice() {
    const { id, code } = useParams();
    const [d, setD] = useState(null);
    const [err, setErr] = useState('');
    useEffect(() => {
        axios.get(`/api/verify/invoice/${id}/${code}`, { headers: { Accept: 'application/json' } })
            .then((r) => setD(r.data)).catch(() => setErr('This invoice could not be verified. It was not issued by this system, or the QR code is damaged.'));
    }, [id, code]);

    return (
        <div className="min-h-screen bg-slate-100 px-3 py-6">
            <div className="mx-auto max-w-3xl">
                <div className="mb-4 text-center">
                    <div className="text-xl font-bold text-slate-800">Tax Invoice Verification</div>
                    <div className="text-sm text-slate-500">Mushak-6.3 · SmartVAT365</div>
                </div>
                {err && <div className="rounded-lg border border-rose-200 bg-rose-50 p-5 text-center font-semibold text-rose-700">✕ {err}</div>}
                {!d && !err && <div className="p-8 text-center text-slate-500">Checking…</div>}
                {d && (
                    <div className="rounded-lg bg-white p-5 shadow">
                        {d.status === 'valid'
                            ? <div className="mb-4 rounded-md bg-emerald-50 p-3 text-center text-lg font-bold text-emerald-700">✓ Genuine invoice: issued and valid</div>
                            : <div className="mb-4 rounded-md bg-rose-50 p-3 text-center text-lg font-bold text-rose-700">✕ This invoice has been cancelled</div>}
                        <div className="grid gap-4 text-sm sm:grid-cols-2">
                            <div>
                                <div className="text-xs font-semibold uppercase text-slate-500">Seller</div>
                                <div className="font-semibold">{d.seller.name}</div>
                                <div>BIN: {d.seller.bin}</div>
                                <div className="text-slate-600">{d.seller.address}</div>
                            </div>
                            <div>
                                <div className="text-xs font-semibold uppercase text-slate-500">Purchaser</div>
                                <div className="font-semibold">{d.buyer.name}</div>
                                {d.buyer.bin && <div>BIN: {d.buyer.bin}</div>}
                                <div className="text-slate-600">{d.buyer.address}</div>
                            </div>
                            <div><span className="text-slate-500">Invoice No:</span> <b>{d.number}</b></div>
                            <div><span className="text-slate-500">Date / Time of Issue:</span> <b>{dmy(d.date)} {d.issue_time?.slice(0, 5)}</b></div>
                            {d.destination && <div><span className="text-slate-500">Destination:</span> {d.destination}</div>}
                            {d.vehicle_no && <div><span className="text-slate-500">Vehicle:</span> {d.vehicle_no}</div>}
                        </div>
                        <div className="mt-4 overflow-x-auto">
                            <table className="w-full border-collapse text-xs">
                                <thead><tr className="bg-slate-50">{['SL', 'Description', 'Unit', 'Qty', 'Unit Price', 'Value', 'SD', 'VAT', 'Total'].map((h) => <th key={h} className="border px-2 py-1">{h}</th>)}</tr></thead>
                                <tbody>
                                    {d.lines.map((l) => (
                                        <tr key={l.sl}><td className="border px-2 py-1 text-center">{l.sl}</td><td className="border px-2 py-1">{l.item}</td><td className="border px-2 py-1 text-center">{l.unit}</td>
                                            <td className="border px-2 py-1 text-right">{qty(l.qty)}</td><td className="border px-2 py-1 text-right">{money(l.rate)}</td><td className="border px-2 py-1 text-right">{money(l.value)}</td>
                                            <td className="border px-2 py-1 text-right">{money(l.sd)}</td><td className="border px-2 py-1 text-right">{money(l.vat)} <span className="text-slate-400">({l.vat_rate}%)</span></td>
                                            <td className="border px-2 py-1 text-right">{money(l.total)}</td></tr>
                                    ))}
                                    <tr className="font-semibold"><td colSpan="5" className="border px-2 py-1 text-right">Total</td><td className="border px-2 py-1 text-right">{money(d.total_value)}</td>
                                        <td className="border px-2 py-1 text-right">{money(d.total_sd)}</td><td className="border px-2 py-1 text-right">{money(d.total_vat)}</td>
                                        <td className="border px-2 py-1 text-right">{money(d.total_amount)}</td></tr>
                                </tbody>
                            </table>
                        </div>
                        <div className="mt-4 text-center text-xs text-slate-500">Check that these particulars match the printed invoice.</div>
                    </div>
                )}
            </div>
        </div>
    );
}
