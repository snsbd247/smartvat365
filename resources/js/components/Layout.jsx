import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';

export const MENU = [
    { title: 'Dashboard', to: '/' },
    { title: 'Sales', items: [
        ['Customers', '/masters/customers'],
        ['Sales Order', '/sales-orders'],
        ['Price Levels', '/masters/price-levels'],
        ['Sales Price List', '/sales-prices'],
        ['Sales Invoice (6.3)', '/vouchers/sales'],
        ['POS Sale', '/pos'],
        ['POS Sales List', '/pos/sales'],
        ['Credit Note (6.7)', '/vouchers/credit-note'],
    ] },
    { title: 'Purchase', items: [
        ['Suppliers', '/masters/suppliers'],
        ['Local Purchase', '/vouchers/purchase'],
        ['Import Purchase', '/vouchers/import'],
        ['Debit Note (6.8)', '/vouchers/debit-note'],
        ['Custom Houses', '/masters/custom-houses'],
    ] },
    { title: 'Stock', items: [
        ['Stock Items', '/masters/items'],
        ['Stock Groups', '/masters/item-groups'],
        ['Units', '/masters/units'],
        ['Stock Transfer (6.5)', '/stock-transfers'],
        ['Contract Manufacturing (6.4)', '/contract-challans'],
        ['Batches', '/masters/batches'],
        ['Batch Stock & Expiry', '/reports/batches'],
        ['Production', '/productions'],
        ['Unused Raw Materials (4.4)', '/disposals'],
        ['Finished Goods Damage (4.5)', '/fg-damages'],
        ['Wastage Settlement (4.6)', '/wastage-settlements'],
        ['Stock Summary', '/reports/stock-summary'],
    ] },
    { title: 'Accounts', items: [
        ['Payment Voucher', '/vouchers/payment'],
        ['Receipt Voucher', '/vouchers/receipt'],
        ['Journal Voucher', '/vouchers/journal'],
        ['Contra Voucher', '/vouchers/contra'],
        ['Ledgers', '/masters/ledgers'],
        ['Account Groups', '/masters/account-groups'],
        ['Ledger Statement', '/reports/ledger'],
        ['Party Outstanding', '/reports/outstanding'],
        ['Trial Balance', '/reports/trial-balance'],
        ['Fixed Asset Register', '/fixed-assets'],
        ['Depreciation Runs', '/depreciation'],
        ['Cost Centres', '/masters/cost-centres'],
        ['Cost Centre Summary', '/reports/cost-centres'],
        ['Profit & Loss', '/reports/profit-loss'],
        ['Balance Sheet', '/reports/balance-sheet'],
    ] },
    { title: 'Mushak', items: [
        ['Mushak-6.1 Purchase Book', '/reports/mushak/6.1'],
        ['Mushak-6.2 Sales Book', '/reports/mushak/6.2'],
        ['Mushak-6.2.1 Purchase-Sales Book', '/reports/mushak/6.2.1'],
        ['Mushak-6.10 (above Tk 2 lakh)', '/reports/mushak-6.10'],
        ['SD Adjustment (Mushak-7.1)', '/mushak-7.1'],
        ['Diplomatic Refund (Mushak-10.1)', '/mushak-10.1'],
        ['Chak-Ka (Branch Supply)', '/reports/chak/ka'],
        ['Chak-Kha (Branch Purchase)', '/reports/chak/kha'],
        ['Chak-1 (Branch VAT Summary)', '/reports/chak/1'],
        ['Chak-2 (Branch Transfers)', '/reports/chak/2'],
        ['Input-Output Coefficient (4.3)', '/io-declarations'],
        ['VDS Register', '/vds/register'],
        ['VDS Certificate (Mushak-6.6)', '/vds/certificates'],
        ['VDS Refunds', '/vds/refunds'],
        ['Treasury Challan (TR-6)', '/treasury-challans'],
        ['VAT Return (Mushak-9.1)', '/vat-return'],
        ['Late Submission (Mushak-9.3)', '/late-submissions'],
        ['Return Correction (Mushak-9.4)', '/return-corrections'],
        ['VAT Summary', '/reports/vat-summary'],
    ] },
    { title: 'Settings', items: [
        ['Company', '/settings/company'],
        ['Branches', '/masters/branches'],
        ['Locations / Stores', '/masters/locations'],
        ['Users', '/settings/users', 'admin'],
        ['Financial Years', '/settings/years', 'admin'],
        ['Audit Log', '/settings/audit-log', 'admin'],
        ['Backup', '/settings/backup', 'admin'],
    ] },
];

export default function Layout() {
    const { me, logout, setYear, can } = useAuth();
    const [open, setOpen] = useState(false);

    const link = ({ isActive }) =>
        `block rounded-md px-3 py-1.5 text-[13px] ${isActive ? 'bg-white/15 font-medium text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`;

    return (
        <div className="flex min-h-screen">
            <aside className={`no-print fixed inset-y-0 left-0 z-30 w-60 overflow-y-auto bg-brand-900 p-3 transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
                <div className="mb-4 px-2 pt-1">
                    <div className="text-lg font-bold text-white">SmartVAT<span className="text-sky-300">365</span></div>
                    <div className="text-xs text-slate-400">VAT &amp; Accounts</div>
                </div>
                <nav className="space-y-3" onClick={() => setOpen(false)}>
                    {MENU.map((m) => m.to ? (
                        <NavLink key={m.title} to={m.to} end className={link}>{m.title}</NavLink>
                    ) : (
                        <div key={m.title}>
                            <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                                {m.title}
                            </div>
                            {m.items.filter(([, , role]) => !role || can(role)).map(([t, to]) => (
                                <NavLink key={to} to={to} className={link}>{t}</NavLink>
                            ))}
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
