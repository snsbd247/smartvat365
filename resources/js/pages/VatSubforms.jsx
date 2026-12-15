import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { NbrHead } from '../components/PrintParts';
import api, { errorOf } from '../lib/api';
import { dmy, money, qty } from '../lib/format';
import { ExportBtn, PageHeader, Spinner } from '../components/ui';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const R = 'text-right';
const C = 'text-center';
const num = (k) => ({ get: (r) => (r[k] === null || r[k] === undefined ? '' : money(r[k])), cls: R, sum: k });
const txt = (k, cls = '') => ({ get: (r) => r[k], cls });
const date = (k) => ({ get: (r) => (r[k] ? dmy(r[k]) : ''), cls: C });
const blank = { get: () => '', cls: '' };

/** Columns of the sub-forms published with Mushak-9.1: [heading, width %, cell]. The serial number column is added to each. */
const FORMS = {
    Ka: [['Commercial Description of Goods/Service', 24, txt('description')], ['Goods/Service Code', 13, txt('hs_code', C)], ['Name of Goods/Service', 19, txt('item')],
        ['Value (a)', 12, num('value')], ['SD (b)', 10, num('sd')], ['VAT (c)', 11, num('vat')], ['Remarks', 0, blank]],
    Kha: [['Category', 14, blank], ['Commercial Description of Goods/Service', 17, txt('description')], ['Goods/Service Code', 12, txt('hs_code', C)], ['Name of Goods/Service', 15, txt('item')],
        ['Value (a)', 11, num('value')], ['SD (b)', 9, num('sd')], ['VAT (c)', 10, num('vat')], ['Remarks', 0, blank]],
    Ga: [['Description of Goods/Service', 17, txt('description')], ['Goods/Service Code', 12, txt('hs_code', C)], ['Name of Goods/Service', 15, txt('item')], ['Unit (a)', 7, txt('unit', C)],
        ['Quantity (b)', 9, { get: (r) => qty(r.qty), cls: R }], ['Actual Sales/Purchase Value (c)', 12, num('value')], ['SD (d)', 8, num('sd')], ['VAT (e)', 9, num('vat')], ['Remarks', 0, blank]],
    Gha: [["Supplier's BIN", 13, txt('bin', C)], ["Supplier's Name", 14, txt('party')], ["Supplier's Address", 15, txt('address')], ['Value of Supply', 11, num('value')], ['VAT Deducted', 10, num('vat')],
        ['Invoice No (Challan / Bill No etc.)', 10, txt('bill_no')], ['Invoice / Bill Date', 9, date('bill_date')], ['Tax Deposited in Account Code', 9, txt('account_code', C)], ['Remarks', 0, txt('remarks')]],
    Uma: [["Buyer's BIN", 13, txt('bin', C)], ["Buyer's Name", 14, txt('party')], ["Buyer's Address", 15, txt('address')], ['Value', 11, num('value')], ['VAT Deducted', 10, num('vat')],
        ['Invoice No (Challan / Bill No etc.)', 10, txt('bill_no')], ['Invoice / Bill Date', 9, date('bill_date')], ['Tax Deposited in Account Code', 9, txt('account_code', C)], ['Remarks', 0, txt('remarks')]],
    Cha: [['Bill of Entry Number', 28, txt('bill_no')], ['Date', 11, date('bill_date')], ['Custom House / Customs Station', 25, txt('custom_house')], ['Amount of Advance Tax', 16, num('vat')], ['Remarks', 0, blank]],
    Chha: [['Treasury Challan Number', 17, txt('challan_no')], ['Bank', 16, txt('bank')], ['Branch', 15, txt('branch')], ['Date', 10, date('date')], ['Tax Deposited in Account Code', 14, txt('account_code', C)],
        ['Amount', 12, num('amount')], ['Remarks', 0, txt('remarks')]],
    // the published set has no table for the notes on debit / credit notes: they are listed document by document
    Statement: [['Note No', 14, txt('number')], ['Date', 10, date('date')], ['Name of Party', 18, txt('party')], ['BIN', 14, txt('bin', C)], ['Name of Goods/Service', 15, txt('item')],
        ['Value', 10, num('value')], ['SD', 7, num('sd')], ['VAT', 8, num('vat')]],
};
const formOf = (n) => (n === 8 ? 'Kha' : [6, 18].includes(n) ? 'Ga' : n === 24 ? 'Gha' : n === 29 ? 'Uma' : n === 30 ? 'Cha' : n >= 58 ? 'Chha' : [26, 31].includes(n) ? 'Statement' : 'Ka');

