import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, takaInWords } from '../lib/format';
import { useToast } from '../lib/toast';
import { PageHeader, Spinner, StatusBadge } from '../components/ui';
import { VTYPES, VTYPE_SLUG } from './voucherTypes';
import QrCode, { verifyUrl } from '../components/QrCode';
import { NbrHead } from '../components/PrintParts';

const pct = (v) => Number(v).toString() + '%';
const time12 = (t) => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}` + (h < 12 ? ' AM' : ' PM');
};

function Signature({ company }) {
    return (
        <div className="mt-10 flex items-end justify-between">
            <div className="text-xs leading-6">
                <div>Name of Organization Officer-in-charge : {company.authorized_person}</div>
                <div>Designation : {company.authorized_designation}</div>
                <div>Signature :</div>
            </div>
            <div className="w-56 border-t border-black pt-1 text-center text-xs">Seal</div>
        </div>
    );
}

/** Mushak-6.3 Tax Invoice, laid out as the NBR form: seal and copy boxes, seller block indented, buyer block, 13 columns. */
function Mushak63({ v }) {
    const c = v.company;
    const row = (k, x, w = 'w-52') => <tr key={k}><td className={`${w} pr-2 align-top`}>{k}</td><td className="pr-2 align-top">:</td><td className="align-top">{x}</td></tr>;
    return (
        <div className="print-sheet portrait nbr">
            <NbrHead form="6.3" title="TAX Invoice" rule="See Clauses (C) and (F) of Sub-Rule (1) of Rule 40" copies />
            <table className="mb-2 ml-10 text-[13px] leading-6"><tbody>
                {row('Name of Registered Person', c.name)}
                {row('BIN of Registered Person', v.branch?.bin || c.bin)}
                {row('Address of Registered Person', c.address)}
                {row('Challan Issuing Place', v.branch?.name || c.name)}
                {row('Challan Issuing Address', v.branch?.address || c.address)}
            </tbody></table>
            <div className="mb-2 grid grid-cols-[1fr_auto] gap-x-8 text-[13px] leading-6">
                <table><tbody>
                    {row('Name of Purchaser', v.party_name, 'w-48')}
                    {row('BIN of Purchaser', v.party_bin || '-', 'w-48')}
                    {row('Address of Purchaser', v.party_address, 'w-48')}
                    {row('Destination of Supply', v.destination, 'w-48')}
                    {row('Vehicle Nature & No.', v.vehicle_no, 'w-48')}
                </tbody></table>
                <div className="text-right">
                    <div>Invoice No: <b>{v.number}</b></div>
                    <div>Date of Issue: <b>{dmy(v.date).replaceAll('/', '-')}</b></div>
                    <div>Time of Issue: <b>{time12(v.issue_time)}</b></div>
                </div>
            </div>
            <table className="grid-tbl inv13">
                <colgroup>{[5, 13, 7, 7, 7, 7, 7, 8, 6, 7, 7, 8, 9].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
                <thead>
                    <tr>
                        <th>Serial No</th><th>Description of Goods/Services (alongwith the brand name if Applicable)</th><th>Unit of Measurement</th><th>Quantity</th>
                        <th>Unit Price (BDT)</th><th>Total Price (BDT)</th><th>Total Discount Amount (BDT)</th><th>Total Base Value after Discount (BDT)</th>
                        <th>Supple. Duty Rate</th><th>Supple. Duty Amount (BDT)</th>
                        <th>VAT / Specific Tax Rate</th><th>VAT/ Specific Tax Amount (BDT)</th>
                        <th>Total Price inclusive of all duties and Tax</th>
                    </tr>
                    <tr>{['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'].map((n) => <th key={n} className="font-normal">{n}</th>)}</tr>
                </thead>
                <tbody>
                    {v.lines.map((l) => (
                        <tr key={l.id}>
                            <td className="text-center">{l.sl}</td>
                            <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.batch ? <div className="text-[9px]">Batch {l.batch.batch_no}{l.batch.expiry_date ? `, exp ${dmy(l.batch.expiry_date)}` : ''}</div> : null}</td>
                            <td className="text-center">{l.item.unit?.name}</td>
                            <td className="text-right">{qty(l.qty)}</td>
                            <td className="text-right">{money(l.rate)}</td>
                            <td className="text-right">{money(Number(l.base_amount) + Number(l.discount_amount || 0))}</td>
                            <td className="text-right">{money(l.discount_amount || 0)}</td>
                            <td className="text-right">{money(l.base_amount)}</td>
                            <td className="text-center">{pct(l.sd_rate)}</td>
                            <td className="text-right">{money(l.sd_amount)}</td>
                            <td className="text-center">{pct(l.vat_rate)}</td>
                            <td className="text-right">{money(l.vat_amount)}</td>
                            <td className="text-right">{money(l.net_amount)}</td>
                        </tr>
                    ))}
                    <tr className="font-bold">
                        <td colSpan="4" className="text-right">Total :</td><td></td>
                        <td className="text-right">{money(v.lines.reduce((a, l) => a + Number(l.base_amount) + Number(l.discount_amount || 0), 0))}</td>
                        <td className="text-right">{money(v.lines.reduce((a, l) => a + Number(l.discount_amount || 0), 0))}</td>
                        <td className="text-right">{money(v.total_value)}</td><td></td>
                        <td className="text-right">{money(v.total_sd)}</td><td></td>
                        <td className="text-right">{money(v.total_vat)}</td>
                        <td className="text-right">{money(v.total_amount)}</td>
                    </tr>
                    <tr className="font-bold"><td colSpan="4" className="text-right">Total Price inclusive of all duties and Tax:</td><td colSpan="9">{takaInWords(v.total_amount)}</td></tr>
                </tbody>
            </table>
            {(Number(v.less_amount) > 0 || Number(v.add_amount) > 0) && (
                <div className="mt-1 text-right text-xs">
                    Less: {money(v.less_amount)} · Add: {money(v.add_amount)} · Net Payable: <b>{money(v.net_amount)}</b>
                </div>
            )}
            <div className="mt-10 grid grid-cols-[1fr_auto] items-end text-[13px] leading-6">
                <div>
                    <div>Name of organization Officer-in-charge : {c.authorized_person}</div>
                    <div>Designation : {c.authorized_designation}</div>
                    <div className="grid grid-cols-2"><span>Signature :</span><span>Seal :</span></div>
                </div>
                {v.verify_code && v.status !== 'draft' ? <QrCode text={verifyUrl(v)} size={110} /> : <div />}
            </div>
            <div className="mt-4 text-[13px]">1 Exclusive of all Taxes</div>
            <div className="mx-12 mt-1 border border-black py-0.5 text-center text-[13px]">Tax payable against the Invoice of this goods is payable from central registration no : {c.central_reg_no || c.bin}</div>
        </div>
    );
}

/** Mushak-6.7 Credit Note / Mushak-6.8 Debit Note */
/** Mushak-6.7 (credit note) / 6.8 (debit note) in the NBR layout: A4 landscape, 11 numbered columns. */
function NoteForm({ v, form }) {
    const c = v.company;
    const credit = form === '6.7';
    const ag = v.against;
    const imp = v.supply_type === 'import' && !credit;   // goods of an import returned to the foreign supplier
    const L = credit
        ? ['Name of the Registered Person', 'BIN of the Registered Person', 'Address of the Registered Person', 'Name of the Purchaser/Recipient', 'BIN of the Purchaser/Recipient', 'Address', 'Types of Vehicle & Number']
        : ['Name of Registered Person', 'BIN of Registered Person', 'Address of Registered Person', 'Name of Purchaser/Seller', 'BIN of Purchaser/Seller', 'Address of Purchaser/Seller', 'Vehicle Nature & No'];
    const vals = [c.name, v.branch?.bin || c.bin, v.branch?.address || c.address, v.party_name, v.party_bin || '-', v.party_address, v.vehicle_no];
    const refNo = imp ? ag?.supplier_challan_no || ag?.number : ag?.number;
    const refDate = dmy(imp ? ag?.supplier_challan_date || ag?.date : ag?.date).replace(/\//g, '-');
    const qr = `Mushak-${form} ${v.number} | ${dmy(v.date)} | BIN ${v.branch?.bin || c.bin} | ${v.party_name}${v.party_bin ? ` (BIN ${v.party_bin})` : ''} | Value ${money(v.total_value)} | VAT ${money(v.total_vat)}`;
    const officer = (
        <table className="text-[12px] leading-6"><tbody>
            <tr><td className="pr-2 text-right">{credit ? 'Name of organization Officer-Incharge:' : <>Name of organization Officer-<br />in-charge:</>}</td><td>{c.authorized_person}</td></tr>
            <tr><td className="pr-2 text-right">Designation:</td><td>{c.authorized_designation}</td></tr>
            <tr><td className="pr-2 text-right">Signature:</td><td></td></tr>
            <tr><td className="pr-2 text-right">Seal:</td><td></td></tr>
        </tbody></table>
    );
    const foot = <div className="text-[12px]"><sup>1</sup>Value Exclusive of all Taxes.</div>;
    return (
        <div className="print-sheet nbr">
            <NbrHead form={form} title={credit ? 'Credit Note' : 'Debit Note'} rule={credit ? 'See Clause (g) of Sub-Rule (1) of Rule 40' : 'See Clauses (h) of Sub-Rule (1) of Rule 40'} />
            <div className="mt-4 mb-2 grid grid-cols-[1fr_auto] gap-x-10 text-[12px] leading-5">
                <table><tbody>{L.map((k, i) => <tr key={k}><td className="w-[190px] py-0.5">{k}</td><td className="w-4 font-bold">:</td><td>{vals[i]}</td></tr>)}</tbody></table>
                <table className="mr-16 self-start"><tbody>
                    <tr><td className="py-0.5 pr-1 text-right">{credit ? 'Credit Note No.' : 'Debit Note No'}</td><td className="font-bold">: {v.number}</td></tr>
                    <tr><td className="py-0.5 pr-1 text-right">Date of Issue</td><td className="font-bold">: {dmy(v.date).replace(/\//g, '-')}</td></tr>
                    <tr><td className="py-0.5 pr-1 text-right">Time of Issue</td><td className="font-bold">: {time12(v.issue_time)}</td></tr>
                </tbody></table>
            </div>
            <table className="grid-tbl text-[12px]">
                <thead>
                    <tr>
                        <th rowSpan="2" className="w-12 align-top">Serial<br />No</th>
                        <th rowSpan="2" className="align-top">VAT Challan<br />Number &amp; Date</th>
                        <th rowSpan="2" className="align-top">Reasons for {credit ? 'Credit Note' : 'Debit Note'}</th>
                        <th colSpan="4">Deliveries mentioned in Challan</th>
                        <th colSpan="4">{credit ? 'Relevant adjustables with decreasing adjustment' : 'Relevant adjustment with increasing adjustment'}</th>
                    </tr>
                    <tr>
                        <th>Value<sup>1</sup></th><th>Quantity</th><th>Value Added Tax Amount</th><th>Supplementary Duty Amount</th>
                        <th>Value<sup>1</sup></th><th>Quantity</th><th>Value Added Tax Amount</th><th>Supplementary Duty Amount</th>
                    </tr>
                    <tr>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => <th key={n}>{n}</th>)}</tr>
                </thead>
                <tbody>
                    {v.lines.map((l) => {
                        const orig = ag?.lines?.find((x) => x.item_id === l.item_id);
                        return (
                            <tr key={l.id}>
                                <td className="text-center">{l.sl}</td>
                                <td>{refNo}<div className="whitespace-nowrap">{refDate}</div><div className="text-[10px]">{l.item.name}{imp && ag?.number ? ` · ${ag.number}` : ''}</div></td>
                                <td>{v.reason}</td>
                                <td className="text-right">{orig ? money(orig.base_amount) : ''}</td>
                                <td className="text-right">{orig ? qty(orig.qty) : ''}</td>
                                <td className="text-right">{orig ? money(orig.vat_amount) : ''}</td>
                                <td className="text-right">{orig ? money(orig.sd_amount) : ''}</td>
                                <td className="text-right">{money(l.base_amount)}</td>
                                <td className="text-right">{qty(l.qty)}</td>
                                <td className="text-right">{money(l.vat_amount)}</td>
                                <td className="text-right">{money(l.sd_amount)}</td>
                            </tr>
                        );
                    })}
                    {v.lines.length > 1 && (
                        <tr>
                            <td colSpan="7" className="text-right font-bold">Total</td>
                            <td className="text-right">{money(v.total_value)}</td><td className="text-right">{qty(v.total_qty)}</td>
                            <td className="text-right">{money(v.total_vat)}</td><td className="text-right">{money(v.total_sd)}</td>
                        </tr>
                    )}
                </tbody>
            </table>
            {imp && (
                <div className="mt-2 text-[11px]">
                    Import duties on the returned goods (assessable value {money(v.total_value)}): CD {money(v.total_cd)}, RD {money(v.total_rd)}, SD {money(v.total_sd)},
                    VAT {money(v.total_vat)} (input credit reversed {money(v.total_rebate)}), AT {money(v.total_at)}, AIT {money(v.total_ait)}.
                    Amount due back from the supplier: {money(Number(v.total_value) + Number(v.add_amount) - Number(v.less_amount))}.
                </div>
            )}
            {credit ? (
                <>
                    <div className="mt-4 flex items-start justify-end gap-4">{officer}<QrCode text={qr} size={88} /></div>
                    <div className="mt-2">{foot}</div>
                </>
            ) : (
                <div className="mt-6 grid grid-cols-3 items-start">
                    <div className="pt-2">{foot}</div>
                    <div className="flex justify-center"><QrCode text={qr} size={92} /></div>
                    <div className="flex justify-center">{officer}</div>
                </div>
            )}
        </div>
    );
}

/** Internal purchase / import voucher (not an NBR form) */
function PurchaseVoucher({ v }) {
    const c = v.company;
    const imp = v.vtype === 'IMPORT';
    const m = v.meta || {};
    const D = imp ? [['cd', 'CD'], ['rd', 'RD'], ['sd', 'SD'], ['vat', 'VAT'], ['at', 'AT'], ['ait', 'AIT']] : [['sd', 'SD'], ['vat', 'VAT']];
    return (
        <div className="print-sheet portrait font-sans">
            <div className="mb-4 text-center">
                <div className="text-lg font-bold">{c.name}</div>
                <div className="text-xs">{c.address} · BIN {c.bin}</div>
                <div className="mt-2 font-semibold underline">{imp ? 'IMPORT PURCHASE VOUCHER' : 'PURCHASE VOUCHER'}</div>
            </div>
            <div className="mb-3 grid grid-cols-2 text-sm">
                <div><div>Supplier: <b>{v.party_name}</b></div><div>BIN: {v.party_bin}</div><div>{v.party_address}</div></div>
                <div className="text-right"><div>No: <b>{v.number}</b></div><div>Date: {dmy(v.date)}</div>
                    <div>{imp ? 'Bill of Entry' : 'Supplier Challan'}: {v.supplier_challan_no} {v.supplier_challan_date && `(${dmy(v.supplier_challan_date)})`}</div></div>
            </div>
            {imp && (
                <div className="mb-3 grid grid-cols-3 gap-x-6 text-xs">
                    <div>LC: {m.lc_no} {m.lc_date && `(${dmy(m.lc_date)})`}</div>
                    <div>Release Order: {m.release_order_no} {m.release_order_date && `(${dmy(m.release_order_date)})`}</div>
                    <div>Imported From: {m.import_from}</div>
                    <div>Custom House: {m.custom_house}</div>
                    <div>CPC: {m.cpc}</div>
                    <div>Duties paid by: {v.duty_ledger?.name || 'Customs Duty Payable'}</div>
                </div>
            )}
            <table className="grid-tbl text-sm">
                <thead><tr><th>SL</th><th>Item</th><th>HS Code</th><th>Qty</th><th>Rate</th><th>{imp ? 'Assessable Value' : 'Value'}</th>
                    {D.map(([k, l]) => <th key={k}>{l}</th>)}<th>Rebate</th><th>Total</th></tr></thead>
                <tbody>
                    {v.lines.map((l) => (
                        <tr key={l.id}><td>{l.sl}</td><td>{l.item.name}{l.batch ? <div className="text-[10px]">Batch {l.batch.batch_no}{l.batch.expiry_date ? `, exp ${dmy(l.batch.expiry_date)}` : ''}</div> : null}</td><td>{l.item.hs_code}</td>
                            <td className="text-right">{qty(l.qty)} {l.item.unit?.name}</td><td className="text-right">{money(l.rate)}</td>
                            <td className="text-right">{money(l.base_amount)}</td>
                            {D.map(([k]) => <td key={k} className="text-right">{money(l[`${k}_amount`])}<div className="text-[10px] text-gray-500">{Number(l[`${k}_rate`])}%</div></td>)}
                            <td className="text-right">{money(l.rebate_amount)}</td>
                            <td className="text-right">{money(l.net_amount)}</td></tr>
                    ))}
                    <tr className="font-semibold"><td colSpan="5" className="text-right">Total</td>
                        <td className="text-right">{money(v.total_value)}</td>
                        {D.map(([k]) => <td key={k} className="text-right">{money(v[`total_${k}`])}</td>)}
                        <td className="text-right">{money(v.total_rebate)}</td>
                        <td className="text-right">{money(v.total_amount)}</td></tr>
                </tbody>
            </table>
            <div className="mt-2 text-right text-sm">Less {money(v.less_amount)} · Add {money(v.add_amount)} · <b>Net {money(v.net_amount)}</b></div>
            <div className="mt-1 text-sm">In words: {takaInWords(v.net_amount)}</div>
            <div className="mt-16 grid grid-cols-3 gap-8 text-center text-xs">
                <div className="border-t border-black pt-1">Prepared by ({v.creator?.name})</div>
                <div className="border-t border-black pt-1">Checked by</div>
                <div className="border-t border-black pt-1">Approved by {v.approver ? `(${v.approver.name})` : ''}</div>
            </div>
        </div>
    );
}

/** Payment / Receipt / Journal / Contra voucher */
function AccountVoucher({ v, title }) {
    const c = v.company;
    const m = v.meta || {};
    const dr = v.account_lines.reduce((a, l) => a + Number(l.debit), 0);
    const cr = v.account_lines.reduce((a, l) => a + Number(l.credit), 0);
    return (
        <div className="print-sheet portrait">
            <div className="mb-4 text-center">
                <div className="text-lg font-bold">{c.name}</div>
                <div className="text-xs">{v.branch?.address || c.address} · BIN {v.branch?.bin || c.bin}</div>
                <div className="mt-2 font-semibold tracking-wide underline">{title.toUpperCase()}</div>
            </div>
            <div className="mb-3 grid grid-cols-2 text-sm">
                <div>
                    {m.cheque_no && <div>Cheque No: {m.cheque_no} {m.cheque_date && `(${dmy(m.cheque_date)})`} {m.drawn_on && `· ${m.drawn_on}`}</div>}
                    {m.vds_certificate_no && <div>VDS Certificate: {m.vds_certificate_no} {m.vds_certificate_date && `(${dmy(m.vds_certificate_date)})`}</div>}
                    {m.tax_deposit_no && <div>Treasury Deposit: {m.tax_deposit_no} {m.tax_deposit_date && `(${dmy(m.tax_deposit_date)})`}</div>}
                    {v.reference && <div>Reference: {v.reference}</div>}
                </div>
                <div className="text-right"><div>No: <b>{v.number}</b></div><div>Date: {dmy(v.date)}</div></div>
            </div>
            <table className="grid-tbl text-sm">
                <thead><tr><th className="w-10">SL</th><th>Particulars</th><th className="w-32">Debit (Tk)</th><th className="w-32">Credit (Tk)</th></tr></thead>
                <tbody>
                    {v.account_lines.map((l) => (
                        <tr key={l.id}>
                            <td className="text-center">{l.sl}</td>
                            <td>
                                <b>{l.ledger?.name}</b>
                                {l.against && <div className="text-xs">Against {l.against.number} dated {dmy(l.against.date)}</div>}
                                {l.note && <div className="text-xs">{l.note}</div>}
                            </td>
                            <td className="text-right">{Number(l.debit) ? money(l.debit) : ''}</td>
                            <td className="text-right">{Number(l.credit) ? money(l.credit) : ''}</td>
                        </tr>
                    ))}
                    <tr className="font-semibold"><td colSpan="2" className="text-right">Total</td><td className="text-right">{money(dr)}</td><td className="text-right">{money(cr)}</td></tr>
                </tbody>
            </table>
            <div className="mt-2 text-sm">In words: {takaInWords(dr)}</div>
            {v.narration && <div className="mt-2 text-sm">Narration: {v.narration}</div>}
            <div className="mt-16 grid grid-cols-4 gap-6 text-center text-xs">
                <div className="border-t border-black pt-1">Prepared by ({v.creator?.name})</div>
                <div className="border-t border-black pt-1">Checked by</div>
                <div className="border-t border-black pt-1">Approved by {v.approver ? `(${v.approver.name})` : ''}</div>
                <div className="border-t border-black pt-1">{v.vtype === 'RECEIPT' ? 'Paid by' : 'Received by'}</div>
            </div>
        </div>
    );
}

/** Delivery challan number: one challan per product line of the tax invoice (Mushak-6.3). */
export const challanNo = (number, sl) => `${number}-DC${sl}`;

/** Delivery challans: one per product of the invoice, quantity only (no prices), signed by the receiver. `line` prints just one. */
function DeliveryChallans({ v, line }) {
    const c = v.company;
    const lines = v.lines.filter((l) => !line || String(l.sl) === String(line));
    return lines.map((l) => (
        <div key={l.id} className="print-sheet portrait">
            <div className="mb-4 text-center">
                <div className="text-lg font-bold">{c.name}</div>
                <div>{v.branch?.address || c.address}</div>
                <div>BIN: {v.branch?.bin || c.bin}</div>
                <div className="mt-2 text-base font-bold underline">DELIVERY CHALLAN</div>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-x-10">
                <div>
                    <div>Customer: <b>{v.party_name}</b></div>
                    <div>Address: {v.party_address}</div>
                    <div>BIN: {v.party_bin}</div>
                    <div>Deliver to: {v.destination}</div>
                </div>
                <div className="text-right">
                    <div>Challan No: <b>{challanNo(v.number, l.sl)}</b></div>
                    <div>Date: {dmy(v.delivery_date || v.date)}</div>
                    <div>Tax Invoice (Mushak-6.3): {v.number}</div>
                    <div>Product {l.sl} of {v.lines.length}</div>
                    {v.sales_order && <div>Sales Order: {v.sales_order.number}</div>}
                    {v.reference && <div>Customer PO: {v.reference}</div>}
                    <div>Vehicle: {v.vehicle_no}</div>
                </div>
            </div>
            <table className="grid-tbl">
                <thead><tr><th className="w-10">SL</th><th>Description of Goods</th><th>Unit</th><th>Quantity</th><th>Remarks</th></tr></thead>
                <tbody>
                    <tr><td className="text-center">1</td><td>{l.item?.code ? `${l.item.code} - ` : ''}{l.item?.name}{l.description ? ` - ${l.description}` : ''}{l.batch ? <div className="text-[10px]">Batch {l.batch.batch_no}{l.batch.expiry_date ? `, exp ${dmy(l.batch.expiry_date)}` : ''}</div> : null}</td><td>{l.item?.unit?.name}</td><td className="text-right">{qty(l.qty)}</td><td></td></tr>
                </tbody>
            </table>
            <div className="mt-2 text-xs">Received the above goods in good condition.</div>
            <div className="mt-12 flex justify-between text-xs">
                <div className="w-48 border-t border-black pt-1 text-center">Received by (name, signature, date)</div>
                <div className="w-48 border-t border-black pt-1 text-center">Delivered by</div>
                <div className="w-48 border-t border-black pt-1 text-center">Authorized Signature</div>
            </div>
        </div>
    ));
}

/** Goods received note: what came into the store against the purchase, quantities only, signed by the storekeeper. */
function GoodsReceivedNote({ v }) {
    const c = v.company;
    const imp = v.vtype === 'IMPORT';
    return (
        <div className="print-sheet portrait">
            <div className="mb-4 text-center">
                <div className="text-lg font-bold">{c.name}</div>
                <div>{v.branch?.address || c.address}</div>
                <div>BIN: {v.branch?.bin || c.bin}</div>
                <div className="mt-2 text-base font-bold underline">GOODS RECEIVED NOTE</div>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-x-10">
                <div>
                    <div>Supplier: <b>{v.party_name}</b></div>
                    <div>Address: {v.party_address}</div>
                    <div>BIN: {v.party_bin}</div>
                    <div>Received at: {v.location?.name}</div>
                </div>
                <div className="text-right">
                    <div>GRN No: <b>{v.number}</b></div>
                    <div>Date: {dmy(v.date)}</div>
                    <div>{imp ? 'Bill of Entry' : 'Supplier Challan'}: {v.supplier_challan_no}{v.supplier_challan_date ? ` (${dmy(v.supplier_challan_date)})` : ''}</div>
                    {v.reference && <div>Reference: {v.reference}</div>}
                    {v.vehicle_no && <div>Vehicle: {v.vehicle_no}</div>}
                </div>
            </div>
            <table className="grid-tbl">
                <thead><tr><th className="w-10">SL</th><th>Description of Goods</th><th>Unit</th><th>Quantity Received</th><th>Remarks</th></tr></thead>
                <tbody>
                    {v.lines.map((l, i) => (
                        <tr key={l.id}><td className="text-center">{i + 1}</td><td>{l.item?.code ? `${l.item.code} - ` : ''}{l.item?.name}{l.description ? ` - ${l.description}` : ''}{l.batch ? <div className="text-[10px]">Batch {l.batch.batch_no}{l.batch.expiry_date ? `, exp ${dmy(l.batch.expiry_date)}` : ''}</div> : null}</td><td>{l.item?.unit?.name}</td><td className="text-right">{qty(l.qty)}</td><td></td></tr>
                    ))}
                    <tr className="font-semibold"><td colSpan="3" className="text-right">Total</td><td className="text-right">{qty(v.lines.reduce((a, l) => a + Number(l.qty), 0))}</td><td></td></tr>
                </tbody>
            </table>
            <div className="mt-2 text-xs">Received the above goods in good condition and in the quantities shown.</div>
            <div className="mt-12 flex justify-between text-xs">
                <div className="w-48 border-t border-black pt-1 text-center">Received by (Store)</div>
                <div className="w-48 border-t border-black pt-1 text-center">Checked by (Quality)</div>
                <div className="w-48 border-t border-black pt-1 text-center">Authorized Signature</div>
            </div>
        </div>
    );
}

export default function VoucherView() {
    const { slug, id } = useParams();
    const [params] = useSearchParams();
    const t = VTYPES[slug];
    const { can } = useAuth();
    const toast = useToast();
    const [v, setV] = useState(null);
    // sales: 'invoice' (Mushak-6.3) or 'challan' (delivery challan); purchase / import: 'invoice' or 'grn' (goods received note)
    const [doc, setDoc] = useState(params.get('doc') || 'invoice');
    const purchaseSide = slug === 'purchase' || slug === 'import';

    const load = async () => {
        const { data } = await api.get(`/vouchers/${slug}/${id}`);
        if (data.against_id && t.against) {
            data.against = (await api.get(`/vouchers/${VTYPE_SLUG[data.against?.vtype] || t.against}/${data.against_id}`)).data;
        }
        setV(data);
    };
    useEffect(() => { load(); }, [slug, id]);

    const act = async (what) => {
        if (what === 'cancel' && !confirm('Cancel this voucher? Its stock and accounts effect will be removed.')) return;
        try { await api.post(`/vouchers/${slug}/${id}/${what}`); toast(what === 'approve' ? 'Approved' : 'Cancelled'); load(); }
        catch (x) { toast(errorOf(x).message, 'error'); }
    };

    if (!v) return <Spinner />;

    return (
        <>
            <PageHeader title={`${t.title} ${v.number}`} subtitle={<StatusBadge status={v.status} />}>
                <Link to={`/vouchers/${slug}`} className="btn-light">List</Link>
                {v.status === 'draft' && can('operator') && <Link to={`/vouchers/${slug}/${id}/edit`} className="btn-light">Edit</Link>}
                {v.status === 'draft' && can('manager') && <button className="btn-success" onClick={() => act('approve')}>Approve</button>}
                {v.status !== 'cancelled' && can('manager') && <button className="btn-danger" onClick={() => act('cancel')}>Cancel</button>}
                {slug === 'sales' && (
                    <select className="input w-auto" value={doc} onChange={(e) => setDoc(e.target.value)} title="Document to show and print">
                        <option value="invoice">Tax Invoice (6.3)</option><option value="challan">Delivery Challans (one per product)</option>
                    </select>
                )}
                {purchaseSide && (
                    <select className="input w-auto" value={doc} onChange={(e) => setDoc(e.target.value)} title="Document to show and print">
                        <option value="invoice">Purchase Voucher</option><option value="grn">Goods Received Note</option>
                    </select>
                )}
                <button className="btn-primary" onClick={() => window.print()}>Print</button>
                {can('operator') && <Link to={`/vouchers/${slug}/new`} className="btn-light">+ New</Link>}
            </PageHeader>
            {v.status === 'cancelled' && <div className="no-print mb-3 rounded-md bg-rose-50 px-4 py-2 text-sm text-rose-700">This voucher is cancelled and has no effect on stock, VAT or accounts.</div>}
            <div className="overflow-x-auto rounded-lg shadow-sm">
                {slug === 'sales' && (doc === 'challan' ? <div><DeliveryChallans v={v} line={params.get('line')} /></div> : <Mushak63 v={v} />)}
                {slug === 'credit-note' && <NoteForm v={v} form="6.7" />}
                {slug === 'debit-note' && <NoteForm v={v} form="6.8" />}
                {purchaseSide && (doc === 'grn' ? <GoodsReceivedNote v={v} /> : <PurchaseVoucher v={v} />)}
                {t.accounts && <AccountVoucher v={v} title={t.title} />}
            </div>
        </>
    );
}
