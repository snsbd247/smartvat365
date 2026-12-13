import { useEffect, useState } from 'react';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy } from '../lib/format';
import { useToast } from '../lib/toast';
import { Field, Modal, PageHeader, Spinner } from '../components/ui';

function useSave() {
    const toast = useToast();
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);
    const run = async (fn, okMsg) => {
        setBusy(true); setErrs({});
        try { const r = await fn(); toast(okMsg); return r; }
        catch (x) { const e = errorOf(x); setErrs(e.fields); toast(e.message, 'error'); }
        finally { setBusy(false); }
    };
    return { errs, busy, run };
}

export function CompanySettings() {
    const { can, refresh } = useAuth();
    const [c, setC] = useState(null);
    const { errs, busy, run } = useSave();
    useEffect(() => { api.get('/company').then((r) => setC(r.data)); }, []);
    if (!c) return <Spinner />;
    const F = ({ k, label, span }) => (
        <Field label={label} error={errs[k]} className={span ? 'md:col-span-2' : ''}>
            <input className="input" disabled={!can('admin')} value={c[k] || ''} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
        </Field>
    );
    return (
        <>
            <PageHeader title="Company Information" subtitle="Printed on the Mushak forms" />
            <div className="card grid max-w-4xl gap-3 p-5 md:grid-cols-2">
                {F({ k: 'name', label: 'Company Name' })}
                {F({ k: 'bin', label: 'BIN' })}{F({ k: 'tin', label: 'TIN' })}
                {F({ k: 'address', label: 'Address', span: true })}
                {F({ k: 'phone', label: 'Phone' })}{F({ k: 'email', label: 'Email' })}
                <Field label="Type of Ownership" error={errs.ownership}>
                    <select className="input" disabled={!can('admin')} value={c.ownership} onChange={(e) => setC({ ...c, ownership: e.target.value })}>
                        <option value="proprietorship">Proprietorship</option><option value="partnership">Partnership</option>
                        <option value="private_ltd">Private Limited</option><option value="public_ltd">Public Limited</option><option value="other">Other</option>
                    </select>
                </Field>
                {F({ k: 'economic_activity', label: 'Economic Activity' })}
                {F({ k: 'authorized_person', label: 'Authorized Person (signs challans)' })}{F({ k: 'authorized_designation', label: 'Designation' })}
                {can('admin') && <div className="md:col-span-2"><button className="btn-primary" disabled={busy} onClick={() => run(() => api.put('/company', c).then(refresh), 'Company saved')}>Save</button></div>}
            </div>
        </>
    );
}

export function Users() {
    const { me } = useAuth();
    const [rows, setRows] = useState(null);
    const [edit, setEdit] = useState(null);
    const { errs, busy, run } = useSave();
    const load = () => api.get('/users').then((r) => setRows(r.data));
    useEffect(() => { load(); }, []);
    const save = async () => {
        const r = await run(() => (edit.id ? api.put(`/users/${edit.id}`, edit) : api.post('/users', edit)), 'User saved');
        if (r) { setEdit(null); load(); }
    };
    const set = (k, v) => setEdit({ ...edit, [k]: v });
    return (
        <>
            <PageHeader title="Users" subtitle="admin: everything · manager: + approve / cancel / delete · operator: entry · viewer: view only">
                <button className="btn-primary" onClick={() => setEdit({ role: 'operator', is_active: true })}>+ New User</button>
            </PageHeader>
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : (
                    <table className="tbl"><thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Designation</th><th>Role</th><th>Branch</th><th>Active</th><th></th></tr></thead>
                        <tbody>{rows.map((u) => (
                            <tr key={u.id}><td>{u.name}</td><td>{u.username}</td><td>{u.email}</td><td>{u.designation}</td><td className="capitalize">{u.role}</td>
                                <td>{u.branch?.name}</td><td>{u.is_active ? 'Yes' : 'No'}</td>
                                <td><button className="text-brand-600 hover:underline" onClick={() => setEdit({ ...u, password: '' })}>Edit</button></td></tr>
                        ))}</tbody></table>
                )}
            </div>
            {edit && (
                <Modal title={edit.id ? 'Edit User' : 'New User'} onClose={() => setEdit(null)}>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {[['name', 'Full Name'], ['username', 'Username'], ['email', 'Email'], ['designation', 'Designation']].map(([k, l]) => (
                            <Field key={k} label={l} error={errs[k]}><input className="input" value={edit[k] || ''} onChange={(e) => set(k, e.target.value)} /></Field>
                        ))}
                        <Field label="Role" error={errs.role}>
                            <select className="input" value={edit.role} onChange={(e) => set('role', e.target.value)}>
                                {['admin', 'manager', 'operator', 'viewer'].map((r) => <option key={r} value={r}>{r}</option>)}
                            </select>
                        </Field>
                        <Field label="Branch" error={errs.branch_id}>
                            <select className="input" value={edit.branch_id || ''} onChange={(e) => set('branch_id', e.target.value || null)}>
                                <option value="">All / default</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                            </select>
                        </Field>
                        <Field label={edit.id ? 'New Password (leave blank to keep)' : 'Password'} error={errs.password}>
                            <input type="password" className="input" value={edit.password || ''} onChange={(e) => set('password', e.target.value)} />
                        </Field>
                        <label className="mt-5 flex items-center gap-2 text-sm font-normal"><input type="checkbox" checked={!!edit.is_active} onChange={(e) => set('is_active', e.target.checked)} /> Active</label>
                    </div>
                    <div className="mt-4 flex justify-end gap-2"><button className="btn-light" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" disabled={busy} onClick={save}>Save</button></div>
                </Modal>
            )}
        </>
    );
}

