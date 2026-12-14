import QrCode, { verifyUrl } from '../components/QrCode';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty as fq, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner, StatusBadge } from '../components/ui';

const lineCalc = (l) => {
    const value = round2(+l.qty * +l.rate);
    const sd = round2(value * (+l.sd_rate || 0) / 100);
    const vat = round2((value + sd) * (+l.vat_rate || 0) / 100);
    return { value, sd, vat, net: round2(value + sd + vat) };
};

/** Point of sale terminal. */
export function PosTerminal() {
    const toast = useToast();
    const nav = useNavigate();
    const [lk, setLk] = useState(null);
    const [loc, setLoc] = useState(() => localStorage.getItem('pos_location') || '');
    const [cart, setCart] = useState([]);
    const [scan, setScan] = useState('');
    const [pay, setPay] = useState({ payment_mode: 'cash', pay_ledger_id: '', tendered: '', party_id: '', buyer_name: '', buyer_phone: '', buyer_bin: '', sdc_invoice_no: '' });
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);
    const scanRef = useRef(null);
    useEffect(() => {
        api.get('/lookups').then((r) => {
            setLk(r.data);
            const cash = r.data.ledgers.find((l) => l.kind === 'cash');
            setPay((p) => ({ ...p, pay_ledger_id: p.pay_ledger_id || cash?.id || '' }));
            if (!loc && r.data.locations[0]) setLoc(String(r.data.locations[0].id));
        });
    }, []);
    useEffect(() => { if (loc) localStorage.setItem('pos_location', loc); }, [loc]);
    const items = useMemo(() => (lk?.items || []).filter((i) => i.item_type !== 'raw'), [lk]);
    const opts = useMemo(() => items.map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: money(i.sale_price) })), [items]);
    if (!lk) return <Spinner />;
    const location = lk.locations.find((l) => String(l.id) === String(loc));

    const add = (id) => {
        const it = items.find((i) => String(i.id) === String(id));
        if (!it) return;
        setCart((c) => {
            const at = c.findIndex((l) => l.item_id === it.id && !l.batch_no);
            if (at >= 0 && !it.maintain_batch) return c.map((l, i) => (i === at ? { ...l, qty: +l.qty + 1 } : l));
            return [...c, { key: Math.random(), item_id: it.id, name: it.name, code: it.code, unit: it.unit?.name, qty: 1, rate: +it.sale_price || 0, sd_rate: +it.sd_rate || 0, vat_rate: +it.vat_rate || 0, batch: !!it.maintain_batch, batch_no: '' }];
        });
    };
    const onScan = (e) => {
        e.preventDefault();
        const code = scan.trim().toLowerCase();
        if (!code) return;
        const it = items.find((i) => i.code.toLowerCase() === code) || items.find((i) => i.name.toLowerCase().includes(code));
        if (it) add(it.id); else toast(`No item "${scan}"`, 'error');
        setScan('');
    };
    const setLine = (i, p) => setCart((c) => c.map((l, j) => (j === i ? { ...l, ...p } : l)));
    const totals = cart.reduce((a, l) => { const x = lineCalc(l); return { value: a.value + x.value, sd: a.sd + x.sd, vat: a.vat + x.vat, net: a.net + x.net }; }, { value: 0, sd: 0, vat: 0, net: 0 });
    const net = round2(totals.net);
    const change = pay.payment_mode === 'cash' && pay.tendered !== '' ? round2(+pay.tendered - net) : null;
    const payLedgers = lk.ledgers.filter((l) => l.kind === (pay.payment_mode === 'bank' ? 'bank' : 'cash'));
    const customers = lk.customers.filter((c) => c.system_key !== 'walk_in_customer');

    const complete = async () => {
        setBusy(true); setErrs({});
        try {
            const body = {
                ...pay, branch_id: location?.branch_id, location_id: loc,
                party_id: pay.party_id || null, tendered: pay.tendered === '' ? null : +pay.tendered,
                pay_ledger_id: pay.payment_mode === 'credit' ? null : pay.pay_ledger_id,
                lines: cart.map(({ item_id, qty, rate, sd_rate, vat_rate, batch_no }) => ({ item_id, qty: +qty, rate: +rate, sd_rate, vat_rate, batch_no: batch_no || null })),
            };
            const { data } = await api.post('/pos/sales', body);
            toast(`Sale ${data.number} done${data.change > 0 ? ` · change ${money(data.change)}` : ''}`);
            setCart([]); setPay((p) => ({ ...p, tendered: '', party_id: '', buyer_name: '', buyer_phone: '', buyer_bin: '', sdc_invoice_no: '', payment_mode: 'cash' }));
            nav(`/pos/receipt/${data.id}?print=1`);
        } catch (e) { const x = errorOf(e); setErrs(x.fields || {}); toast(x.message, 'error'); }
        setBusy(false);
    };
    const lineErr = (i) => Object.entries(errs).filter(([k]) => k.startsWith(`lines.${i}.`)).map(([, v]) => (Array.isArray(v) ? v[0] : v)).join(' ');

    return (
        <>
            <PageHeader title="Point of Sale" subtitle={`${location?.name || 'Select a location'} · ${dmy(today())}`}>
                <select className="input w-48" value={loc} onChange={(e) => setLoc(e.target.value)}>{lk.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                <Link className="btn" to="/pos/sales">Today's Sales</Link>
            </PageHeader>
            <div className="grid gap-4 lg:grid-cols-3">
                <div className="card p-3 lg:col-span-2">
                    <div className="mb-3 grid gap-2 sm:grid-cols-2">
                        <form onSubmit={onScan}><input ref={scanRef} autoFocus className="input" placeholder="Scan barcode / type item code, Enter" value={scan} onChange={(e) => setScan(e.target.value)} /></form>
                        <SearchSelect options={opts} value="" onChange={(v) => { add(v); scanRef.current?.focus(); }} placeholder="Search item…" />
                    </div>
                    {cart.length === 0 ? <Empty text="Scan or pick an item to start a sale" /> : (
                        <table className="tbl">
                            <thead><tr><th>Item</th><th className="num w-24">Qty</th><th className="num w-28">Rate</th><th className="num">VAT</th><th className="num">Amount</th><th className="w-6"></th></tr></thead>
                            <tbody>
                                {cart.map((l, i) => {
                                    const x = lineCalc(l);
                                    const bl = lk.batches.filter((b) => b.item_id === l.item_id);
                                    return (
                                        <tr key={l.key}>
                                            <td>
                                                <div className="font-medium">{l.name}</div><div className="text-xs text-slate-500">{l.code}{+l.sd_rate ? ` · SD ${l.sd_rate}%` : ''} · VAT {l.vat_rate}%</div>
                                                {l.batch && <select className="input mt-1 py-0.5 text-xs" value={l.batch_no} onChange={(e) => setLine(i, { batch_no: e.target.value })}>
                                                    <option value="">Batch…</option>{bl.map((b) => <option key={b.id} value={b.batch_no}>{b.batch_no}{b.expiry_date ? ` (exp ${dmy(b.expiry_date)})` : ''}</option>)}
                                                </select>}
                                                {lineErr(i) && <div className="text-xs text-rose-600">{lineErr(i)}</div>}
                                            </td>
                                            <td><div className="flex items-center gap-1">
                                                <button className="btn px-2 py-0.5" onClick={() => setLine(i, { qty: Math.max(1, +l.qty - 1) })}>−</button>
                                                <input className="input w-14 px-1 text-right" type="number" min="0" step="any" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} />
                                                <button className="btn px-2 py-0.5" onClick={() => setLine(i, { qty: +l.qty + 1 })}>+</button>
                                            </div></td>
                                            <td><input className="input text-right" type="number" min="0" step="any" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value })} /></td>
                                            <td className="num">{money(x.vat + x.sd)}</td><td className="num font-medium">{money(x.net)}</td>
                                            <td><button className="text-rose-600" title="Remove" onClick={() => setCart((c) => c.filter((_, j) => j !== i))}>✕</button></td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
                <div className="card space-y-3 p-3">
                    <div className="space-y-1 text-sm">
                        <div className="flex justify-between"><span>Value</span><span>{money(totals.value)}</span></div>
                        {totals.sd > 0 && <div className="flex justify-between"><span>SD</span><span>{money(totals.sd)}</span></div>}
                        <div className="flex justify-between"><span>VAT</span><span>{money(totals.vat)}</span></div>
                        <div className="flex justify-between border-t pt-1 text-2xl font-bold"><span>Total</span><span>{money(net)}</span></div>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                        {[['cash', 'Cash'], ['bank', 'Card / Bank'], ['credit', 'Credit']].map(([k, l]) => (
                            <button key={k} className={pay.payment_mode === k ? 'btn-primary' : 'btn'} onClick={() => setPay({ ...pay, payment_mode: k, pay_ledger_id: lk.ledgers.find((x) => x.kind === (k === 'bank' ? 'bank' : 'cash'))?.id || '' })}>{l}</button>
                        ))}
                    </div>
                    {pay.payment_mode !== 'credit' && (
                        <Field label={pay.payment_mode === 'bank' ? 'Bank / card account' : 'Cash account'} error={errs.pay_ledger_id}>
                            <select className="input" value={pay.pay_ledger_id} onChange={(e) => setPay({ ...pay, pay_ledger_id: e.target.value })}>
                                <option value="">— select —</option>{payLedgers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                            </select>
                        </Field>
                    )}
                    {pay.payment_mode === 'cash' && (
                        <Field label="Cash received" error={errs.tendered}>
                            <input className="input text-right text-lg" type="number" min="0" step="any" value={pay.tendered} placeholder={money(net)} onChange={(e) => setPay({ ...pay, tendered: e.target.value })} />
                            {change !== null && <div className={`mt-1 text-right text-lg font-semibold ${change < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{change < 0 ? `Short ${money(-change)}` : `Change ${money(change)}`}</div>}
                        </Field>
                    )}
                    <Field label={pay.payment_mode === 'credit' ? 'Customer' : 'Customer (blank = walk-in)'} error={errs.party_id} required={pay.payment_mode === 'credit'}>
                        <select className="input" value={pay.party_id} onChange={(e) => setPay({ ...pay, party_id: e.target.value })}>
                            <option value="">Walk-in Customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </Field>
                    {!pay.party_id && (
                        <div className="grid grid-cols-2 gap-2">
                            <Field label="Buyer name"><input className="input" value={pay.buyer_name} onChange={(e) => setPay({ ...pay, buyer_name: e.target.value })} /></Field>
                            <Field label="Mobile"><input className="input" value={pay.buyer_phone} onChange={(e) => setPay({ ...pay, buyer_phone: e.target.value })} /></Field>
                        </div>
                    )}
                    <Field label="SDC / EFD invoice no" error={errs.sdc_invoice_no}><input className="input" value={pay.sdc_invoice_no} placeholder="From the fiscal device, if used" onChange={(e) => setPay({ ...pay, sdc_invoice_no: e.target.value })} /></Field>
                    <button className="btn-primary w-full py-3 text-lg" disabled={busy || !cart.length || !loc || (change !== null && change < 0)} onClick={complete}>{busy ? 'Saving…' : `Complete Sale ${money(net)}`}</button>
                    {cart.length > 0 && <button className="btn w-full" onClick={() => setCart([])}>Clear</button>}
                </div>
            </div>
        </>
    );
}

/** 80 mm receipt (Mushak-6.3 particulars). */
export function PosReceipt() {
    const { id } = useParams();
    const [v, setV] = useState(null);
    useEffect(() => { api.get(`/pos/sales/${id}`).then((r) => setV(r.data)); }, [id]);
    useEffect(() => {
        if (v && new URLSearchParams(window.location.search).get('print')) setTimeout(() => window.print(), 300);
    }, [v]);
    if (!v) return <Spinner />;
    const c = v.company || {};
    const walkIn = v.party?.system_key === 'walk_in_customer';
    return (
        <>
            <PageHeader title={`Receipt ${v.number}`}>
                <Link className="btn" to="/pos">New Sale</Link><Link className="btn" to="/pos/sales">Today's Sales</Link>
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            <div className="pos-receipt shadow print:shadow-none">
                <div className="text-center">
                    <div className="text-sm font-bold">{c.name}</div>
                    <div>{v.branch?.address || c.address}</div>
                    <div>BIN: {c.bin}</div>
                    <div className="mt-1 font-bold">TAX INVOICE (MUSHAK-6.3)</div>
                </div>
                <div className="rule" />
                <div>Invoice: {v.number}</div>
                <div>Date: {dmy(v.date)} {v.issue_time?.slice(0, 5)}</div>
                {v.sdc_invoice_no && <div>SDC Inv: {v.sdc_invoice_no}</div>}
                <div>Customer: {v.party_name || (walkIn ? 'Walk-in Customer' : v.party?.name)}</div>
                {v.party_bin && <div>Buyer BIN: {v.party_bin}</div>}
                <div className="rule" />
                <table>
                    <thead><tr><th className="text-left">Item</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>
                        {v.lines.map((l) => (
                            <tr key={l.id}>
                                <td>{l.item?.name}{l.batch ? <div>Batch {l.batch.batch_no}</div> : null}</td>
                                <td className="text-right">{fq(l.qty)}</td><td className="text-right">{money(l.rate)}</td><td className="text-right">{money(l.base_amount)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div className="rule" />
                <table><tbody>
                    <tr><td>Value</td><td className="text-right">{money(v.total_value)}</td></tr>
                    {+v.total_sd > 0 && <tr><td>SD</td><td className="text-right">{money(v.total_sd)}</td></tr>}
                    <tr><td>VAT</td><td className="text-right">{money(v.total_vat)}</td></tr>
                    <tr className="text-sm font-bold"><td>TOTAL</td><td className="text-right">{money(v.net_amount)}</td></tr>
                    {v.payment_mode === 'cash' && <><tr><td>Cash</td><td className="text-right">{money(v.tendered)}</td></tr><tr><td>Change</td><td className="text-right">{money(v.change)}</td></tr></>}
                    {v.payment_mode === 'bank' && <tr><td>Paid by card / bank</td><td className="text-right">{money(v.net_amount)}</td></tr>}
                    {v.payment_mode === 'credit' && <tr><td colSpan="2">On credit</td></tr>}
                </tbody></table>
                <div className="rule" />
                {v.status === 'cancelled' && <div className="text-center text-sm font-bold">*** VOID ***</div>}
                {v.verify_code && v.status !== 'draft' && <div className="my-1 flex flex-col items-center"><QrCode text={verifyUrl(v)} size={90} /><div>Scan to verify this invoice</div></div>}
                <div className="text-center">Cashier: {v.creator?.name}<br />Total includes SD and VAT. Thank you!</div>
            </div>
        </>
    );
}

/** POS sales of a day, with void. */
export function PosSales() {
    const { can } = useAuth();
    const toast = useToast();
    const [p, setP] = useState({ from: today(), to: today(), mine: false });
    const [rows, setRows] = useState(null);
    const load = () => api.get('/pos/sales', { params: { ...p, mine: p.mine ? 1 : 0 } }).then((r) => setRows(r.data));
    useEffect(() => { setRows(null); load(); }, [JSON.stringify(p)]);
    const voidIt = async (x) => {
        if (!confirm(`Void ${x.number}? The sale and its collection are cancelled.`)) return;
        try { await api.post(`/pos/sales/${x.id}/void`); toast('Voided'); load(); } catch (e) { toast(errorOf(e).message, 'error'); }
    };
    const live = (rows || []).filter((x) => x.status !== 'cancelled');
    const by = (m) => live.filter((x) => x.payment_mode === m).reduce((a, x) => a + +x.net_amount, 0);
    return (
        <>
            <PageHeader title="POS Sales" subtitle="Sales made at the point of sale, with cashier and SDC invoice number."><ExportBtn name="pos-sales" /><Link className="btn-primary" to="/pos">New Sale</Link></PageHeader>
            <div className="card mb-4 flex flex-wrap items-end gap-3 p-3">
                <Field label="From"><input type="date" className="input" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} /></Field>
                <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={p.mine} onChange={(e) => setP({ ...p, mine: e.target.checked })} /> My sales only</label>
                {rows && <div className="ml-auto pb-1 text-sm">Cash <b>{money(by('cash'))}</b> · Card/Bank <b>{money(by('bank'))}</b> · Credit <b>{money(by('credit'))}</b> · Total <b>{money(live.reduce((a, x) => a + +x.net_amount, 0))}</b></div>}
            </div>
            {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                <div className="card overflow-x-auto">
                    <table className="tbl">
                        <thead><tr><th>Invoice</th><th>Date / Time</th><th>SDC Invoice</th><th>Customer</th><th>Cashier</th><th>Payment</th><th className="num">VAT</th><th className="num">Total</th><th>Status</th><th></th></tr></thead>
                        <tbody>
                            {rows.map((x) => (
                                <tr key={x.id}>
                                    <td><Link className="text-brand-600 hover:underline" to={`/pos/receipt/${x.id}`}>{x.number}</Link></td><td>{dmy(x.date)} {x.issue_time?.slice(0, 5)}</td>
                                    <td>{x.sdc_invoice_no}</td><td>{x.party_name || 'Walk-in'}</td><td>{x.creator?.name}</td><td className="capitalize">{x.payment_mode === 'bank' ? 'card / bank' : x.payment_mode}</td>
                                    <td className="num">{money(x.total_vat)}</td><td className="num">{money(x.net_amount)}</td><td><StatusBadge status={x.status} /></td>
                                    <td className="text-right">{can('manager') && x.status !== 'cancelled' && <button className="text-rose-600 hover:underline" onClick={() => voidIt(x)}>Void</button>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </>
    );
}
