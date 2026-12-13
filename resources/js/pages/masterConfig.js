// Field types: text | number | select | check | textarea.  opts: static [[value,label]] or lookups key.
const PARTY_TYPES = [['registered', 'VAT Registered'], ['enlisted', 'Turnover Enlisted'], ['unregistered', 'Unregistered'], ['export', 'Foreign / Export']];
const partyFields = (groupDefault) => [
    { name: 'name', label: 'Name', required: true, span: 2 },
    { name: 'account_group_id', label: 'Under Group', type: 'select', opts: 'account_groups', required: true, default: groupDefault },
    { name: 'party_type', label: 'Type', type: 'select', opts: PARTY_TYPES, default: 'registered' },
    { name: 'bin', label: 'BIN' }, { name: 'tin', label: 'TIN' }, { name: 'nid', label: 'NID' },
    { name: 'phone', label: 'Phone' }, { name: 'email', label: 'Email' }, { name: 'contact_person', label: 'Contact Person' },
    { name: 'address', label: 'Address', span: 2 }, { name: 'city', label: 'City' },
    { name: 'credit_limit', label: 'Credit Limit', type: 'number' },
    { name: 'opening_balance', label: 'Opening Balance', type: 'number' },
    { name: 'opening_is_debit', label: 'Opening is Debit (receivable)', type: 'check', default: true },
    { name: 'is_active', label: 'Active', type: 'check', default: true },
];
const partyCols = [['name', 'Name'], ['bin', 'BIN'], ['party_type', 'Type'], ['phone', 'Phone'], ['address', 'Address']];

