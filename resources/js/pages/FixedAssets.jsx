import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, Modal, PageHeader, Spinner, StatusBadge } from '../components/ui';

const METHODS = { straight_line: 'Straight line', reducing_balance: 'Reducing balance' };

function AssetForm({ record, lk, onClose, onSaved }) {
    const toast = useToast();
    const [v, setV] = useState(record ? { ...record } : { code: '', name: '', category: '', branch_id: '', asset_ledger_id: '', purchase_date: today(), cost: '', salvage_value: 0, method: 'straight_line', rate_pct: '', opening_depreciation: 0, disposal_date: '', remarks: '' });
    const [errs, setErrs] = useState({});
    const set = (k, x) => setV({ ...v, [k]: x });
    const save = async (e) => {
        e.preventDefault(); setErrs({});
        const body = Object.fromEntries(['code', 'name', 'category', 'branch_id', 'asset_ledger_id', 'purchase_date', 'cost', 'salvage_value', 'method', 'rate_pct', 'opening_depreciation', 'disposal_date', 'remarks'].map((k) => [k, v[k] === '' ? null : v[k]]));
        try {
            if (record) await api.put(`/fixed-assets/${record.id}`, body); else await api.post('/fixed-assets', body);
            toast('Asset saved'); onSaved();
        } catch (er) { const x = errorOf(er); setErrs(x.fields || {}); toast(x.message, 'error'); }
    };
    const inp = (k, type = 'text', extra = {}) => <input className="input" type={type} step="any" value={v[k] ?? ''} onChange={(e) => set(k, e.target.value)} {...extra} />;
    return (
        <Modal title={record ? `Edit Asset ${record.code}` : 'New Fixed Asset'} onClose={onClose} wide>
            <form onSubmit={save} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Asset Code" required error={errs.code}>{inp('code')}</Field>
                <Field label="Asset Name" required error={errs.name} className="sm:col-span-2">{inp('name')}</Field>
                <Field label="Category" error={errs.category}>{inp('category', 'text', { list: 'fa-cats', placeholder: 'e.g. Plant & Machinery' })}</Field>
                <datalist id="fa-cats">{['Land & Building', 'Plant & Machinery', 'Furniture & Fixtures', 'Vehicles', 'Office Equipment', 'Computer & IT'].map((c) => <option key={c} value={c} />)}</datalist>
                <Field label="Branch" error={errs.branch_id}>
                    <select className="input" value={v.branch_id || ''} onChange={(e) => set('branch_id', e.target.value)}><option value="">—</option>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Asset Ledger" error={errs.asset_ledger_id}>
                    <select className="input" value={v.asset_ledger_id || ''} onChange={(e) => set('asset_ledger_id', e.target.value)}><option value="">—</option>{lk.ledgers.filter((l) => l.kind === 'general').map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                </Field>
                <Field label="Purchase / Put-to-use Date" required error={errs.purchase_date}>{inp('purchase_date', 'date')}</Field>
                <Field label="Cost" required error={errs.cost}>{inp('cost', 'number')}</Field>
                <Field label="Salvage Value" error={errs.salvage_value}>{inp('salvage_value', 'number')}</Field>
                <Field label="Method" required error={errs.method}>
                    <select className="input" value={v.method} onChange={(e) => set('method', e.target.value)}>{Object.entries(METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                </Field>
                <Field label="Rate % per year" required error={errs.rate_pct}>{inp('rate_pct', 'number')}</Field>
                <Field label="Depreciation before this software" error={errs.opening_depreciation}>{inp('opening_depreciation', 'number')}</Field>
                <Field label="Disposal Date" error={errs.disposal_date}>{inp('disposal_date', 'date')}</Field>
                <Field label="Remarks" error={errs.remarks} className="sm:col-span-3">{inp('remarks')}</Field>
                <div className="flex justify-end gap-2 sm:col-span-3"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn-primary">Save</button></div>
            </form>
        </Modal>
    );
}

/** Fixed asset register as on a date. */
export function FixedAssetRegister() {
    const { can } = useAuth();
    const toast = useToast();
    const [asOn, setAsOn] = useState(today());
    const [rows, setRows] = useState(null);
    const [lk, setLk] = useState(null);
    const [edit, setEdit] = useState(null);
    const load = () => api.get('/fixed-assets', { params: { as_on: asOn } }).then((r) => setRows(r.data));
    useEffect(() => { setRows(null); load(); }, [asOn]);
    useEffect(() => { api.get('/lookups').then((r) => setLk(r.data)); }, []);
    const del = async (a) => {
        if (!confirm(`Delete asset ${a.code}?`)) return;
        try { await api.delete(`/fixed-assets/${a.id}`); load(); } catch (e) { toast(errorOf(e).message, 'error'); }
    };
    const tot = (k) => (rows || []).reduce((s, a) => s + +a[k], 0);
    return (
        <>
            <PageHeader title="Fixed Asset Register" subtitle="Cost, depreciation charged and written-down value of each asset.">
                <ExportBtn name="fixed-assets" />
                <button className="btn no-print" onClick={() => window.print()}>Print</button>
                {can('manager') && lk && <button className="btn-primary no-print" onClick={() => setEdit({})}>+ New Asset</button>}
            </PageHeader>
            <div className="no-print card mb-4 flex items-end gap-3 p-3">
                <Field label="As on"><input type="date" className="input" value={asOn} onChange={(e) => setAsOn(e.target.value)} /></Field>
                <Link to="/depreciation" className="btn">Depreciation Runs</Link>
            </div>
            {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                <div className="card overflow-x-auto">
                    <table className="tbl">
                        <thead><tr><th>Code</th><th>Asset</th><th>Category</th><th>Put to Use</th><th>Method</th><th className="num">Rate %</th>
                            <th className="num">Cost</th><th className="num">Depreciation</th><th className="num">WDV</th><th>Disposed</th><th className="no-print"></th></tr></thead>
                        <tbody>
                            {rows.map((a) => (
                                <tr key={a.id}>
                                    <td>{a.code}</td><td>{a.name}</td><td>{a.category}</td><td>{dmy(a.purchase_date)}</td><td>{METHODS[a.method]}</td><td className="num">{+a.rate_pct}</td>
                                    <td className="num">{money(a.cost)}</td><td className="num">{money(a.depreciation)}</td><td className="num">{money(a.wdv)}</td><td>{dmy(a.disposal_date)}</td>
                                    <td className="no-print whitespace-nowrap text-right">
                                        {can('manager') && <><button className="text-brand-600 hover:underline" onClick={() => setEdit(a)}>Edit</button>
                                            <button className="ml-3 text-rose-600 hover:underline" onClick={() => del(a)}>Delete</button></>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-semibold"><tr><td colSpan="6" className="px-3 py-2">Total</td>
                            <td className="num px-3">{money(tot('cost'))}</td><td className="num px-3">{money(tot('depreciation'))}</td><td className="num px-3">{money(tot('wdv'))}</td><td colSpan="2"></td></tr></tfoot>
                    </table>
                </div>
            )}
            {edit && lk && <AssetForm record={edit.id ? edit : null} lk={lk} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
        </>
    );
}

/** Depreciation runs: preview a period, post it as one journal, or cancel the latest run. */
export function DepreciationRuns() {
    const { can } = useAuth();
    const toast = useToast();
    const [runs, setRuns] = useState(null);
    const [p, setP] = useState({ period_from: '', period_to: '' });
    const [pre, setPre] = useState(null);
    const [err, setErr] = useState('');
    const [open, setOpen] = useState(null);
    const load = () => api.get('/depreciation-runs').then((r) => {
        setRuns(r.data);
        const last = r.data.find((x) => x.status === 'posted');
        if (last && !p.period_from) {
            const d = new Date(`${last.period_to}T00:00:00`); d.setDate(d.getDate() + 1);
            const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
            const f = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
            setP({ period_from: f(d), period_to: f(end) });
        }
    });
    useEffect(() => { load(); }, []);
    const preview = async () => {
        setErr(''); setPre(null);
        try { setPre((await api.get('/depreciation-runs/preview', { params: p })).data); } catch (e) { setErr(errorOf(e).message); }
    };
    const post = async () => {
        try { await api.post('/depreciation-runs', p); toast('Depreciation posted'); setPre(null); setP({ period_from: '', period_to: '' }); load(); } catch (e) { toast(errorOf(e).message, 'error'); }
    };
    const cancel = async (r) => {
        if (!confirm(`Cancel ${r.number} and its journal?`)) return;
        try { await api.post(`/depreciation-runs/${r.id}/cancel`); toast('Cancelled'); load(); } catch (e) { toast(errorOf(e).message, 'error'); }
    };
    const show = async (r) => setOpen((await api.get(`/depreciation-runs/${r.id}`)).data);
    return (
        <>
            <PageHeader title="Depreciation Runs" subtitle="Each run posts one journal: Dr Depreciation, Cr Accumulated Depreciation."><Link to="/fixed-assets" className="btn">Asset Register</Link></PageHeader>
            {can('manager') && (
                <div className="card mb-4 p-3">
                    <div className="flex flex-wrap items-end gap-3">
                        <Field label="Period from"><input type="date" className="input" value={p.period_from} onChange={(e) => setP({ ...p, period_from: e.target.value })} /></Field>
                        <Field label="Period to"><input type="date" className="input" value={p.period_to} onChange={(e) => setP({ ...p, period_to: e.target.value })} /></Field>
                        <button className="btn" onClick={preview} disabled={!p.period_from || !p.period_to}>Calculate</button>
                        {pre && pre.rows.length > 0 && <button className="btn-primary" onClick={post}>Post {money(pre.total)}</button>}
                    </div>
                    {err && <p className="mt-2 text-sm text-rose-600">{err}</p>}
                    {pre && (pre.rows.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing to depreciate in this period.</p> : (
                        <table className="tbl mt-3">
                            <thead><tr><th>Code</th><th>Asset</th><th className="num">Opening WDV</th><th className="num">Days</th><th className="num">Depreciation</th></tr></thead>
                            <tbody>{pre.rows.map((x) => <tr key={x.fixed_asset_id}><td>{x.code}</td><td>{x.name}</td><td className="num">{money(x.opening_wdv)}</td><td className="num">{x.days}</td><td className="num">{money(x.amount)}</td></tr>)}</tbody>
                        </table>
                    ))}
                </div>
            )}
            {!runs ? <Spinner /> : runs.length === 0 ? <Empty /> : (
                <div className="card overflow-x-auto">
                    <table className="tbl">
                        <thead><tr><th>Number</th><th>Date</th><th>Period</th><th className="num">Amount</th><th>Journal</th><th>Status</th><th></th></tr></thead>
                        <tbody>
                            {runs.map((r) => (
                                <tr key={r.id}>
                                    <td><button className="text-brand-600 hover:underline" onClick={() => show(r)}>{r.number}</button></td><td>{dmy(r.date)}</td>
                                    <td>{dmy(r.period_from)} - {dmy(r.period_to)}</td><td className="num">{money(r.total)}</td>
                                    <td>{r.voucher && <Link className="text-brand-600 hover:underline" to={`/vouchers/journal/${r.voucher_id}`}>{r.voucher.number}</Link>}</td>
                                    <td><StatusBadge status={r.status === 'posted' ? 'approved' : r.status} /></td>
                                    <td className="text-right">{can('manager') && r.status === 'posted' && <button className="text-rose-600 hover:underline" onClick={() => cancel(r)}>Cancel</button>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {open && (
                <Modal title={`${open.number} · ${dmy(open.period_from)} - ${dmy(open.period_to)}`} onClose={() => setOpen(null)} wide>
                    <table className="tbl">
                        <thead><tr><th>Code</th><th>Asset</th><th>Category</th><th className="num">Opening WDV</th><th className="num">Days</th><th className="num">Depreciation</th></tr></thead>
                        <tbody>{open.lines.map((l) => <tr key={l.id}><td>{l.asset.code}</td><td>{l.asset.name}</td><td>{l.asset.category}</td><td className="num">{money(l.opening_wdv)}</td><td className="num">{l.days}</td><td className="num">{money(l.amount)}</td></tr>)}</tbody>
                        <tfoot className="font-semibold"><tr><td colSpan="5" className="px-3 py-2">Total</td><td className="num px-3">{money(open.total)}</td></tr></tfoot>
                    </table>
                </Modal>
            )}
        </>
    );
}
