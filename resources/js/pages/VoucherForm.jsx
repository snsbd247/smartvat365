import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { calcImportLine, calcLine, dmy, money, qty as fq, round2, today } from '../lib/format';
import { useToast } from '../lib/toast';
import { Field, PageHeader, SearchSelect, Spinner } from '../components/ui';
import AccountForm from './AccountForm';
import { VTYPES } from './voucherTypes';

const blankLine = () => ({ key: Math.random(), item_id: '', description: '', qty: '', rate: '', discount_amount: '', sd_rate: 0, vat_rate: 15, rebatable: true, stock: null, unit: '', cd_rate: 0, rd_rate: 0, at_rate: 0, ait_rate: 0, batch_no: '', expiry_date: '' });
const DUTIES = [['cd', 'CD'], ['rd', 'RD'], ['at', 'AT'], ['ait', 'AIT']];

export default function VoucherFormSwitch() {
    const { slug } = useParams();
    return VTYPES[slug]?.accounts ? <AccountForm key={slug} /> : <VoucherForm key={slug} />;
}

function VoucherForm() {
    const { slug, id } = useParams();
    const t = VTYPES[slug];
    const nav = useNavigate();
    const toast = useToast();
    const { me } = useAuth();
    const [lk, setLk] = useState(null);
    const [h, setH] = useState(null);
    const [lines, setLines] = useState([blankLine()]);
    const [againstList, setAgainstList] = useState([]);
    const [declared, setDeclared] = useState({});
    const [orders, setOrders] = useState([]);       // approved sales orders with pending qty (sales only)
    const [qs] = useSearchParams();   // Mushak-4.3 price in force per item (sales only)
    const [errs, setErrs] = useState({});
    const [busy, setBusy] = useState(false);
    const [prices, setPrices] = useState({});      // price-level prices in force: item_id => slabs (sales only)

    // Mushak-4.3 price in force on the invoice date
    const invDate = h?.date;
    useEffect(() => {
        if (slug !== 'sales' || !invDate) return;
        api.get('/io-declarations/current', { params: { date: invDate } }).then((r) => setDeclared(r.data || {}));
    }, [slug, invDate]);

    // price list of the chosen price level on the invoice date
    const level = h?.price_level_id;
    useEffect(() => {
        if (slug !== 'sales' || !level || !invDate) { setPrices({}); return; }
        api.get('/sales-prices/in-force', { params: { price_level_id: level, date: invDate } }).then((r) => setPrices(r.data || {}));
    }, [slug, level, invDate]);

    useEffect(() => {
        (async () => {
            const { data: L } = await api.get('/lookups');
            setLk(L);
            if (slug === 'sales') api.get('/sales-orders', { params: { open: 1 } }).then((r) => setOrders(r.data));
            if (t.against) {
                // a debit note can return goods of a local purchase or of an import
                const from = slug === 'debit-note' ? ['purchase', 'import'] : [t.against];
                Promise.all(from.map((s) => api.get(`/vouchers/${s}`, { params: { status: 'approved' } })))
                    .then((rs) => setAgainstList(rs.flatMap((r) => r.data)));
            }
            if (id) {
                const { data: v } = await api.get(`/vouchers/${slug}/${id}`);
                if (v.status !== 'draft') { toast('Only draft vouchers can be edited', 'error'); nav(`/vouchers/${slug}/${id}`); return; }
                setH({ ...v, issue_time: v.issue_time?.slice(0, 5) || '', meta: v.meta || {}, duty_ledger_id: v.duty_ledger_id || '' });
                setLines(v.lines.map((l) => ({ ...l, key: l.id, unit: l.item?.unit?.name, stock: null, batch_no: l.batch?.batch_no || '', expiry_date: l.batch?.expiry_date || '' })));
            } else {
                const branch = me.user.branch_id || L.branches[0]?.id;
                setH({
                    date: today(), issue_time: new Date().toTimeString().slice(0, 5),
                    branch_id: branch, location_id: L.locations.find((x) => x.branch_id == branch)?.id || L.locations[0]?.id,
                    party_id: '', account_ledger_id: (L[t.account].find((x) => (t.imp ? /^import/i : /^local/i).test(x.name)) || L[t.account][0])?.id || '', against_id: '',
                    party_name: '', party_address: '', party_bin: '', party_nid: '',
                    vehicle_no: '', delivery_date: today(), destination: '', reference: '', reason: '',
                    supply_type: t.imp ? 'import' : 'local', meta: {}, duty_ledger_id: '', supplier_challan_no: '', supplier_challan_date: '', narration: '', less_amount: 0, add_amount: 0,
                    sales_order_id: '', price_level_id: '',
                });
                if (slug === 'sales' && qs.get('order')) loadOrder(qs.get('order'));
            }
        })();
    }, [slug, id]);

    const itemById = useMemo(() => Object.fromEntries((lk?.items || []).map((i) => [i.id, i])), [lk]);
    const items = useMemo(() => (lk?.items || []).map((i) => ({ value: i.id, label: `${i.code} - ${i.name}`, sub: i.hs_code ? `HS ${i.hs_code} · ${i.unit?.name}` : i.unit?.name, item: i })), [lk]);
    const parties = useMemo(() => (lk?.[t.party] || []).map((p) => ({ value: p.id, label: p.name, sub: [p.bin && `BIN ${p.bin}`, p.address].filter(Boolean).join(' · '), p })), [lk, t]);

    if (!lk || !h) return <Spinner />;

    const set = (k, v) => setH((x) => ({ ...x, [k]: v }));
    const pickParty = (val, o) => {
        setH((x) => ({ ...x, party_id: val, party_name: o.p.name, party_address: [o.p.address, o.p.city].filter(Boolean).join(', '), party_bin: o.p.bin || '', party_nid: o.p.nid || '' }));
        if (slug === 'sales' && o.p.price_level_id && String(o.p.price_level_id) !== String(h.price_level_id || '')) changeLevel(o.p.price_level_id);
    };

    // price-level price for a quantity: the slab with the largest minimum quantity not above it
    const priceOf = (map, itemId, q) => {
        const slabs = map[itemId];
        if (!slabs?.length) return null;
        return slabs.find((s) => Number(q || 0) >= s.min_qty) || slabs[slabs.length - 1];
    };
    const withPrice = (l, map = prices) => {
        const p = l.item_id && priceOf(map, l.item_id, l.qty);
        if (!p) return l;
        return { ...l, rate: p.rate, discount_amount: p.discount_pct ? Math.round(Number(l.qty || 0) * p.rate * p.discount_pct) / 100 : 0, auto: true };
    };
    // choosing a price level re-prices every line from its list
    async function changeLevel(lv) {
        setH((x) => ({ ...x, price_level_id: lv }));
        if (!lv) return;
        const { data } = await api.get('/sales-prices/in-force', { params: { price_level_id: lv, date: h.date } });
        setPrices(data || {});
        setLines((ls) => ls.map((l) => withPrice(l, data || {})));
    }

    const setLine = (i, patch) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    const pickItem = async (i, val, o) => {
        const it = o.item;
        // an import takes the item's default duty rates (CD, RD, AT, AIT) from the stock item master
        const duty = t.imp ? { cd_rate: it.cd_rate, rd_rate: it.rd_rate, at_rate: it.at_rate, ait_rate: it.ait_rate } : {};
        setLines((ls) => ls.map((l, j) => (j !== i ? l : withPrice({ ...l, item_id: val, description: it.description || '', rate: it[t.priceKey] || '', sd_rate: it.sd_rate, vat_rate: it.vat_rate, ...duty, unit: it.unit?.name, stock: null, auto: false }))));
        if (it.item_type !== 'service') {
            const { data } = await api.get(`/items/${val}/stock`);
            setLine(i, { stock: data.stock });
        }
    };

    // Sales invoice made from a sales order: customer and pending quantities come from the order
    async function loadOrder(oid) {
        if (!oid) { setH((x) => ({ ...x, sales_order_id: '' })); return; }
        const { data: o } = await api.get(`/sales-orders/${oid}`);
        setH((x) => ({ ...x, sales_order_id: o.id, party_id: o.party_id, party_name: o.party_name, party_address: o.party_address || '', party_bin: o.party_bin || '',
            branch_id: o.branch_id, reference: o.reference || x.reference, destination: o.destination || x.destination, delivery_date: o.delivery_date || x.delivery_date }));
        const open = o.lines.filter((l) => l.pending > 0);
        setLines(open.length ? open.map((l) => ({ ...blankLine(), item_id: l.item_id, description: l.description || '', qty: l.pending, rate: l.rate, sd_rate: l.sd_rate, vat_rate: l.vat_rate, unit: l.item?.unit?.name })) : [blankLine()]);
    }

    // Copy lines of the original invoice into a credit/debit note
    const pickAgainst = async (val) => {
        set('against_id', val);
        if (!val) return;
        const src = againstList.find((x) => String(x.id) === String(val));
        const { data: v } = await api.get(`/vouchers/${src?.vtype === 'IMPORT' ? 'import' : t.against}/${val}`);
        setH((x) => ({ ...x, against_id: val, party_id: v.party_id, party_name: v.party_name, party_address: v.party_address, party_bin: v.party_bin, account_ledger_id: v.account_ledger_id,
            supply_type: v.vtype === 'IMPORT' ? 'import' : 'local' }));
        setLines(v.lines.map((l) => ({ ...blankLine(), batch_no: l.batch?.batch_no || '', item_id: l.item_id, description: l.description, qty: l.qty, rate: l.rate, discount_amount: l.discount_amount, sd_rate: l.sd_rate, vat_rate: l.vat_rate,
            cd_rate: l.cd_rate, rd_rate: l.rd_rate, at_rate: l.at_rate, ait_rate: l.ait_rate, rebatable: l.rebatable, unit: l.item?.unit?.name })));
    };

    // import debit note: same duty maths as the import it returns
    const imp = t.imp || (slug === 'debit-note' && h.supply_type === 'import');
    const calc = lines.map((l) => (imp ? calcImportLine(l) : calcLine(l, t.purchaseSide)));
    const setMeta = (k, v) => setH((x) => ({ ...x, meta: { ...(x.meta || {}), [k]: v } }));
    const tot = (k) => round2(calc.reduce((a, c) => a + c[k], 0));
    const totalAmount = tot('net');
    const net = round2(totalAmount - (+h.less_amount || 0) + (+h.add_amount || 0));

    const save = async () => {
        setBusy(true); setErrs({});
        const body = { ...h, lines: lines.filter((l) => l.item_id).map(({ key, stock, unit, item, auto, ...l }) => l) };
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

    return (
        <>
            <PageHeader title={`${id ? 'Edit' : 'New'} ${t.title}`} subtitle={t.form}>
                <button className="btn-light" onClick={() => nav(-1)}>Back</button>
                <button className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </PageHeader>

            <div className="card mb-3 grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
                <Field label="Date" required error={E('date')}><input type="date" className="input" value={h.date} onChange={(e) => set('date', e.target.value)} /></Field>
                {slug !== 'purchase' && !t.imp && <Field label="Issue Time" error={E('issue_time')}><input type="time" className="input" value={h.issue_time || ''} onChange={(e) => set('issue_time', e.target.value)} /></Field>}
                <Field label="Branch" required error={E('branch_id')}>
                    <select className="input" value={h.branch_id} onChange={(e) => set('branch_id', e.target.value)}>{lk.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                <Field label="Location / Store" required error={E('location_id')}>
                    <select className="input" value={h.location_id} onChange={(e) => set('location_id', e.target.value)}>{lk.locations.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
                </Field>
                {t.against && (
                    <Field label={`Against ${t.against === 'sales' ? 'Sales Invoice' : 'Purchase / Import'}`} required error={E('against_id')} className="md:col-span-2">
                        <SearchSelect value={h.against_id} onChange={pickAgainst}
                            options={againstList.map((v) => ({ value: v.id, label: v.number, sub: `${v.vtype === 'IMPORT' ? `Import · BE ${v.supplier_challan_no || ''} · ` : ''}${v.party_name} · ${money(v.net_amount)}` }))} />
                    </Field>
                )}
                {slug === 'sales' && (
                    <Field label="From Sales Order (optional)" error={E('sales_order_id')} className="md:col-span-2">
                        <SearchSelect value={h.sales_order_id || ''} onChange={loadOrder} placeholder="Direct invoice (no order)"
                            options={[{ value: '', label: 'Direct invoice (no order)' }, ...(h.sales_order && !orders.some((o) => o.id === h.sales_order.id) ? [{ value: h.sales_order.id, label: h.sales_order.number }] : []),
                                ...orders.map((o) => ({ value: o.id, label: o.number, sub: `${o.party_name} · pending ${fq(o.pending_qty)}${o.reference ? ` · PO ${o.reference}` : ''}` }))]} />
                    </Field>
                )}
                {!t.note && lk.cost_centres?.length > 0 && (
                    <Field label="Cost Centre" error={E('cost_centre_id')}>
                        <select className="input" value={h.cost_centre_id || ''} onChange={(e) => set('cost_centre_id', e.target.value)}>
                            <option value="">None</option>{lk.cost_centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    </Field>
                )}
                {slug === 'sales' && lk.price_levels?.length > 0 && (
                    <Field label="Price Level" error={E('price_level_id')}>
                        <select className="input" value={h.price_level_id || ''} onChange={(e) => changeLevel(e.target.value)}>
                            <option value="">None (item price)</option>{lk.price_levels.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </Field>
                )}
                <Field label={t.partyLabel} required error={E('party_id')} className="md:col-span-2">
                    <SearchSelect value={h.party_id} onChange={pickParty} options={parties} disabled={(!!t.against && !!h.against_id) || !!h.sales_order_id} />
                </Field>
                <Field label={t.accountLabel} required error={E('account_ledger_id')}>
                    <select className="input" value={h.account_ledger_id} onChange={(e) => set('account_ledger_id', e.target.value)}>
                        {lk[t.account].map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                </Field>
                <Field label="BIN" error={E('party_bin')}><input className="input" value={h.party_bin || ''} onChange={(e) => set('party_bin', e.target.value)} /></Field>
                <Field label="Name on challan" className="md:col-span-2"><input className="input" value={h.party_name || ''} onChange={(e) => set('party_name', e.target.value)} /></Field>
                <Field label="Address" className="md:col-span-2"><input className="input" value={h.party_address || ''} onChange={(e) => set('party_address', e.target.value)} /></Field>
                {slug === 'purchase' && <>
                    <Field label="Supplier Challan / Bill No" error={E('supplier_challan_no')}><input className="input" value={h.supplier_challan_no || ''} onChange={(e) => set('supplier_challan_no', e.target.value)} /></Field>
                    <Field label="Supplier Challan Date"><input type="date" className="input" value={h.supplier_challan_date || ''} onChange={(e) => set('supplier_challan_date', e.target.value)} /></Field>
                </>}
                {t.imp && <>
                    <Field label="Bill of Entry No" required error={E('supplier_challan_no')}><input className="input" value={h.supplier_challan_no || ''} onChange={(e) => set('supplier_challan_no', e.target.value)} /></Field>
                    <Field label="Bill of Entry Date"><input type="date" className="input" value={h.supplier_challan_date || ''} onChange={(e) => set('supplier_challan_date', e.target.value)} /></Field>
                    <Field label="LC No"><input className="input" value={h.meta?.lc_no || ''} onChange={(e) => setMeta('lc_no', e.target.value)} /></Field>
                    <Field label="LC Date"><input type="date" className="input" value={h.meta?.lc_date || ''} onChange={(e) => setMeta('lc_date', e.target.value)} /></Field>
                    <Field label="Release Order No"><input className="input" value={h.meta?.release_order_no || ''} onChange={(e) => setMeta('release_order_no', e.target.value)} /></Field>
                    <Field label="Release Order Date"><input type="date" className="input" value={h.meta?.release_order_date || ''} onChange={(e) => setMeta('release_order_date', e.target.value)} /></Field>
                    <Field label="Imported From (Country)"><input className="input" value={h.meta?.import_from || ''} onChange={(e) => setMeta('import_from', e.target.value)} /></Field>
                    <Field label="Custom House">
                        <select className="input" value={h.meta?.custom_house || ''} onChange={(e) => setMeta('custom_house', e.target.value)}>
                            <option value="">Select…</option>
                            {lk.custom_houses.map((x) => <option key={x.id} value={x.name}>{x.name}{x.code ? ` (${x.code})` : ''}</option>)}
                            {h.meta?.custom_house && !lk.custom_houses.some((x) => x.name === h.meta.custom_house) && <option value={h.meta.custom_house}>{h.meta.custom_house}</option>}
                        </select>
                    </Field>
                    <Field label="CPC"><input className="input" value={h.meta?.cpc || ''} onChange={(e) => setMeta('cpc', e.target.value)} /></Field>
                    <Field label="Duties & Taxes Paid By" error={E('duty_ledger_id')} className="md:col-span-2">
                        <select className="input" value={h.duty_ledger_id || ''} onChange={(e) => set('duty_ledger_id', e.target.value)}>
                            <option value="">Customs Duty Payable (settle later)</option>
                            {lk.ledgers.filter((x) => ['cash', 'bank', 'supplier', 'general'].includes(x.kind)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                    </Field>
                </>}
                {slug !== 'purchase' && !t.imp && <Field label="Vehicle No"><input className="input" value={h.vehicle_no || ''} onChange={(e) => set('vehicle_no', e.target.value)} /></Field>}
                {slug === 'sales' && <>
                    <Field label="Delivery Date"><input type="date" className="input" value={h.delivery_date || ''} onChange={(e) => set('delivery_date', e.target.value)} /></Field>
                    <Field label="Destination" className="md:col-span-2"><input className="input" value={h.destination || ''} onChange={(e) => set('destination', e.target.value)} /></Field>
                </>}
                {t.note && <Field label="Reason" className="md:col-span-2"><input className="input" value={h.reason || ''} onChange={(e) => set('reason', e.target.value)} placeholder="e.g. damaged goods returned" /></Field>}
                {(slug === 'sales' || slug === 'purchase') && (
                    <Field label="Supply Type" error={E('supply_type')}>
                        <select className="input" value={h.supply_type || 'local'} onChange={(e) => set('supply_type', e.target.value)}>
                            {(slug === 'sales' ? [['local', 'Local Supply'], ['export', 'Direct Export'], ['deemed_export', 'Deemed Export']] : [['local', 'Local Purchase'], ['import', 'Import']])
                                .map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                    </Field>
                )}
                <Field label={slug === 'sales' && ['export', 'deemed_export'].includes(h.supply_type) ? 'Bill of Export No' : 'Reference'}><input className="input" value={h.reference || ''} onChange={(e) => set('reference', e.target.value)} /></Field>
            </div>

            <div className="card mb-3 overflow-x-auto">
                <table className={`tbl ${imp ? 'min-w-[1800px]' : 'min-w-[1350px]'}`}>
                    <thead><tr>
                        <th className="w-8">SL</th><th className="w-72">Item</th><th>Description</th><th className="num w-24">Qty</th><th className="w-14">Unit</th>
                        <th className="num w-28">Rate</th><th className="num w-24">Discount</th><th className="num w-28">{imp ? 'Assessable Value' : 'Value'}</th>
                        {imp && DUTIES.slice(0, 2).map(([k, l]) => <th key={k} className="num w-24">{l} %</th>)}
                        <th className="num w-16">SD %</th><th className="num w-24">SD</th><th className="num w-16">VAT %</th><th className="num w-24">VAT</th>
                        {imp && DUTIES.slice(2).map(([k, l]) => <th key={k} className="num w-24">{l} %</th>)}
                        {t.purchaseSide && <th className="w-16 text-center">Rebate</th>}
                        <th className="num w-28">Net</th><th className="w-8"></th>
                    </tr></thead>
                    <tbody>
                        {lines.map((l, i) => (
                            <tr key={l.key} className="align-top">
                                <td className="pt-3 text-slate-400">{i + 1}</td>
                                <td>
                                    <SearchSelect value={l.item_id} options={items} onChange={(v, o) => pickItem(i, v, o)} placeholder="Select item…" />
                                    {l.stock !== null && <div className={`mt-0.5 text-xs ${t.outgoing && +l.qty > l.stock ? 'text-rose-600' : 'text-slate-400'}`}>In stock: {fq(l.stock)} {l.unit}</div>}
                                    {(itemById[l.item_id]?.maintain_batch || l.batch_no) && (() => {
                                        const bs = (lk.batches || []).filter((b) => String(b.item_id) === String(l.item_id));
                                        const cur = bs.find((b) => b.batch_no === l.batch_no);
                                        const expired = cur?.expiry_date && cur.expiry_date < h.date;
                                        return (
                                            <div className="mt-1 flex gap-1">
                                                <input className="input py-0.5 text-xs" list={`batches-${i}`} placeholder={t.outgoing ? 'Batch no' : 'Batch no (new or existing)'} value={l.batch_no || ''} onChange={(e) => setLine(i, { batch_no: e.target.value })} />
                                                <datalist id={`batches-${i}`}>{bs.map((b) => <option key={b.id} value={b.batch_no}>{b.expiry_date ? `exp ${dmy(b.expiry_date)}` : ''}</option>)}</datalist>
                                                {!t.outgoing && !cur && <input type="date" className="input py-0.5 text-xs" title="Expiry date" value={l.expiry_date || ''} onChange={(e) => setLine(i, { expiry_date: e.target.value })} />}
                                                {cur?.expiry_date && <span className={`self-center text-xs whitespace-nowrap ${expired ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{expired ? 'Expired' : 'Exp'} {dmy(cur.expiry_date)}</span>}
                                            </div>
                                        );
                                    })()}
                                    {E(`lines.${i}.batch_no`) && <div className="text-xs text-rose-600">{E(`lines.${i}.batch_no`)}</div>}
                                </td>
                                <td><input className="input" style={{ minWidth: '9rem' }} value={l.description || ''} onChange={(e) => setLine(i, { description: e.target.value })} /></td>
                                <td><input className="input text-right" style={{ minWidth: '5.5rem' }} type="number" step="any" value={l.qty} onChange={(e) => setLines((ls) => ls.map((x, j) => (j !== i ? x : x.auto ? withPrice({ ...x, qty: e.target.value }) : { ...x, qty: e.target.value })))} /></td>
                                <td className="pt-3 text-xs text-slate-500">{l.unit}</td>
                                <td><input className="input text-right" style={{ minWidth: '6.5rem' }} type="number" step="any" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value, auto: false })} />
                                    {declared[l.item_id] && l.rate !== '' && Number(l.rate) + 0.005 < Number(declared[l.item_id].sale_price) && (
                                        <div className="text-xs text-amber-700" title={declared[l.item_id].number}>Below Mushak-4.3 price {money(declared[l.item_id].sale_price)}</div>)}</td>
                                <td><input className="input text-right" style={{ minWidth: '5.5rem' }} type="number" step="any" value={l.discount_amount} onChange={(e) => setLine(i, { discount_amount: e.target.value })} /></td>
                                <td className="num pt-3">{money(calc[i].base)}</td>
                                {imp && DUTIES.slice(0, 2).map(([k]) => (
                                    <td key={k}>
                                        <input className="input text-right" style={{ minWidth: '4.5rem' }} type="number" step="any" value={l[`${k}_rate`]} onChange={(e) => setLine(i, { [`${k}_rate`]: e.target.value })} />
                                        <div className="mt-0.5 text-right text-xs text-slate-500">{money(calc[i][k])}</div>
                                    </td>
                                ))}
                                <td><input className="input text-right" style={{ minWidth: '4.5rem' }} type="number" step="any" value={l.sd_rate} onChange={(e) => setLine(i, { sd_rate: e.target.value })} /></td>
                                <td className="num pt-3">{money(calc[i].sd)}</td>
                                <td><input className="input text-right" style={{ minWidth: '4.5rem' }} type="number" step="any" value={l.vat_rate} onChange={(e) => setLine(i, { vat_rate: e.target.value })} /></td>
                                <td className="num pt-3">{money(calc[i].vat)}</td>
                                {imp && DUTIES.slice(2).map(([k]) => (
                                    <td key={k}>
                                        <input className="input text-right" style={{ minWidth: '4.5rem' }} type="number" step="any" value={l[`${k}_rate`]} onChange={(e) => setLine(i, { [`${k}_rate`]: e.target.value })} />
                                        <div className="mt-0.5 text-right text-xs text-slate-500">{money(calc[i][k])}</div>
                                    </td>
                                ))}
                                {t.purchaseSide && <td className="pt-3 text-center"><input type="checkbox" checked={l.rebatable !== false} onChange={(e) => setLine(i, { rebatable: e.target.checked })} title="Input VAT can be claimed" /></td>}
                                <td className="num pt-3 font-medium">{money(calc[i].net)}</td>
                                <td className="pt-2"><button className="text-lg text-rose-500 hover:text-rose-700" title="Remove" onClick={() => setLines((ls) => ls.length > 1 ? ls.filter((_, j) => j !== i) : [blankLine()])}>×</button></td>
                            </tr>
                        ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-semibold">
                        <tr>
                            <td colSpan="3" className="px-3 py-2"><button className="btn-light" onClick={() => setLines((ls) => [...ls, blankLine()])}>+ Add line</button></td>
                            <td className="num px-3">{fq(lines.reduce((a, l) => a + (+l.qty || 0), 0))}</td><td colSpan="3"></td>
                            <td className="num px-3">{money(tot('base'))}</td>
                            {imp && DUTIES.slice(0, 2).map(([k]) => <td key={k} className="num px-3 text-xs">{money(tot(k))}</td>)}
                            <td></td><td className="num px-3">{money(tot('sd'))}</td><td></td>
                            <td className="num px-3">{money(tot('vat'))}</td>
                            {imp && DUTIES.slice(2).map(([k]) => <td key={k} className="num px-3 text-xs">{money(tot(k))}</td>)}{t.purchaseSide && <td className="num px-3 text-xs">{money(tot('rebate'))}</td>}
                            <td className="num px-3">{money(totalAmount)}</td><td></td>
                        </tr>
                    </tfoot>
                </table>
                {lineErr.length > 0 && <div className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">{lineErr.map((m, i) => <div key={i}>{m}</div>)}</div>}
            </div>

            <div className="grid gap-3 md:grid-cols-3">
                <div className="card p-4 md:col-span-2">
                    <Field label="Narration"><textarea rows="3" className="input" value={h.narration || ''} onChange={(e) => set('narration', e.target.value)} /></Field>
                </div>
                <div className="card space-y-2 p-4 text-sm">
                    <div className="flex justify-between"><span>Total Amount</span><span className="tabular-nums">{money(totalAmount)}</span></div>
                    {!t.note && <>
                        <div className="flex items-center justify-between gap-3"><span>Less</span><input className="input w-32 text-right" type="number" step="any" value={h.less_amount} onChange={(e) => set('less_amount', e.target.value)} /></div>
                        <div className="flex items-center justify-between gap-3"><span>Add</span><input className="input w-32 text-right" type="number" step="any" value={h.add_amount} onChange={(e) => set('add_amount', e.target.value)} /></div>
                    </>}
                    <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Net Amount</span><span className="tabular-nums">Tk {money(net)}</span></div>
                    <button className="btn-primary mt-2 w-full" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
                </div>
            </div>
        </>
    );
}
