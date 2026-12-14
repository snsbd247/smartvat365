import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';

/** Modules, each split into Master / Transaction / Report / Mushak like a VAT office's own registers. */
export const MENU = [
    { title: 'Dashboard', to: '/' },
    { title: 'Sales', sections: [
        ['Master', [['Customers', '/masters/customers'], ['Price Level', '/masters/price-levels'], ['Sales Price', '/sales-prices']]],
        ['Transaction', [['Sales Order', '/sales-orders'], ['Sales Invoice (6.3)', '/vouchers/sales'], ['Sales Invoice POS', '/pos'],
            ['Credit Note (6.7)', '/vouchers/credit-note']]],
        ['Report', [['Sales Register', '/reports/register/sales'], ['Receivables', '/reports/outstanding/customer'], ['POS Sales', '/pos/sales'], ['Sales Price List', '/sales-prices']]],
        ['Mushak', [['Mushak-6.2', '/reports/mushak/6.2'], ['Mushak-6.2.1', '/reports/mushak/6.2.1'], ['Mushak-6.3', '/vouchers/sales'],
            ['Mushak-6.7', '/vouchers/credit-note'], ['Mushak-6.10', '/reports/mushak-6.10']]],
        ['MIS', [['Statement of Local Sales', '/mis/local-sales'], ['Statement of Direct Export', '/mis/direct-export'], ['Statement of Deemed Export', '/mis/deemed-export'], ['Statement of Sales Payable', '/mis/sales-payable'], ['Comparative Sales Statement', '/mis/comparative-sales']]],
    ] },
    { title: 'Purchase', sections: [
        ['Master', [['Suppliers', '/masters/suppliers'], ['Customs House', '/masters/custom-houses']]],
        ['Transaction', [['Local Purchase', '/vouchers/purchase'], ['Import Purchase', '/vouchers/import'], ['Debit Note (6.8)', '/vouchers/debit-note']]],
        ['Report', [['Purchase Register', '/reports/register/purchase'], ['Payables', '/reports/outstanding/supplier']]],
        ['Mushak', [['Mushak-6.1', '/reports/mushak/6.1'], ['Mushak-6.2.1', '/reports/mushak/6.2.1'], ['Mushak-6.8', '/vouchers/debit-note'],
            ['Mushak-6.10', '/reports/mushak-6.10']]],
        ['MIS', [['Statement of Local Purchase', '/mis/local-purchase'], ['Statement of Import Purchase', '/mis/import-purchase'], ['Statement of L/C Wise Purchase', '/mis/lc-purchase'], ['Statement of Rebate Adjustment', '/mis/rebate-adjustment'], ['Comparative Purchase Statement', '/mis/comparative-purchase']]],
    ] },
    { title: 'Stock', sections: [
        ['Master', [['Stock Groups', '/masters/item-groups'], ['Stock Items', '/masters/items'], ['Locations', '/masters/locations'],
            ['Measurement Unit', '/masters/units'], ['Input Output Co-efficient', '/io-declarations'], ['Batch', '/masters/batches']]],
        ['Transaction', [['MFG. Voucher', '/productions'], ['Unused Raw Materials (4.4)', '/disposals'], ['Finished Goods Damage (4.5)', '/fg-damages'],
            ['Wastage Settlement (4.6)', '/wastage-settlements'], ['Issue Subcontract (6.4)', '/contract-challans'], ['Stock Transfer (6.5)', '/stock-transfers']]],
        ['Report', [['Stock Summary', '/reports/stock-summary'], ['Stock Movement', '/reports/stock-movement'], ['Batch Stock & Expiry', '/reports/batches']]],
        ['Mushak', [['Mushak-4.3', '/io-declarations'], ['Mushak-4.4', '/disposals'], ['Mushak-4.5', '/fg-damages'], ['Mushak-4.6', '/wastage-settlements'],
            ['Mushak-6.4', '/contract-challans'], ['Mushak-6.5', '/stock-transfers']]],
        ['MIS', [['Item wise Reconciliation', '/mis/reconciliation'], ['Group Wise Reconciliation', '/mis/group-reconciliation'], ['Item Wise Deviation', '/mis/deviation'], ['Location wise Stock Transfer', '/mis/stock-transfer'], ['Location wise Stock Summary', '/mis/location-stock'], ['Negative Stock', '/mis/negative-stock'], ['Comparative Production Report', '/mis/comparative-production'], ['Co-efficient History Report', '/mis/coefficient-history'], ['Item Wise Consumption History', '/mis/consumption-history']]],
    ] },
    { title: 'Accounts', sections: [
        ['Master', [['Branch', '/masters/branches'], ['Groups', '/masters/account-groups'], ['Ledgers', '/masters/ledgers'], ['Customers', '/masters/customers'],
            ['Suppliers', '/masters/suppliers'], ['VDS Certificate (6.6)', '/vds/certificates'], ['Cost Centers', '/masters/cost-centres'], ['Fixed Assets', '/fixed-assets']]],
        ['Transaction', [['Payment', '/vouchers/payment'], ['Receipt', '/vouchers/receipt'], ['Journal', '/vouchers/journal'], ['Contra', '/vouchers/contra'],
            ['Treasury Challan (T.R-6)', '/treasury-challans'], ['Late Submission (9.3)', '/late-submissions'], ['Return Correction (9.4)', '/return-corrections'],
            ['VDS Refund', '/vds/refunds'], ['Depreciation', '/depreciation']]],
        ['Report', [['Trial Balance', '/reports/trial-balance'], ['Receipt & Payment', '/reports/receipt-payment'], ['Ledger', '/reports/ledger'],
            ['Day Book', '/reports/day-book'], ['Cash Book', '/reports/books/cash'], ['Bank Book', '/reports/books/bank'], ['Group Summary', '/reports/group-summary'],
            ['Cash Flow', '/reports/cash-flow'], ['Profit And Loss', '/reports/profit-loss'], ['Balance Sheet', '/reports/balance-sheet'], ['Fixed Asset Reports', '/fixed-assets'], ['Cost Centers Wise', '/reports/cost-centres'],
            ['Statement of VDS Payable', '/vds/register'], ['VAT Summary Statement', '/reports/vat-summary']]],
        ['Mushak', [['Mushak-6.6', '/vds/certificates'], ['Mushak-9.1', '/vat-return'], ['Mushak-9.3', '/late-submissions'], ['Mushak-9.4', '/return-corrections'],
            ['T.R Form (6)', '/treasury-challans']]],
        ['MIS', [['Statement of Local Service', '/mis/local-service'], ['Statement of Import Service', '/mis/import-service'], ['Comparative Service Statement', '/mis/comparative-service'], ['Revenue Statement', '/mis/revenue'], ['Statement of VDS Payable', '/vds/register']]],
    ] },
    { title: 'Mushak', sections: [
        ['Mushak', [['Mushak-4.3', '/io-declarations'], ['Mushak-4.4', '/disposals'], ['Mushak-4.5', '/fg-damages'], ['Mushak-4.6', '/wastage-settlements'],
            ['Mushak-6.1', '/reports/mushak/6.1'], ['Mushak-6.2', '/reports/mushak/6.2'], ['Mushak-6.2.1', '/reports/mushak/6.2.1'], ['Mushak-6.3', '/vouchers/sales'],
            ['Mushak-6.4', '/contract-challans'], ['Mushak-6.5', '/stock-transfers'], ['Mushak-6.6', '/vds/certificates'], ['Mushak-6.7', '/vouchers/credit-note'],
            ['Mushak-6.8', '/vouchers/debit-note'], ['Mushak-6.10', '/reports/mushak-6.10'], ['Mushak-7.1', '/mushak-7.1']]],
        ['Return', [['Mushak-9.1', '/vat-return'], ['Mushak-9.3', '/late-submissions'], ['Mushak-9.4', '/return-corrections'], ['Mushak-10.1', '/mushak-10.1'],
            ['T.R Form (6)', '/treasury-challans'], ['Chak-KA', '/reports/chak/ka'], ['Chak-KHA', '/reports/chak/kha'], ['Chak-1', '/reports/chak/1'], ['Chak-2', '/reports/chak/2']]],
    ] },
    { title: 'MIS Report', sections: [
        ['Sales', [['Statement of Local Sales', '/mis/local-sales'], ['Statement of Direct Export', '/mis/direct-export'], ['Statement of Deemed Export', '/mis/deemed-export'], ['Statement of Sales Payable', '/mis/sales-payable'], ['Comparative Sales Statement', '/mis/comparative-sales']]],
        ['Purchase', [['Statement of Local Purchase', '/mis/local-purchase'], ['Statement of Import Purchase', '/mis/import-purchase'], ['Statement of L/C Wise Purchase', '/mis/lc-purchase'], ['Statement of Rebate Adjustment', '/mis/rebate-adjustment'], ['Comparative Purchase Statement', '/mis/comparative-purchase']]],
        ['Stock', [['Item wise Reconciliation', '/mis/reconciliation'], ['Group Wise Reconciliation', '/mis/group-reconciliation'], ['Item Wise Deviation', '/mis/deviation'], ['Location wise Stock Transfer', '/mis/stock-transfer'], ['Location wise Stock Summary', '/mis/location-stock'], ['Negative Stock', '/mis/negative-stock'], ['Comparative Production Report', '/mis/comparative-production'], ['Co-efficient History Report', '/mis/coefficient-history'], ['Item Wise Consumption History', '/mis/consumption-history']]],
        ['Accounts', [['Statement of Local Service', '/mis/local-service'], ['Statement of Import Service', '/mis/import-service'], ['Comparative Service Statement', '/mis/comparative-service'], ['Revenue Statement', '/mis/revenue'], ['Statement of VDS Payable', '/vds/register']]],
    ] },
    { title: 'Tools', sections: [
        ['Tools', [['Edit Company', '/settings/company'], ['User Management', '/settings/users', 'admin'], ['Financial Years', '/settings/years', 'admin'],
            ['Change Password', '/settings/password'], ['Audit Report', '/settings/audit-log', 'admin'], ['Backup', '/settings/backup', 'admin']]],
    ] },
];

