import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { money } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, Modal, PageHeader, Spinner } from '../components/ui';
import { MASTERS } from './masterConfig';

const get = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);

export function MasterForm({ res, cfg, record, lookups, onSaved, onClose }) {
    const toast = useToast();
    const init = {};
    cfg.fields.forEach((f) => {
        const def = typeof f.default === 'string' && lookups[f.default] !== undefined ? lookups[f.default] : f.default;
        init[f.name] = record ? record[f.name] ?? (f.type === 'check' ? false : '') : def ?? (f.type === 'check' ? false : '');
    });
    const [v, setV] = useState(init);
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    const save = async (e) => {
        e.preventDefault();
        setBusy(true); setErrs({});
        const body = { ...v };
        Object.keys(body).forEach((k) => body[k] === '' && (body[k] = null));
        try {
            const { data } = record ? await api.put(`/masters/${res}/${record.id}`, body) : await api.post(`/masters/${res}`, body);
            toast(`${cfg.title}: saved`);
            onSaved(data);
        } catch (x) {
            const er = errorOf(x); setErrs(er.fields); toast(er.message, 'error');
        } finally { setBusy(false); }
    };

    const options = (f) => (Array.isArray(f.opts) ? f.opts : (lookups[f.opts] || []).filter((o) => !record || o.id !== record.id || f.name !== 'parent_id').map((o) => [o.id, o.name]));

    return (
        <Modal title={`${record ? 'Edit' : 'New'} ${cfg.title.replace(/s$/, '')}`} onClose={onClose} wide>
            <form onSubmit={save}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {cfg.fields.map((f) => (
                        <Field key={f.name} label={f.type === 'check' ? null : f.label} required={f.required} error={errs[f.name]}
                            className={{ 2: 'sm:col-span-2', 3: 'sm:col-span-3' }[f.span] || ''}>
                            {f.type === 'select' ? (
                                <select className="input" value={v[f.name] ?? ''} onChange={(e) => setV({ ...v, [f.name]: e.target.value })}>
                                    <option value="">— select —</option>
                                    {options(f).map(([val, lab]) => <option key={val} value={val}>{lab}</option>)}
                                </select>
                            ) : f.type === 'check' ? (
                                <label className="mt-5 flex items-center gap-2 text-sm font-normal">
                                    <input type="checkbox" checked={!!v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.checked })} /> {f.label}
                                </label>
                            ) : (
                                <input className="input" type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} step="any" value={v[f.name] ?? ''}
                                    onChange={(e) => setV({ ...v, [f.name]: e.target.value })} />
                            )}
                        </Field>
                    ))}
                </div>
                <div className="mt-5 flex justify-end gap-2">
                    <button type="button" className="btn-light" onClick={onClose}>Cancel</button>
                    <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
                </div>
            </form>
        </Modal>
    );
}

export default function MasterPage() {
    const { res } = useParams();
    const cfg = MASTERS[res];
    const { can } = useAuth();
    const toast = useToast();
    const [rows, setRows] = useState(null);
    const [q, setQ] = useState('');
    const [lookups, setLookups] = useState({});
    const [edit, setEdit] = useState(null); // null | {} (new) | record

    const load = useCallback(() => {
        api.get(`/masters/${res}`, { params: { q } }).then((r) => setRows(r.data));
    }, [res, q]);

    useEffect(() => { setRows(null); }, [res]);
    useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
    useEffect(() => { api.get('/lookups').then((r) => setLookups(r.data)); }, [res]);

    if (!cfg) return <Empty text="Unknown page" />;

    const remove = async (r) => {
        if (!confirm(`Delete "${r.name || r.code}"?`)) return;
        try { await api.delete(`/masters/${res}/${r.id}`); toast('Deleted'); load(); }
        catch (x) { toast(errorOf(x).message, 'error'); }
    };

    return (
        <>
            <PageHeader title={cfg.title}>
                <input className="input w-60" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
                {rows?.length > 0 && <ExportBtn name={res} />}
                {can('operator') && <button className="btn-primary" onClick={() => setEdit({})}>+ New</button>}
            </PageHeader>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>#</th>{cfg.cols.map(([k, h, c]) => <th key={k} className={c}>{h}</th>)}<th></th></tr></thead>
                        <tbody>
                            {rows.map((r, i) => (
                                <tr key={r.id}>
                                    <td className="text-slate-400">{i + 1}</td>
                                    {cfg.cols.map(([k, , c]) => {
                                        const val = get(r, k);
                                        // customer / supplier name opens the party profile (invoices, challans, GRNs, payments)
                                        if (k === 'name' && (res === 'customers' || res === 'suppliers')) return <td key={k}><Link className="text-brand-700 hover:underline" to={`/parties/${r.id}`}>{val}</Link></td>;
                                        return <td key={k} className={c}>{typeof val === 'boolean' ? (val ? 'Yes' : '') : c === 'num' ? money(val) : val}</td>;
                                    })}
                                    <td className="text-right whitespace-nowrap">
                                        {can('operator') && <button className="text-brand-600 hover:underline" onClick={() => setEdit(r)}>Edit</button>}
                                        {can('manager') && <button className="ml-3 text-rose-600 hover:underline" onClick={() => remove(r)}>Delete</button>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
            {edit && (
                <MasterForm res={res} cfg={cfg} record={edit.id ? edit : null} lookups={lookups}
                    onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); api.get('/lookups').then((r) => setLookups(r.data)); }} />
            )}
        </>
    );
}
