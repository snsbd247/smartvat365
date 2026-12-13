import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Empty, ExportBtn, Field, PageHeader, SearchSelect, Spinner } from '../components/ui';

/** Sales price list per price level: item, applicable from, minimum quantity (slab), rate, discount %. */
export function SalesPriceList() {
    const { can } = useAuth();
    const toast = useToast();
    const [lk, setLk] = useState(null);
    const [level, setLevel] = useState('');
    const [item, setItem] = useState('');
    const [rows, setRows] = useState(null);
    const blank = { id: null, item_id: '', applicable_from: today(), min_qty: '', rate: '', discount_pct: '' };
    const [f, setF] = useState(blank);
    const [errs, setErrs] = useState({});

    useEffect(() => { api.get('/lookups').then((r) => { setLk(r.data); setLevel(r.data.price_levels[0]?.id || ''); }); }, []);
    const load = () => { if (!level) { setRows([]); return; } setRows(null); api.get('/sales-prices', { params: { price_level_id: level, item_id: item || undefined } }).then((r) => setRows(r.data)); };
    useEffect(load, [level, item]);
    const items = useMemo(() => (lk?.items || []).filter((i) => i.item_type !== 'raw').map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: `item price ${money(i.sale_price)}` })), [lk]);
    if (!lk) return <Spinner />;

    const save = async () => {
        setErrs({});
        try {
            const body = { ...f, price_level_id: level };
            if (f.id) await api.put(`/sales-prices/${f.id}`, body); else await api.post('/sales-prices', body);
            toast('Saved'); setF({ ...blank, applicable_from: f.applicable_from }); load();
        } catch (e) { const er = errorOf(e); setErrs(er.fields || {}); toast(er.message, 'error'); }
    };
    const del = async (r) => { if (!confirm('Delete this price?')) return; await api.delete(`/sales-prices/${r.id}`); load(); };

    if (!lk.price_levels.length) {
        return (<><PageHeader title="Sales Price List" /><div className="card p-6 text-sm">No price level yet. <Link to="/masters/price-levels">Create a price level</Link> first (e.g. Wholesale, Retail, Dealer).</div></>);
    }
    return (
        <>
            <PageHeader title="Sales Price List" subtitle="Prices per price level from a date, with quantity slabs. A sales invoice with that price level (or a customer set to it) takes these rates.">
                {rows?.length > 0 && <ExportBtn name="sales-prices" />}
                <Link className="btn-light" to="/masters/price-levels">Price Levels</Link>
            </PageHeader>
            <div className="card mb-3 flex flex-wrap items-end gap-3 p-3">
                <Field label="Price Level"><select className="input" value={level} onChange={(e) => setLevel(e.target.value)}>{lk.price_levels.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
                <Field label="Item" className="w-72"><SearchSelect value={item} onChange={setItem} options={[{ value: '', label: 'All items' }, ...items]} /></Field>
            </div>
            {can('manager') && (
                <div className="card mb-3 grid items-end gap-3 p-3 md:grid-cols-6">
                    <Field label="Item" required error={errs.item_id} className="md:col-span-2"><SearchSelect value={f.item_id} onChange={(v) => setF({ ...f, item_id: v })} options={items} placeholder="Select item…" /></Field>
                    <Field label="Applicable from" required error={errs.applicable_from}><input type="date" className="input" value={f.applicable_from} onChange={(e) => setF({ ...f, applicable_from: e.target.value })} /></Field>
                    <Field label="Minimum qty (slab)" error={errs.min_qty}><input type="number" min="0" className="input text-right" placeholder="0" value={f.min_qty} onChange={(e) => setF({ ...f, min_qty: e.target.value })} /></Field>
                    <Field label="Rate" required error={errs.rate}><input type="number" min="0" className="input text-right" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></Field>
                    <Field label="Discount %" error={errs.discount_pct}><input type="number" min="0" max="100" className="input text-right" value={f.discount_pct} onChange={(e) => setF({ ...f, discount_pct: e.target.value })} /></Field>
                    <div className="flex gap-2 md:col-span-6"><button className="btn-primary" onClick={save}>{f.id ? 'Update' : 'Add Price'}</button>{f.id && <button className="btn-light" onClick={() => setF(blank)}>Cancel edit</button>}</div>
                </div>
            )}
            <div className="card overflow-x-auto">
                {!rows ? <Spinner /> : rows.length === 0 ? <Empty /> : (
                    <table className="tbl">
                        <thead><tr><th>Item</th><th>Applicable From</th><th className="num">Min Qty</th><th className="num">Rate</th><th className="num">Discount %</th><th className="num">Net Rate</th><th></th></tr></thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id}>
                                    <td>{r.item?.code} - {r.item?.name}</td><td>{dmy(r.applicable_from)}</td><td className="num">{qty(r.min_qty)} {r.item?.unit?.name}</td>
                                    <td className="num">{money(r.rate)}</td><td className="num">{Number(r.discount_pct) || ''}</td><td className="num">{money(r.rate * (1 - r.discount_pct / 100))}</td>
                                    <td className="whitespace-nowrap">{can('manager') && <><button className="text-sky-700" onClick={() => setF({ id: r.id, item_id: r.item_id, applicable_from: r.applicable_from, min_qty: r.min_qty, rate: r.rate, discount_pct: r.discount_pct })}>Edit</button> <button className="ml-2 text-rose-600" onClick={() => del(r)}>Delete</button></>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </>
    );
}
