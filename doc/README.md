# SmartVAT365

Bangladesh VAT (Mushak) and accounts software for manufacturers and traders.
Laravel 12 API + React 19 single-page app + MySQL/MariaDB. Runs on shared cPanel hosting and on a local Windows 10 PC.

The whole user interface and every printed form is in **English**.

## Features (current)

| Area | What is there |
|---|---|
| Masters | Company, branches, stores/locations, financial years (1 July - 30 June), users and roles, account groups, ledgers, customers, suppliers, stock groups, units, stock items (HS code, SD/VAT rate, VAT type, default import CD/RD/AT/AIT), custom houses |
| Sales | Price levels with date-wise price list and quantity slabs, Sales Order → Sales Invoice **Mushak-6.3** (local / export / deemed export) with Delivery Challan print, POS sale screen with 80 mm receipt and void, Credit Note **Mushak-6.7** |
| Purchase | Local Purchase (rebate), **Import Purchase** (Bill of Entry, CD, RD, SD, VAT, AT, AIT), Debit Note **Mushak-6.8** against a local purchase or an import |
| Stock & production | Batch / expiry tracking with expiry report, stock per location, Production voucher (inputs per Mushak-4.3), Stock Transfer **Mushak-6.5**, Contract Manufacturing **Mushak-6.4**, Input-Output Coefficient **Mushak-4.3**, Unused Raw Materials **Mushak-4.4**, Finished Goods Damage **Mushak-4.5**, Wastage Settlement **Mushak-4.6** |
| Accounts | Fixed asset register and depreciation runs, cost centres with summary report, Payment, Receipt, Journal and Contra vouchers with bill-wise reference, VDS/TDS deduction lines, VDS refunds (9.1 notes 27 / 32) |
| VDS | VDS Register, **Mushak-6.6** certificates (issued to suppliers / received from customers) |
| Treasury | **T.R. Form 6** treasury challans for VAT, SD, VDS, surcharges; each posts its own payment voucher |
| VAT return | Full **Mushak-9.1** (notes 1-68, sub-forms, challans, declaration, submit and month lock, amended returns), **Mushak-9.3** late submission and **Mushak-9.4** return correction applications |
| Books & reports | Mushak-6.1 purchase book, Mushak-6.2 sales book, Mushak-6.2.1 purchase-sales book, **Mushak-6.10**, Mushak-7.1 SD adjustment, Mushak-10.1, Chak-Ka / Kha (transfers and supplies by unit, rule 7), Chak-1 / 2 (input and goods statements), Excel (CSV) export on every list and report, VAT summary, stock summary, ledger statement, trial balance, **profit & loss, balance sheet**, **party outstanding with ageing** |
| Workflow | Database backup (download + daily command), audit log of every change, Draft → Approve → Cancel, role checks (admin > manager > operator > viewer), submitted VAT month is locked |

## Quick start (Windows + XAMPP)

```powershell
composer install
npm install
copy .env.example .env
php artisan key:generate
# create database "smartvat365" in phpMyAdmin, set DB_* in .env
php artisan migrate --seed
npm run build
php artisan serve
```

Open http://127.0.0.1:8000. The seeder creates a demo company and writes the demo login to `DEMO_LOGIN.txt` (not committed). Change that password after the first login.

For a real company use `php artisan smartvat:install` (asks for the company and admin details).

Full steps for cPanel and Windows: see [INSTALL.md](../INSTALL.md).

## Documentation

| File | Contents |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Rules and conventions for working on the code |
| [development_history.md](development_history.md) | How the project was built, phase by phase |
| [CHANGELOG.md](CHANGELOG.md) | Version history |
| [database_architecture.md](database_architecture.md) | How the data model works (multi-company, vouchers, posting) |
| [database_schema.md](database_schema.md) | Every table and column |
| [UI.md](UI.md) | Screens, menu, routes and print layouts |
| [chat_history.md](chat_history.md) | Summary of the requirement discussion |
| [INSTALL.md](../INSTALL.md) | Installation on cPanel and Windows |

## Tech stack

- PHP 8.2, Laravel 12, session + CSRF JSON API under `/api` (no Sanctum domain setup needed)
- React 19, React Router 7, Vite 7, Tailwind CSS 4
- MySQL 5.7+/MariaDB 10.4+