/** Module that holds the current page, so it starts open. */
const moduleOf = (path) => MENU.find((m) => m.sections?.some(([, items]) => items.some(([, to]) => to !== '/' && (path === to || path.startsWith(`${to}/`)))))?.title;

export default function Layout() {
    const { me, logout, setYear, can } = useAuth();
    const [open, setOpen] = useState(false);
    const { pathname } = useLocation();
    const [mod, setMod] = useState(() => moduleOf(pathname));

    const link = ({ isActive }) =>
        `block rounded-md px-3 py-1.5 text-[13px] ${isActive ? 'bg-white/15 font-medium text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`;

    return (
        <div className="flex min-h-screen">
            <aside className={`no-print fixed inset-y-0 left-0 z-30 w-60 overflow-y-auto bg-brand-900 p-3 transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
                <div className="mb-4 px-2 pt-1">
                    <div className="text-lg font-bold text-white">SmartVAT<span className="text-sky-300">365</span></div>
                    <div className="text-xs text-slate-400">VAT &amp; Accounts</div>
                </div>
                <nav className="space-y-1">
                    {MENU.map((m) => m.to ? (
                        <NavLink key={m.title} to={m.to} end className={link} onClick={() => setOpen(false)}>{m.title}</NavLink>
                    ) : (
                        <div key={m.title}>
                            <button type="button" onClick={() => setMod(mod === m.title ? null : m.title)}
                                className={`flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-[13px] font-semibold ${mod === m.title ? 'bg-white/10 text-white' : 'text-slate-200 hover:bg-white/10'}`}>
                                {m.title}<span className="text-[10px] text-slate-400">{mod === m.title ? '▾' : '▸'}</span>
                            </button>
                            {mod === m.title && (
                                <div className="mt-1 mb-2 space-y-2 pl-2" onClick={() => setOpen(false)}>
                                    {m.sections.map(([sec, items]) => (
                                        <div key={sec}>
                                            <div className="px-3 pb-0.5 text-[10px] font-semibold tracking-wider text-sky-300/80 uppercase">{sec}</div>
                                            {items.filter(([, , role]) => !role || can(role)).map(([t, to]) => (
                                                <NavLink key={sec + to + t} to={to} end={to === '/vouchers/sales' || to === '/pos'} className={link}>{t}</NavLink>
                                            ))}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </nav>
            </aside>

            <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
                <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
                    <button className="btn-light lg:hidden" onClick={() => setOpen(!open)}>☰</button>
                    <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{me.company?.name}</div>
                        <div className="text-xs text-slate-500">BIN: {me.company?.bin || '—'}</div>
                    </div>
                    <select className="input w-auto" value={me.year_id || ''} onChange={(e) => setYear(e.target.value)} title="Financial year">
                        {me.years.map((y) => <option key={y.id} value={y.id}>FY {y.label}</option>)}
                    </select>
                    <div className="hidden text-right text-xs sm:block">
                        <div className="font-medium">{me.user.name}</div>
                        <div className="text-slate-500 capitalize">{me.user.role}</div>
                    </div>
                    <NavLink to="/settings/password" className="btn-light" title="Change password">🔑</NavLink>
                    <button className="btn-light" onClick={logout}>Logout</button>
                </header>
                <main className="flex-1 p-4 lg:p-6"><Outlet /></main>
            </div>
        </div>
    );
}
