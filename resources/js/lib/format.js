// Bangladesh style grouping: 12,34,567.00
const nf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

export const money = (v) => nf.format(Number(v || 0));
export const qty = (v) => qf.format(Number(v || 0));
export const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

export const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD local
export const monthStart = () => today().slice(0, 8) + '01';
export const dmy = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');


/** Same VAT maths as the server: SD on value, VAT on (value + SD). */
export function calcLine(l, purchaseSide) {
    const amount = round2((+l.qty || 0) * (+l.rate || 0));
    const base = round2(amount - (+l.discount_amount || 0));
    const sd = round2((base * (+l.sd_rate || 0)) / 100);
    const vat = round2(((base + sd) * (+l.vat_rate || 0)) / 100);
    const rebate = purchaseSide && l.rebatable !== false ? vat : 0;
    return { amount, base, sd, vat, rebate, cd: 0, rd: 0, at: 0, ait: 0, net: round2(base + sd + vat) };
}

/** Import duties (mirrors VoucherService::calcImportLine): CD, RD on AV; SD on AV+CD+RD; VAT, AT on AV+CD+RD+SD; AIT on AV. */
export function calcImportLine(l) {
    const amount = round2((+l.qty || 0) * (+l.rate || 0));
    const base = round2(amount - (+l.discount_amount || 0));
    const p = (k) => (+l[k] || 0) / 100;
    const cd = round2(base * p('cd_rate'));
    const rd = round2(base * p('rd_rate'));
    const sd = round2((base + cd + rd) * p('sd_rate'));
    const vb = base + cd + rd + sd;
    const vat = round2(vb * p('vat_rate'));
    const at = round2(vb * p('at_rate'));
    const ait = round2(base * p('ait_rate'));
    const rebate = l.rebatable !== false ? vat : 0;
    return { amount, base, cd, rd, sd, vat, at, ait, rebate, net: round2(vb + vat + at + ait) };
}

const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function two(n) { return n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : ''); }
function three(n) { return (n >= 100 ? ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '') : '') + two(n % 100); }

/** 123456.5 -> "One Lakh Twenty Three Thousand Four Hundred Fifty Six Taka and Fifty Paisa Only" */
export function takaInWords(v) {
    let n = Math.floor(Math.abs(Number(v || 0)));
    const paisa = Math.round((Math.abs(Number(v || 0)) - n) * 100);
    if (n === 0 && paisa === 0) return 'Zero Taka Only';
    const parts = [];
    const crore = Math.floor(n / 10000000); n %= 10000000;
    const lakh = Math.floor(n / 100000); n %= 100000;
    const thousand = Math.floor(n / 1000); n %= 1000;
    if (crore) parts.push(three(crore) + ' Crore');
    if (lakh) parts.push(two(lakh) + ' Lakh');
    if (thousand) parts.push(two(thousand) + ' Thousand');
    if (n) parts.push(three(n));
    let s = (parts.join(' ') || 'Zero') + ' Taka';
    if (paisa) s += ' and ' + two(paisa) + ' Paisa';
    return s + ' Only';
}
