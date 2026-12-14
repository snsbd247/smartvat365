import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import api, { errorOf } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dmy, money, qty, takaInWords } from '../lib/format';
import { useToast } from '../lib/toast';
import { PageHeader, Spinner, StatusBadge } from '../components/ui';
import { VTYPES, VTYPE_SLUG } from './voucherTypes';
import QrCode, { verifyUrl } from '../components/QrCode';

const pct = (v) => Number(v).toString() + '%';
const time12 = (t) => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}` + (h < 12 ? ' AM' : ' PM');
};

function GovHeader({ form, title, rule }) {
    return (
        <div className="relative mb-3 text-center">
            <div className="absolute top-0 right-0 border-2 border-black px-2 py-0.5 font-bold">MUSHAK-{form}</div>
            <div>Government of the People's Republic of Bangladesh</div>
            <div>National Board of Revenue</div>
            <div className="mt-1 text-lg font-bold">{title}</div>
            <div className="text-xs">[{rule}]</div>
        </div>
    );
}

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

/** Mushak-6.3 Tax Invoice */
function Mushak63({ v }) {
    const c = v.company;
    return (
        <div className="print-sheet portrait">
            <GovHeader form="6.3" title="TAX INVOICE" rule="See clauses (c) and (f) of sub-rule (1) of rule 40" />
            <table className="mb-2 text-[12px]"><tbody>
                {[['Name of Registered Person', <b key="n">{c.name}</b>], ['BIN of Registered Person', v.branch?.bin || c.bin],
                    ['Address of Registered Person', c.address], ['Challan Issuing Place', v.branch?.name || c.name],
                    ['Challan Issuing Address', v.branch?.address || c.address]].map(([k, x]) => (
                    <tr key={k}><td className="w-52 pr-2 align-top">{k}</td><td className="pr-2 align-top">:</td><td>{x}</td></tr>
                ))}
            </tbody></table>
            <div className="mb-3 grid grid-cols-[1fr_auto] gap-x-8 text-[12px]">
                <table><tbody>
                    {[['Name of Purchaser', <b key="p">{v.party_name}</b>], ['BIN of Purchaser', v.party_bin], ['Address of Purchaser', v.party_address],
                        ['Destination of Supply', v.destination], ['Vehicle Nature & No.', v.vehicle_no]].map(([k, x]) => (
                        <tr key={k}><td className="w-52 pr-2 align-top">{k}</td><td className="pr-2 align-top">:</td><td>{x}</td></tr>
                    ))}
                </tbody></table>
                <div className="flex items-start gap-3 text-right">
                    <div>
                        <div>Invoice No: <b>{v.number}</b></div>
                        <div>Date of Issue: <b>{dmy(v.date)}</b></div>
                        <div>Time of Issue: <b>{time12(v.issue_time)}</b></div>
                    </div>
                    {v.verify_code && v.status !== 'draft' && (
                        <div className="text-center text-[9px] leading-tight"><QrCode text={verifyUrl(v)} size={76} /><div className="mt-0.5">Scan to verify</div></div>
                    )}
                </div>
            </div>
            <table className="grid-tbl inv13">
                <colgroup>{[4, 17, 7, 6, 7, 8, 7, 8, 6, 7, 6, 8, 9].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
                <thead>
                    <tr>
                        <th>SL No</th><th>Description of Goods / Services (along with the brand name, if applicable)</th><th>Unit of Measurement</th><th>Quantity</th>
                        <th>Unit Price¹ (BDT)</th><th>Total Price¹ (BDT)</th><th>Total Discount Amount (BDT)</th><th>Total Base Value after Discount (BDT)</th>
                        <th>Supplementary Duty Rate</th><th>Supplementary Duty Amount (BDT)</th>
                        <th>VAT / Specific Tax Rate</th><th>VAT / Specific Tax Amount (BDT)</th>
                        <th>Total Price inclusive of all Duties and Tax</th>
                    </tr>
                    <tr className="text-xs">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'].map((n) => <th key={n}>{n}</th>)}</tr>
                </thead>
                <tbody>
                    {v.lines.map((l) => (
                        <tr key={l.id}>
                            <td className="text-center">{l.sl}</td>
                            <td>{l.item.name}{l.description ? ` - ${l.description}` : ''}{l.batch ? <div className="text-[10px]">Batch {l.batch.batch_no}{l.batch.expiry_date ? `, exp ${dmy(l.batch.expiry_date)}` : ''}</div> : null}</td>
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
                    <tr className="font-semibold">
                        <td colSpan="3" className="text-right">Total :</td>
                        <td className="text-right">{qty(v.total_qty)}</td><td></td>
                        <td className="text-right">{money(v.lines.reduce((a, l) => a + Number(l.base_amount) + Number(l.discount_amount || 0), 0))}</td>
                        <td className="text-right">{money(v.lines.reduce((a, l) => a + Number(l.discount_amount || 0), 0))}</td>
                        <td className="text-right">{money(v.total_value)}</td><td></td>
                        <td className="text-right">{money(v.total_sd)}</td><td></td>
                        <td className="text-right">{money(v.total_vat)}</td>
                        <td className="text-right">{money(v.total_amount)}</td>
                    </tr>
                    <tr className="font-semibold"><td colSpan="5" className="text-right">Total Price inclusive of all duties and Tax :</td><td colSpan="8">{takaInWords(v.total_amount)}</td></tr>
                </tbody>
            </table>
            {(Number(v.less_amount) > 0 || Number(v.add_amount) > 0) && (
                <div className="mt-1 text-right text-xs">
                    Less: {money(v.less_amount)} · Add: {money(v.add_amount)} · Net Payable: <b>{money(v.net_amount)}</b>
                </div>
            )}
            <Signature company={c} />
            <div className="mt-4 text-[11px]">
                <div>¹ Price excluding all types of taxes.</div>
                <div>* For supplies subject to VAT deduction at source, this form will be treated as an integrated tax invoice and VDS certificate.</div>
            </div>
        </div>
    );
}

/** Mushak-6.7 Credit Note / Mushak-6.8 Debit Note */
function NoteForm({ v, form }) {
    const c = v.company;
    const credit = form === '6.7';
    const ag = v.against;
    const imp = v.supply_type === 'import' && !credit;   // goods of an import returned to the foreign supplier
    return (
        <div className="print-sheet portrait">
            <GovHeader form={form} title={credit ? 'CREDIT NOTE' : 'DEBIT NOTE'} rule={`See clause (${credit ? 'g' : 'h'}) of sub-rule (1) of rule 40`} />
            <div className="mb-3 grid grid-cols-2 gap-x-10">
                <div>
                    <div>Name of Registered Person: <b>{c.name}</b></div>
                    <div>BIN of Registered Person: {v.branch?.bin || c.bin}</div>
                    <div>{credit ? 'Buyer' : 'Seller'} Name: <b>{v.party_name}</b></div>
                    <div>{credit ? 'Buyer' : 'Seller'} BIN: {v.party_bin}</div>
                    <div>Type and No. of Vehicle: {v.vehicle_no}</div>
                </div>
                <div className="text-right">
                    <div>{credit ? 'Credit' : 'Debit'} Note No: <b>{v.number}</b></div>
                    <div>Date of Issue: {dmy(v.date)}</div>
                    <div>Time of Issue: {time12(v.issue_time)}</div>
                </div>
            </div>
            <table className="grid-tbl">
                <thead>
                    <tr>
                        <th rowSpan="2">SL No</th>
                        <th colSpan="2">{credit ? 'Tax Invoice' : imp ? 'Bill of Entry' : 'Purchase Invoice'}</th>
                        <th rowSpan="2">Reason for Return</th>
                        <th rowSpan="2">Description of Goods</th>
                        <th colSpan="4">Supply as Stated in the Invoice</th>
                        <th colSpan="4">Related to {credit ? 'Decreasing' : 'Increasing'} Adjustment</th>
                    </tr>
                    <tr>
                        <th>No</th><th>Date</th>
                        <th>Value</th><th>Quantity</th><th>VAT</th><th>SD</th>
                        <th>Value</th><th>Quantity</th><th>VAT</th><th>SD</th>
                    </tr>
                </thead>
                <tbody>
                    {v.lines.map((l) => {
                        const orig = ag?.lines?.find((x) => x.item_id === l.item_id);
                        return (
                            <tr key={l.id}>
                                <td className="text-center">{l.sl}</td>
                                <td>{imp ? <>{ag?.supplier_challan_no}<div className="text-[10px]">{ag?.number}</div></> : ag?.number}</td><td>{dmy(imp ? ag?.supplier_challan_date || ag?.date : ag?.date)}</td><td>{v.reason}</td><td>{l.item.name}</td>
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
                    <tr className="font-semibold">
                        <td colSpan="9" className="text-right">Total</td>
                        <td className="text-right">{money(v.total_value)}</td><td className="text-right">{qty(v.total_qty)}</td>
                        <td className="text-right">{money(v.total_vat)}</td><td className="text-right">{money(v.total_sd)}</td>
                    </tr>
                </tbody>
            </table>
            {imp && (
                <div className="mt-2 text-xs">
                    Import duties on the returned goods (assessable value {money(v.total_value)}): CD {money(v.total_cd)}, RD {money(v.total_rd)}, SD {money(v.total_sd)},
                    VAT {money(v.total_vat)} (input credit reversed {money(v.total_rebate)}), AT {money(v.total_at)}, AIT {money(v.total_ait)}.
                    Amount due back from the supplier: {money(Number(v.total_value) + Number(v.add_amount) - Number(v.less_amount))}.
                </div>
            )}
            <Signature company={c} />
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
