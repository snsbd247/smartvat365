import { useEffect, useMemo, useRef, useState } from 'react';

export function Field({ label, error, required, className = '', children }) {
    return (
        <div className={className}>
            {label && <label className="mb-1 block">{label}{required && <span className="text-rose-500"> *</span>}</label>}
            {children}
            {error && <p className="mt-0.5 text-xs text-rose-600">{Array.isArray(error) ? error[0] : error}</p>}
        </div>
    );
}

export function PageHeader({ title, subtitle, children }) {
    return (
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
                <h1 className="text-xl font-semibold text-slate-800">{title}</h1>
                {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">{children}</div>
        </div>
    );
}

export function StatusBadge({ status }) {
    const c = { draft: 'bg-amber-100 text-amber-800', approved: 'bg-emerald-100 text-emerald-800', submitted: 'bg-emerald-100 text-emerald-800', disposed: 'bg-emerald-100 text-emerald-800', applied: 'bg-sky-100 text-sky-800', closed: 'bg-slate-200 text-slate-700', rejected: 'bg-rose-100 text-rose-700', cancelled: 'bg-rose-100 text-rose-700' };
    return <span className={`badge ${c[status] || 'bg-slate-100'}`}>{status}</span>;
}

export function Spinner() {
    return <div className="p-10 text-center text-slate-400">Loading…</div>;
}

export function Empty({ text = 'No records found' }) {
    return <div className="p-10 text-center text-slate-400">{text}</div>;
}

/**
 * Type-to-search dropdown. options: [{value, label, sub}]
 */
export function SearchSelect({ options, value, onChange, placeholder = 'Select…', disabled, className = '', autoFocus }) {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState('');
    const [hi, setHi] = useState(0);
    const box = useRef(null);
    const selected = options.find((o) => String(o.value) === String(value));

    const list = useMemo(() => {
        const s = q.trim().toLowerCase();
        const f = s ? options.filter((o) => (o.label + ' ' + (o.sub || '')).toLowerCase().includes(s)) : options;
        return f.slice(0, 100);
    }, [q, options]);

    useEffect(() => {
        const close = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, []);

    const pick = (o) => { onChange(o.value, o); setOpen(false); setQ(''); };
    const key = (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, list.length - 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
        else if (e.key === 'Enter' && open && list[hi]) { e.preventDefault(); pick(list[hi]); }
        else if (e.key === 'Escape') setOpen(false);
    };

    return (
        <div ref={box} className={`relative ${className}`}>
            <input
                className="input pr-6"
                disabled={disabled}
                autoFocus={autoFocus}
                placeholder={selected ? selected.label : placeholder}
                value={open ? q : selected?.label || ''}
                onFocus={() => { setOpen(true); setHi(0); }}
                onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
                onKeyDown={key}
            />
            <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-slate-400">▾</span>
            {open && !disabled && (
                <div className="absolute z-30 mt-1 max-h-64 w-full min-w-56 overflow-auto rounded-md border border-slate-200 bg-white shadow-lg">
                    {list.length === 0 && <div className="px-3 py-2 text-sm text-slate-400">No match</div>}
                    {list.map((o, i) => (
                        <div key={o.value}
                            onMouseDown={(e) => { e.preventDefault(); pick(o); }}
                            onMouseEnter={() => setHi(i)}
                            className={`cursor-pointer px-3 py-1.5 text-sm ${i === hi ? 'bg-brand-50' : ''} ${String(o.value) === String(value) ? 'font-semibold' : ''}`}>
                            {o.label}
                            {o.sub && <div className="text-xs text-slate-400">{o.sub}</div>}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export function Modal({ title, onClose, children, wide }) {
    return (
        <div className="no-print fixed inset-0 z-40 flex items-start justify-center overflow-auto bg-slate-900/40 p-4 pt-12" onMouseDown={onClose}>
            <div className={`card w-full ${wide ? 'max-w-4xl' : 'max-w-xl'}`} onMouseDown={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <h2 className="font-semibold">{title}</h2>
                    <button className="text-xl leading-none text-slate-400 hover:text-slate-600" onClick={onClose}>×</button>
                </div>
                <div className="p-4">{children}</div>
            </div>
        </div>
    );
}

export function DateRange({ from, to, onChange, children }) {
    return (
        <div className="no-print card mb-4 flex flex-wrap items-end gap-3 p-3">
            <Field label="From"><input type="date" className="input" value={from} onChange={(e) => onChange({ from: e.target.value, to })} /></Field>
            <Field label="To"><input type="date" className="input" value={to} onChange={(e) => onChange({ from, to: e.target.value })} /></Field>
            {children}
        </div>
    );
}

/** "Excel" button: downloads the tables on the page as CSV. */
export function ExportBtn({ name }) {
    const run = async () => (await import('../lib/exportCsv')).exportTables(name);
    return <button className="btn-light" onClick={run} title="Download as CSV (opens in Excel)">Excel</button>;
}