function SubformTable({ s }) {
    const form = formOf(s.note);
    const cols = FORMS[form];
    const total = (k) => s.rows.reduce((a, r) => a + Number(r[k] || 0), 0);
    return (
        <div className="mt-5">
            <div className="mb-1 text-[12px] font-bold italic" style={{ breakAfter: 'avoid' }}>{form === 'Statement' ? 'Statement' : `Sub-form - ${form}`} (for Note {s.note} - {s.label})</div>
            <table className="grid-tbl" style={{ fontSize: '9.5px' }}>
                <thead><tr className="bg-[#fbd5b5]"><th style={{ width: '5%' }}><b>Serial No</b></th>{cols.map(([h, w]) => <th key={h} style={w ? { width: `${w}%` } : undefined}><b>{h}</b></th>)}</tr></thead>
                <tbody>
                    {s.rows.map((r, i) => <tr key={i} style={{ breakInside: 'avoid' }}><td className={C}>{i + 1}</td>{cols.map(([h, , c]) => <td key={h} className={c.cls}>{c.get(r)}</td>)}</tr>)}
                    <tr className="bg-[#fde9d9] font-bold"><td></td>{cols.map(([h, , c], i) => <td key={h} className={c.sum ? R : C}>{c.sum ? money(total(c.sum)) : i === 0 ? 'Total' : ''}</td>)}</tr>
                </tbody>
            </table>
        </div>
    );
}

/** Print of every sub-form of a Mushak-9.1 that has entries. */
export default function VatSubforms() {
    const { id } = useParams();
    const [d, setD] = useState(null);
    const [err, setErr] = useState('');
    useEffect(() => { api.get(`/vat-returns/${id}/subforms`).then((r) => setD(r.data)).catch((e) => setErr(errorOf(e).message)); }, [id]);
    if (err) return <div className="card p-4 text-rose-600">{err}</div>;
    if (!d) return <Spinner />;
    const off = d.subforms.filter((s) => !s.matches);
    return (
        <>
            <PageHeader title="Mushak-9.1 Sub-forms" subtitle={`${MONTHS[d.period_month - 1]} ${d.period_year}`}>
                <Link className="btn-light" to={`/vat-return/${id}`}>Back</Link>
                <Link className="btn-light" to={`/vat-return/${id}/print`}>Mushak-9.1</Link>
                <ExportBtn name="mushak-9.1-subforms" />
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
            </PageHeader>
            {off.length > 0 && <div className="no-print mb-3 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-800">The vouchers no longer agree with the return for note {off.map((s) => s.note).join(', ')}. Check the vouchers of the month before filing.</div>}
            <div className="overflow-x-auto"><div className="print-sheet portrait nbr">
                {d.status !== 'submitted' && <div className="mb-2 text-center text-xs font-semibold tracking-widest text-rose-600">DRAFT — NOT SUBMITTED</div>}
                <NbrHead form="9.1" boxed={false} small title="Sub-forms of the Value Added Tax Return" sub="[See Rule 47(1)]" />
                <table className="grid-tbl"><tbody>
                    <tr><td className="w-[22%]">Name of Taxpayer</td><td>{d.company.name}</td><td className="w-[12%]">BIN</td><td className="w-[22%]">{d.company.bin}</td></tr>
                    <tr><td>Address</td><td>{d.company.address}</td><td>Tax Period</td><td>{MONTHS[d.period_month - 1]} {d.period_year}</td></tr>
                </tbody></table>
                {d.subforms.length === 0 && <div className="mt-8 text-center">Nil: no entry in this tax period.</div>}
                {d.subforms.map((s) => <SubformTable key={s.note} s={s} />)}
            </div></div>
        </>
    );
}
