import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { money, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Field, PageHeader, SearchSelect, Spinner } from '../components/ui';
import { VTYPES } from './voucherTypes';

const line = (side = 'Dr', ledger_id = '') => ({ key: Math.random(), side, ledger_id, amount: '', against_id: '', note: '', cost_centre_id: '' });
const isCash = (l) => l && (l.kind === 'cash' || l.kind === 'bank');
const HINT = {
    payment: 'Debit the party / expense paid, credit the cash or bank account. Deductions (VDS, TDS) are extra credit lines.',
    receipt: 'Debit the cash or bank account, credit the party / income. VDS deducted by the customer is an extra debit line to VDS Receivable.',
    journal: 'Adjustments between non-cash ledgers. Total debit must equal total credit.',
    contra: 'Transfers between cash and bank accounts only.',
};

/** Payment / Receipt / Journal / Contra entry */
export default function AccountForm() {
    const { slug, id } = useParams();
    const t = VTYPES[slug];
    const nav = useNavigate();
    const toast = useToast();
    const { me } = useAuth();
    const [lk, setLk] = useState(null);
    const [h, setH] = useState(null);
    const [lines, setLines] = useState([]);
    const [bills, setBills] = useState({}); // ledger_id -> open bills
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);

    const loadBills = (ledgerId) => {
        if (!ledgerId || bills[ledgerId]) return;
        api.get('/party-bills', { params: { ledger_id: ledgerId, except: id } }).then((r) => setBills((b) => ({ ...b, [ledgerId]: r.data })));
    };

    useEffect(() => {
        (async () => {
            const { data: L } = await api.get('/lookups');
            setLk(L);
            const cash = L.ledgers.find((x) => x.kind === 'bank') || L.ledgers.find((x) => x.kind === 'cash');
            if (id) {
                const { data: v } = await api.get(`/vouchers/${slug}/${id}`);
                if (v.status !== 'draft') { toast('Only draft vouchers can be edited', 'error'); nav(`/vouchers/${slug}/${id}`); return; }
                setH({ date: v.date, branch_id: v.branch_id, reference: v.reference || '', narration: v.narration || '', meta: v.meta || {} });
                setLines(v.account_lines.map((l) => ({ key: l.id, side: +l.debit > 0 ? 'Dr' : 'Cr', ledger_id: l.ledger_id, amount: +l.debit > 0 ? l.debit : l.credit, against_id: l.against_id || '', note: l.note || '', cost_centre_id: l.cost_centre_id || '' })));
            } else {
                setH({ date: today(), branch_id: me.user.branch_id || L.branches[0]?.id, reference: '', narration: '', meta: {} });
                const c = cash?.id || '';
                const other = L.ledgers.find((x) => x.kind === 'cash' && x.id !== c)?.id || '';
                setLines({
                    payment: [line('Dr'), line('Cr', c)],
                    receipt: [line('Dr', c), line('Cr')],
                    contra: [line('Dr', c), line('Cr', other)],
                    journal: [line('Dr'), line('Cr')],
                }[slug]);
            }
        })();
    }, [slug, id]);

    useEffect(() => { lines.forEach((l) => { const x = byId[l.ledger_id]; if (x && (x.kind === 'customer' || x.kind === 'supplier')) loadBills(l.ledger_id); }); }, [lines, lk]);

    const byId = useMemo(() => Object.fromEntries((lk?.ledgers || []).map((l) => [l.id, l])), [lk]);
    const opts = useMemo(() => (lk?.ledgers || []).map((l) => ({ value: l.id, label: l.name, sub: l.kind })), [lk]);

    if (!lk || !h) return <Spinner />;

    const set = (k, v) => setH((x) => ({ ...x, [k]: v }));
    const setMeta = (k, v) => setH((x) => ({ ...x, meta: { ...x.meta, [k]: v } }));
    const setLine = (i, patch) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    const sum = (side) => round2(lines.filter((l) => l.side === side).reduce((a, l) => a + (+l.amount || 0), 0));
    const dr = sum('Dr'), cr = sum('Cr'), diff = round2(dr - cr);
    const sys = (key) => lk.ledgers.find((x) => x.system_key === key);
    const addSys = (key, side) => { const x = sys(key); if (x) setLines((ls) => [...ls, line(side, x.id)]); };

    const balance = (i) => { // put the difference on this line
        const l = lines[i];
        const others = round2(lines.reduce((a, x, j) => (j === i ? a : a + (x.side === 'Dr' ? 1 : -1) * (+x.amount || 0)), 0));
        const need = l.side === 'Dr' ? -others : others;
        if (need > 0) setLine(i, { amount: need });
    };

    const save = async () => {
        setBusy(true); setErrs({});
        const body = {
            ...h, meta: h.meta,
            lines: lines.filter((l) => l.ledger_id && +l.amount).map((l) => ({
                ledger_id: l.ledger_id, debit: l.side === 'Dr' ? +l.amount : 0, credit: l.side === 'Cr' ? +l.amount : 0,
                against_id: l.against_id || null, note: l.note || null, cost_centre_id: l.cost_centre_id || null,
            })),
        };
        try {
            const { data } = id ? await api.put(`/vouchers/${slug}/${id}`, body) : await api.post(`/vouchers/${slug}`, body);
            toast(`${t.title} ${data.number} saved`);
            nav(`/vouchers/${slug}/${data.id}`);
        } catch (x) {
            const er = errorOf(x); setErrs(er.fields); toast(er.message, 'error');
        } finally { setBusy(false); }
    };

    const E = (k) => errs[k];
    const lineErr = Object.entries(errs).filter(([k]) => k.startsWith('lines')).map(([, v]) => v[0]);
    const showCheque = slug !== 'journal';

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} ${t.title}`} subtitle={HINT[slug]}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </PageHeader>

            <div className="card mb-3 grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
                <Field label="Date" required error={E('date')}><input type="date" className="input" value={h.date} onChange={(e) => set('date', e.target.value)} /></Field>
                <Field label="Branch" required error={E('branch_id')}>
                    <select className="input" value={h.branch_id} onChange={(e) => set('branch_id', e.target.value)}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Reference / Bill Ref"><input className="input" value={h.reference} onChange={(e) => set('reference', e.target.value)} /></Field>
                {showCheque && <>
                    <Field label="Cheque / Instrument No"><input className="input" value={h.meta.cheque_no || ''} onChange={(e) => setMeta('cheque_no', e.target.value)} /></Field>
                    <Field label="Cheque Date"><input type="date" className="input" value={h.meta.cheque_date || ''} onChange={(e) => setMeta('cheque_date', e.target.value)} /></Field>
                    <Field label="Drawn On (Bank)"><input className="input" value={h.meta.drawn_on || ''} onChange={(e) => setMeta('drawn_on', e.target.value)} /></Field>
                </>}
                {(slug === 'receipt' || slug === 'payment') && <>
                    <Field label="VDS Certificate (Mushak-6.6) No"><input className="input" value={h.meta.vds_certificate_no || ''} onChange={(e) => setMeta('vds_certificate_no', e.target.value)} /></Field>
                    <Field label="VDS Certificate Date"><input type="date" className="input" value={h.meta.vds_certificate_date || ''} onChange={(e) => setMeta('vds_certificate_date', e.target.value)} /></Field>
                </>}
                {slug === 'payment' && <>
                    <Field label="Treasury Deposit No"><input className="input" value={h.meta.tax_deposit_no || ''} onChange={(e) => setMeta('tax_deposit_no', e.target.value)} /></Field>
                    <Field label="Treasury Deposit Date"><input type="date" className="input" value={h.meta.tax_deposit_date || ''} onChange={(e) => setMeta('tax_deposit_date', e.target.value)} /></Field>
                </>}
            </div>

            <div className="card mb-3 overflow-x-auto">
                <table className="tbl min-w-[1100px]">
                    <thead><tr>
                        <th className="w-8">SL</th><th className="w-20">Dr / Cr</th><th className="w-80">Ledger</th><th className="w-72">Against Bill</th>
                        {lk.cost_centres?.length > 0 && <th className="w-44">Cost Centre</th>}<th>Line Note</th><th className="num w-32">Debit</th><th className="num w-32">Credit</th><th className="w-8"></th>
                    </tr></thead>
                    <tbody>
                        {lines.map((l, i) => {
                            const led = byId[l.ledger_id];
                            const party = led && (led.kind === 'customer' || led.kind === 'supplier');
                            const bl = bills[l.ledger_id] || [];
                            return (
                                <tr key={l.key} className="align-top">
                                    <td className="pt-3 text-slate-400">{i + 1}</td>
                                    <td>
                                        <select className="input" style={{ minWidth: '4.5rem' }} value={l.side} onChange={(e) => setLine(i, { side: e.target.value })}>
                                            <option value="Dr">Dr</option><option value="Cr">Cr</option>
                                        </select>
                                    </td>
                                    <td>
                                        <SearchSelect value={l.ledger_id} options={opts} onChange={(v) => setLine(i, { ledger_id: v, against_id: '' })} placeholder="Select ledger…" />
                                        {isCash(led) && <div className="mt-0.5 text-xs text-slate-400">{led.kind === 'bank' ? 'Bank account' : 'Cash'}</div>}
                                    </td>
                                    <td>
                                        {party ? (
                                            <select className="input" value={l.against_id} onChange={(e) => {
                                                const b = bl.find((x) => String(x.id) === e.target.value);
                                                setLine(i, { against_id: e.target.value, ...(b && !+l.amount && b.due > 0 ? { amount: b.due } : {}) });
                                            }}>
                                                <option value="">On account (no bill)</option>
                                                {bl.filter((b) => b.due > 0 || String(b.id) === String(l.against_id)).map((b) => (
                                                    <option key={b.id} value={b.id}>{b.number} · {b.date} · due {money(b.due)}</option>
                                                ))}
                                            </select>
                                        ) : <span className="text-xs text-slate-400">—</span>}
                                    </td>
                                    {lk.cost_centres?.length > 0 && (
                                        <td><select className="input" value={l.cost_centre_id || ''} onChange={(e) => setLine(i, { cost_centre_id: e.target.value })}>
                                            <option value="">—</option>{lk.cost_centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                        </select></td>
                                    )}
                                    <td><input className="input" value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} /></td>
                                    {['Dr', 'Cr'].map((s) => (
                                        <td key={s}>
                                            {l.side === s && (
                                                <input className="input text-right" type="number" step="any" min="0" value={l.amount}
                                                    onChange={(e) => setLine(i, { amount: e.target.value })} onDoubleClick={() => balance(i)} title="Double-click to fill the difference" />
                                            )}
                                        </td>
                                    ))}
                                    <td className="pt-2"><button className="text-lg text-rose-500 hover:text-rose-700" title="Remove" onClick={() => setLines((ls) => ls.length > 2 ? ls.filter((_, j) => j !== i) : ls)}>×</button></td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot className="bg-slate-50 font-semibold">
                        <tr>
                            <td colSpan={lk.cost_centres?.length > 0 ? 6 : 5} className="px-3 py-2">
                                <div className="flex flex-wrap gap-2">
                                    <button className="btn-light" onClick={() => setLines((ls) => [...ls, line(diff > 0 ? 'Cr' : 'Dr')])}>+ Add line</button>
                                    {slug === 'payment' && <>
                                        <button className="btn-light" onClick={() => addSys('vds_payable', 'Cr')}>+ VDS deducted</button>
                                        <button className="btn-light" onClick={() => addSys('tds_payable', 'Cr')}>+ TDS deducted</button>
                                    </>}
                                    {slug === 'receipt' && <button className="btn-light" onClick={() => addSys('vds_receivable', 'Dr')}>+ VDS deducted by customer</button>}
                                    <span className={`self-center text-sm ${diff ? 'text-rose-600' : 'text-emerald-700'}`}>{diff ? `Difference ${money(Math.abs(diff))} (${diff > 0 ? 'Dr' : 'Cr'} more)` : 'Balanced'}</span>
                                </div>
                            </td>
                            <td className="num px-3">{money(dr)}</td><td className="num px-3">{money(cr)}</td><td></td>
                        </tr>
                    </tfoot>
                </table>
                {lineErr.length > 0 && <div className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">{lineErr.map((m, i) => <div key={i}>{m}</div>)}</div>}
            </div>

            <div className="card p-4">
                <Field label="Narration"><textarea rows="3" className="input" value={h.narration} onChange={(e) => set('narration', e.target.value)} /></Field>
                <p className="mt-2 text-xs text-slate-500">Tip: double-click an amount box to fill in the remaining difference. VDS lines are picked up by Mushak-9.1 notes 24 / 29.</p>
            </div>
        </>
    );
}