export function Years() {
    const { refresh } = useAuth();
    const [rows, setRows] = useState(null);
    const [f, setF] = useState({ start_date: '', end_date: '' });
    const { errs, busy, run } = useSave();
    const load = () => api.get('/years').then((r) => setRows(r.data));
    useEffect(() => { load(); }, []);
    const add = async () => { if (await run(() => api.post('/years', f), 'Financial year added')) { load(); refresh(); } };
    return (
        <>
            <PageHeader title="Financial Years" subtitle="Fiscal year runs 1 July – 30 June" />
            <div className="card mb-4 flex flex-wrap items-end gap-3 p-3">
                <Field label="Start" error={errs.start_date}><input type="date" className="input" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
                <Field label="End" error={errs.end_date}><input type="date" className="input" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></Field>
                <button className="btn-primary" disabled={busy} onClick={add}>Add</button>
            </div>
            <div className="card">{!rows ? <Spinner /> : (
                <table className="tbl"><thead><tr><th>Code</th><th>From</th><th>To</th></tr></thead>
                    <tbody>{rows.map((y) => <tr key={y.id}><td>{y.code}</td><td>{dmy(y.start_date)}</td><td>{dmy(y.end_date)}</td></tr>)}</tbody></table>
            )}</div>
        </>
    );
}

export function ChangePassword() {
    const [f, setF] = useState({ current_password: '', password: '', password_confirmation: '' });
    const { errs, busy, run } = useSave();
    const save = async () => { if (await run(() => api.post('/password', f), 'Password changed')) setF({ current_password: '', password: '', password_confirmation: '' }); };
    return (
        <>
            <PageHeader title="Change Password" />
            <div className="card max-w-md space-y-3 p-5">
                {[['current_password', 'Current password'], ['password', 'New password (min 8)'], ['password_confirmation', 'Confirm new password']].map(([k, l]) => (
                    <Field key={k} label={l} error={errs[k]}><input type="password" className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
                ))}
                <button className="btn-primary" disabled={busy} onClick={save}>Change Password</button>
            </div>
        </>
    );
}

/* ---------------- Audit log ---------------- */
const ACTIONS = ['create', 'update', 'delete', 'approve', 'cancel', 'submit', 'apply', 'dispose', 'decide', 'close', 'prepare', 'login', 'login failed', 'logout', 'change password', 'change year', 'backup'];

