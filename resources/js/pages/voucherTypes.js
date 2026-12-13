export const VTYPES = {
    sales: { title: 'Sales Invoice', form: 'Mushak-6.3', party: 'customers', partyLabel: 'Customer', account: 'sales_ledgers', accountLabel: 'Sales Ledger', priceKey: 'sale_price', outgoing: true },
    purchase: { title: 'Local Purchase', form: '', party: 'suppliers', partyLabel: 'Supplier', account: 'purchase_ledgers', accountLabel: 'Purchase Ledger', priceKey: 'purchase_price', purchaseSide: true },
    'credit-note': { title: 'Credit Note', form: 'Mushak-6.7', party: 'customers', partyLabel: 'Customer', account: 'sales_ledgers', accountLabel: 'Sales Ledger', priceKey: 'sale_price', against: 'sales', note: true },
    import: { title: 'Import Purchase', form: '', party: 'suppliers', partyLabel: 'Foreign Supplier', account: 'purchase_ledgers', accountLabel: 'Purchase Ledger', priceKey: 'purchase_price', purchaseSide: true, imp: true },
    payment: { title: 'Payment Voucher', form: '', accounts: true },
    receipt: { title: 'Receipt Voucher', form: '', accounts: true },
    journal: { title: 'Journal Voucher', form: '', accounts: true },
    contra: { title: 'Contra Voucher', form: '', accounts: true },
    'debit-note': { title: 'Debit Note', form: 'Mushak-6.8', party: 'suppliers', partyLabel: 'Supplier', account: 'purchase_ledgers', accountLabel: 'Purchase Ledger', priceKey: 'purchase_price', against: 'purchase', purchaseSide: true, outgoing: true, note: true },
};

/** Voucher type (from the API) -> URL slug */
export const VTYPE_SLUG = {
    SALES: 'sales', PURCHASE: 'purchase', CREDIT_NOTE: 'credit-note', DEBIT_NOTE: 'debit-note', IMPORT: 'import',
    PAYMENT: 'payment', RECEIPT: 'receipt', JOURNAL: 'journal', CONTRA: 'contra',
};