export const MASTERS = {
    customers: { title: 'Customers', cols: partyCols, fields: [...partyFields('customer_group_id').slice(0, 3), { name: 'price_level_id', label: 'Price Level', type: 'select', opts: 'price_levels' }, ...partyFields('customer_group_id').slice(3)] },
    suppliers: {
        title: 'Suppliers', cols: partyCols,
        fields: partyFields('supplier_group_id').map((f) => f.name === 'opening_is_debit' ? { ...f, label: 'Opening is Debit (advance paid)', default: false } : f),
    },
    ledgers: {
        title: 'Ledgers', cols: [['name', 'Name'], ['group.name', 'Group'], ['kind', 'Kind'], ['opening_balance', 'Opening', 'num']],
        fields: [
            { name: 'name', label: 'Name', required: true, span: 2 },
            { name: 'account_group_id', label: 'Under Group', type: 'select', opts: 'account_groups', required: true },
            { name: 'kind', label: 'Kind', type: 'select', required: true, default: 'general', opts: [['general', 'General'], ['cash', 'Cash'], ['bank', 'Bank'], ['sales', 'Sales'], ['purchase', 'Purchase'], ['customer', 'Customer'], ['supplier', 'Supplier'], ['vat', 'VAT / Tax']] },
            { name: 'opening_balance', label: 'Opening Balance', type: 'number' },
            { name: 'opening_is_debit', label: 'Opening is Debit', type: 'check', default: true },
            { name: 'is_active', label: 'Active', type: 'check', default: true },
        ],
    },
    'account-groups': {
        title: 'Account Groups', cols: [['name', 'Name'], ['parent.name', 'Under'], ['nature', 'Nature'], ['is_default', 'Default']],
        fields: [
            { name: 'name', label: 'Name', required: true, span: 2 },
            { name: 'parent_id', label: 'Under Group', type: 'select', opts: 'account_groups' },
            { name: 'nature', label: 'Nature', type: 'select', required: true, opts: [['asset', 'Asset'], ['liability', 'Liability'], ['income', 'Income'], ['expense', 'Expense']] },
        ],
    },
    items: {
        title: 'Stock Items',
        cols: [['code', 'Code'], ['name', 'Name'], ['hs_code', 'HS Code'], ['unit.name', 'Unit'], ['sale_price', 'Sale Price', 'num'], ['sd_rate', 'SD %', 'num'], ['vat_rate', 'VAT %', 'num']],
        fields: [
            { name: 'code', label: 'Code', required: true }, { name: 'name', label: 'Name', required: true, span: 2 },
            { name: 'description', label: 'Description', span: 3 },
            { name: 'item_type', label: 'Type', type: 'select', required: true, default: 'finished', opts: [['finished', 'Finished Goods'], ['trading', 'Trading Goods'], ['raw', 'Raw Material'], ['service', 'Service']] },
            { name: 'item_group_id', label: 'Group', type: 'select', opts: 'item_groups' },
            { name: 'unit_id', label: 'Unit', type: 'select', opts: 'units', required: true },
            { name: 'hs_code', label: 'HS / Service Code' },
            { name: 'maintain_batch', label: 'Maintain batch / expiry', type: 'check', default: false },
            { name: 'sale_price', label: 'Sale Price', type: 'number' }, { name: 'purchase_price', label: 'Purchase Price', type: 'number' },
            { name: 'sd_rate', label: 'SD %', type: 'number', default: 0 }, { name: 'vat_rate', label: 'VAT %', type: 'number', default: 15 },
            { name: 'cd_rate', label: 'Import CD %', type: 'number', default: 0 }, { name: 'rd_rate', label: 'Import RD %', type: 'number', default: 0 },
            { name: 'at_rate', label: 'Import AT %', type: 'number', default: 0 }, { name: 'ait_rate', label: 'Import AIT %', type: 'number', default: 0 },
            { name: 'vat_type', label: 'VAT Treatment (Mushak-9.1)', type: 'select', required: true, default: 'standard', opts: [['standard', 'Standard / reduced rate (by VAT %)'], ['exempt', 'Exempted'], ['zero', 'Zero rated'], ['mrp', 'MRP based'], ['specific', 'Specific VAT'], ['trade', 'Trade VAT (retail/wholesale)']] },
            { name: 'reorder_level', label: 'Reorder Level', type: 'number' },
            { name: 'opening_qty', label: 'Opening Qty', type: 'number' }, { name: 'opening_rate', label: 'Opening Rate', type: 'number' },
            { name: 'is_active', label: 'Active', type: 'check', default: true },
        ],
    },
    'item-groups': {
        title: 'Stock Groups', cols: [['name', 'Name'], ['parent.name', 'Under']],
        fields: [{ name: 'name', label: 'Name', required: true, span: 2 }, { name: 'parent_id', label: 'Under', type: 'select', opts: 'item_groups' }],
    },
    units: {
        title: 'Units', cols: [['name', 'Name']],
        fields: [{ name: 'name', label: 'Name', required: true }],
    },
    branches: {
        title: 'Branches', cols: [['name', 'Name'], ['bin', 'BIN'], ['address', 'Address']],
        fields: [{ name: 'name', label: 'Name', required: true }, { name: 'bin', label: 'Branch BIN' }, { name: 'address', label: 'Address', span: 3 }, { name: 'is_head_office', label: 'Head Office', type: 'check' }],
    },
    batches: {
        title: 'Batches', cols: [['item.name', 'Item'], ['batch_no', 'Batch No'], ['mfg_date', 'Mfg Date'], ['expiry_date', 'Expiry Date'], ['status', 'Status']],
        fields: [
            { name: 'item_id', label: 'Item', type: 'select', opts: 'items', required: true, span: 2 },
            { name: 'batch_no', label: 'Batch No', required: true },
            { name: 'mfg_date', label: 'Manufacture Date', type: 'date' }, { name: 'expiry_date', label: 'Expiry Date', type: 'date' },
            { name: 'status', label: 'Status', type: 'select', required: true, default: 'active', opts: [['active', 'Active'], ['suspended', 'Suspended'], ['complete', 'Complete']] },
            { name: 'remarks', label: 'Remarks', span: 3 },
        ],
    },
    'cost-centres': {
        title: 'Cost Centres', cols: [['name', 'Name'], ['category', 'Category'], ['is_active', 'Active']],
        fields: [{ name: 'name', label: 'Name', required: true }, { name: 'category', label: 'Category (e.g. Department, Project)' }, { name: 'is_active', label: 'Active', type: 'check', default: true }],
    },
    'price-levels': {
        title: 'Price Levels', cols: [['name', 'Name'], ['description', 'Description']],
        fields: [{ name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description', span: 2 }, { name: 'is_active', label: 'Active', type: 'check', default: true }],
    },
    'custom-houses': {
        title: 'Custom Houses', cols: [['name', 'Name'], ['code', 'Code'], ['address', 'Address']],
        fields: [{ name: 'name', label: 'Name', required: true, span: 2 }, { name: 'code', label: 'Code' }, { name: 'address', label: 'Address', span: 3 },
            { name: 'is_active', label: 'Active', type: 'check', default: true }],
    },
    locations: {
        title: 'Locations / Stores', cols: [['name', 'Name'], ['branch.name', 'Branch']],
        fields: [{ name: 'name', label: 'Name', required: true }, { name: 'branch_id', label: 'Branch', type: 'select', opts: 'branches', required: true }],
    },
};
