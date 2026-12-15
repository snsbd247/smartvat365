# UI Guide

React 19 single-page app (`resources/js`), Tailwind 4, built by Vite into `public/build` and served by the Laravel view `app.blade.php`. All text is English.

## Common buttons

- **Print**: prints the page (A4); the browser's Save as PDF gives a PDF. Portrait: Mushak-9.1 and its sub-forms (`/vat-return/:id/subforms`), 9.3, 9.4, 6.3, 6.4, 6.5, 6.6, 6.10, 4.3, 4.4, 4.5, 4.6, 7.1, 10.1, Delivery Challan. Landscape: Mushak-6.1, 6.2, 6.2.1, 6.7, 6.8, TR-6, Chak-Ka / Kha / 1 / 2.
- **Excel**: downloads the tables on the page as a CSV file that opens in Excel.

## Layout
- Left sidebar menu (`components/Layout.jsx`, collapsible on mobile), top bar with company name + BIN, financial-year switcher, user, change password, logout.
- Shared components (`components/ui.jsx`): `Field`, `PageHeader`, `StatusBadge`, `Spinner`, `Empty`, `SearchSelect` (type-to-search dropdown), `Modal`, `DateRange`.
- Toast messages (`lib/toast.jsx`), auth context (`lib/auth.jsx`, `can(role)`), axios with CSRF (`lib/api.js`), formatting and VAT maths (`lib/format.js`: `money`, `dmy`, `calcLine`, `calcImportLine`, `takaInWords`).

## Menu and routes

| Menu | Item | Route |
|---|---|---|
| Dashboard | Dashboard | `/` |
| Sales | Customers / Sales Order / Price Levels / Sales Price List / Sales Invoice (6.3, with Delivery Challan print) / POS Sale / POS Sales List / Credit Note (6.7) | `/masters/customers`, `/sales-orders`, `/masters/price-levels`, `/sales-prices`, `/vouchers/sales`, `/pos`, `/pos/sales`, `/vouchers/credit-note` |
| Purchase | Suppliers / Local Purchase / Import Purchase / Debit Note (6.8, against local purchase or import) / Custom Houses | `/masters/suppliers`, `/vouchers/purchase`, `/vouchers/import`, `/vouchers/debit-note` |
| Stock | Stock Items / Groups / Units / Stock Transfer (6.5) / Contract Manufacturing (6.4) / Batches / Batch Stock & Expiry / Production / Unused Raw Materials (4.4) / Finished Goods Damage (4.5) / Wastage Settlement (4.6) / Stock Summary | `/masters/items`, `/masters/item-groups`, `/masters/units`, `/stock-transfers`, `/contract-challans`, `/masters/batches`, `/reports/batches`, `/productions`, `/disposals`, `/fg-damages`, `/wastage-settlements`, `/reports/stock-summary` |
| Accounts | Payment / Receipt / Journal / Contra Voucher | `/vouchers/payment` ... `/vouchers/contra` |
| Accounts | Ledgers / Account Groups / Ledger Statement / Party Outstanding / Fixed Asset Register / Depreciation Runs / Cost Centres / Cost Centre Summary / Trial Balance / Profit & Loss / Balance Sheet | `/masters/ledgers`, `/masters/account-groups`, `/reports/ledger`, `/reports/outstanding/:type`, `/fixed-assets`, `/depreciation`, `/masters/cost-centres`, `/reports/cost-centres`, `/reports/trial-balance`, `/reports/profit-loss`, `/reports/balance-sheet` |
| Mushak | Mushak-6.1 / 6.2 / 6.2.1 books, Mushak-6.10, Mushak-4.3 (`/io-declarations`), Mushak-7.1, Mushak-10.1, Chak-Ka / Kha / 1 / 2 | `/reports/mushak/6.1`, `/reports/mushak/6.2`, `/reports/mushak-6.10`, `/mushak-7.1`, `/mushak-10.1`, `/reports/chak/ka` |
| Mushak | VDS Register / VDS Certificate (6.6) / VDS Refunds / Treasury Challan (TR-6) | `/vds/register/:dir`, `/vds/certificates/:dir`, `/vds/refunds`, `/treasury-challans` |
| Mushak | Books 6.1 / 6.2 / 6.2.1, Mushak-6.10, VDS, Treasury, VAT Return (9.1) / Late Submission (9.3) / Return Correction (9.4) / VAT Summary | `/reports/mushak/6.1`, `/reports/mushak-6.10`, `/vat-return`, `/late-submissions`, `/return-corrections`, `/reports/vat-summary` |
| Settings | Company / Branches / Locations / Users / Financial Years / Audit Log / Backup | `/settings/company`, `/masters/branches`, `/masters/locations`, `/settings/users`, `/settings/years`, `/settings/audit-log`, `/settings/backup` |

Voucher pages follow one pattern: list `/vouchers/:slug` (search, date, status filters) → new `/vouchers/:slug/new` → view/print `/vouchers/:slug/:id` (Edit, Approve, Cancel, Print) → edit `/vouchers/:slug/:id/edit`.

## Screens
- **Masters** (`MasterPage.jsx` + `masterConfig.js`): one generic list + modal form driven by config per resource.
- **Bill vouchers** (`VoucherForm.jsx`): header (party with current balance, ledger, branch, store, supply type, supplier challan, import fields), item grid with live SD/VAT/rebate (and CD/RD/AT/AIT for import), totals, less/add.
- **Account vouchers** (`AccountForm.jsx`): Dr/Cr grid, ledger search, "Against Bill" with due amount, "+ VDS deducted", "+ TDS deducted", "+ VDS deducted by customer", double-click amount to fill the difference, cheque / VDS certificate / treasury fields.
- **VAT Return** (`VatReturn.jsx`): list by month and revision; editor with parts 1-11, live recalculation, manual notes, sub-form modal per note, part 9 table (TR-6 rows read-only + manual rows), declaration, warnings, submit; A4 portrait print.
- **VDS** (`Vds.jsx`): register with tabs Issued/Received and filters (not deposited / no certificate), multi-select to deposit or certify; certificate list, form and Mushak-6.6 print.
- **Treasury** (`Treasury.jsx`): list, form (purpose, tax period, challan/token no, account code, debit and bank ledgers, bank, depositor; VDS deductions picker), T.R. Form 6 print with VDS schedule.
- **Reports** (`Reports.jsx`): stock summary, Mushak-6.1/6.2, VAT summary, ledger statement, trial balance, party outstanding (ageing buckets, bill-wise detail, credit-limit flag).

## Print layouts
- `.print-sheet` (A4 landscape) and `.print-sheet.portrait` (A4 portrait) in `resources/css/app.css`; `.no-print` hides app chrome; `grid-tbl` for bordered tables.
- Prints: Mushak-6.3, 6.7, 6.8, purchase/import voucher, payment/receipt/journal/contra voucher (amount in words, 4 signatures), Mushak-6.1/6.2/6.2.1, Mushak-9.1, 9.3, 9.4, Mushak-6.6, 6.10, T.R. Form 6, Mushak-4.3, 4.4, 4.5, 4.6, 6.4, 6.5, Delivery Challan.
- Draft/cancelled documents print a red DRAFT/CANCELLED marker.

## UX conventions
- Money right-aligned with thousand separators; dates shown dd/mm/yyyy, stored yyyy-mm-dd.
- Buttons by role: Edit/New (operator), Approve/Cancel (manager), Settings users/years (admin).
- Validation errors from the API show under the field and as a toast.