export function AuditLog() {
    const [users, setUsers] = useState([]);
    const [f, setF] = useState({ from: '', to: '', user_id: '', action: '', q: '', page: 1 });
    const [d, setD] = useState(null);
    const [open, setOpen] = useState(null);
    useEffect(() => { api.get('/users').then((r) => setUsers(r.data)); }, []);
    useEffect(() => {
        setD(null);
        const h = setTimeout(() => api.get('/audit-log', { params: f }).then((r) => setD(r.data)), 250);
        return () => clearTimeout(h);
    }, [JSON.stringify(f)]);
    const set = (p) => setF({ ...f, ...p, page: 1 });
    // stored in the company's time zone (Asia/Dhaka) as 'YYYY-MM-DD HH:MM:SS'
    const when = (t) => { const [d, tm] = String(t).split(/[ T]/); return `${d.split('-').reverse().join('/')} ${(tm || '').slice(0, 8)}`; };

    return (
        <>
            <PageHeader title="Audit Log" subtitle="Every change made in the software: who, when, what. Read-only." />
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="From"><input type="date" className="input" value={f.from} onChange={(e) => set({ from: e.target.value })} /></Field>
                <Field label="To"><input type="date" className="input" value={f.to} onChange={(e) => set({ to: e.target.value })} /></Field>
                <Field label="User">
                    <select className="input" value={f.user_id} onChange={(e) => set({ user_id: e.target.value })}><option value="">All</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
                </Field>
                <Field label="Action">
                    <select className="input" value={f.action} onChange={(e) => set({ action: e.target.value })}><option value="">All</option>{ACTIONS.map((a) => <option key={a}>{a}</option>)}</select>
                </Field>
                <Field label="Search"><input className="input w-56" placeholder="Screen / number / data" value={f.q} onChange={(e) => set({ q: e.target.value })} /></Field>
            </div>
            <div className="card overflow-x-auto">
                {!d ? <Spinner /> : d.data.length === 0 ? <div className="p-6 text-center text-slate-500">Nothing recorded.</div> : (
                    <table className="tbl">
                        <thead><tr><th>When</th><th>User</th><th>Action</th><th>Screen</th><th>Record</th><th>Result</th><th>IP</th><th></th></tr></thead>
                        <tbody>
                            {d.data.map((x) => (
                                <tr key={x.id} className={x.status >= 400 ? 'text-rose-700' : ''}>
                                    <td className="whitespace-nowrap">{when(x.created_at)}</td><td>{x.user_name}</td><td className="font-medium">{x.action}</td>
                                    <td>{x.entity}</td><td>{x.record_no || (x.record_id ? `#${x.record_id}` : '')}</td>
                                    <td>{x.status < 300 ? 'OK' : x.status === 422 ? 'Rejected' : x.status === 403 ? 'Not allowed' : `Error ${x.status}`}</td>
                                    <td className="text-slate-500">{x.ip}</td>
                                    <td>{x.payload && <button className="text-sky-700" onClick={() => setOpen(x)}>Data</button>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                {d && d.last_page > 1 && (
                    <div className="flex items-center justify-end gap-2 border-t p-2 text-sm">
                        <button className="btn-light" disabled={d.current_page <= 1} onClick={() => setF({ ...f, page: d.current_page - 1 })}>Previous</button>
                        <span>Page {d.current_page} of {d.last_page} ({d.total})</span>
                        <button className="btn-light" disabled={d.current_page >= d.last_page} onClick={() => setF({ ...f, page: d.current_page + 1 })}>Next</button>
                    </div>
                )}
            </div>
            {open && (
                <Modal title={`${open.action} · ${open.entity || ''} ${open.record_no || ''}`} onClose={() => setOpen(null)}>
                    <div className="mb-2 text-xs text-slate-500">{open.method} /{open.path} · {when(open.created_at)}</div>
                    <pre className="max-h-96 overflow-auto rounded bg-slate-50 p-3 text-xs whitespace-pre-wrap">{(() => { try { return JSON.stringify(JSON.parse(open.payload), null, 2); } catch { return open.payload; } })()}</pre>
                </Modal>
            )}
        </>
    );
}

/* ---------------- Backup ---------------- */
export function BackupPage() {
    const toast = useToast();
    const [busy, setBusy] = useState(false);
    const download = async () => {
        setBusy(true);
        try {
            const r = await api.post('/backup', null, { responseType: 'blob' });
            const name = (r.headers['content-disposition'] || '').match(/filename="?([^";]+)"?/)?.[1] || 'smartvat365-backup.sql.gz';
            const url = URL.createObjectURL(r.data);
            const a = document.createElement('a');
            a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast('Backup downloaded');
        } catch (e) {
            let msg = errorOf(e).message;
            if (e.response?.data instanceof Blob) { try { msg = JSON.parse(await e.response.data.text()).message || msg; } catch { /* keep */ } }
            toast(msg, 'error');
        } finally { setBusy(false); }
    };
    return (
        <>
            <PageHeader title="Database Backup" />
            <div className="card max-w-3xl space-y-3 p-5 text-sm">
                <p>Download a full copy of the database as a compressed SQL file (<code>.sql.gz</code>). Keep it somewhere safe, away from the server.</p>
                <button className="btn-primary" disabled={busy} onClick={download}>{busy ? 'Preparing…' : 'Download Backup'}</button>
                <div className="border-t pt-3 text-slate-600">
                    <div className="font-semibold text-slate-800">Automatic daily backup</div>
                    <p>On cPanel add a Cron Job (once a day), on Windows a Task Scheduler task, running:</p>
                    <pre className="rounded bg-slate-50 p-2 text-xs">php /path/to/smartvat365/artisan smartvat:backup --keep=14</pre>
                    <p>Files go to <code>storage/app/backups</code>; the newest 14 are kept.</p>
                    <div className="mt-3 font-semibold text-slate-800">Restore</div>
                    <p>In phpMyAdmin choose the database → Import → select the <code>.sql.gz</code> file. Or: <code>gzip -dc file.sql.gz | mysql -u USER -p DATABASE</code>. Restoring replaces all data in that database.</p>
                </div>
            </div>
        </>
    );
}
