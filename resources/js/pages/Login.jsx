import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';

export default function Login() {
    const { me, login } = useAuth();
    const [f, setF] = useState({ login: '', password: '', remember: true });
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    if (me) return <Navigate to="/" replace />;

    const submit = async (e) => {
        e.preventDefault();
        setBusy(true); setErr('');
        try { await login(f.login, f.password, f.remember); }
        catch (x) { const e2 = errorOf(x); setErr(e2.fields.login?.[0] || e2.message); }
        finally { setBusy(false); }
    };

    return (
        <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-900 to-brand-600 p-4">
            <form onSubmit={submit} className="card w-full max-w-sm p-7">
                <div className="mb-6 text-center">
                    <div className="text-2xl font-bold text-brand-900">SmartVAT<span className="text-brand-500">365</span></div>
                    <div className="text-sm text-slate-500">VAT &amp; Accounts Management Software</div>
                </div>
                <div className="space-y-3">
                    <div>
                        <label className="mb-1 block">Username or Email</label>
                        <input className="input" autoFocus value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} />
                    </div>
                    <div>
                        <label className="mb-1 block">Password</label>
                        <input className="input" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
                    </div>
                    <label className="flex items-center gap-2 text-sm font-normal">
                        <input type="checkbox" checked={f.remember} onChange={(e) => setF({ ...f, remember: e.target.checked })} /> Remember me
                    </label>
                    {err && <div className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
                    <button className="btn-primary w-full py-2" disabled={busy}>{busy ? 'Signing in…' : 'Login'}</button>
                </div>
            </form>
        </div>
    );
}
