# Database Architecture

How the SmartVAT365 data model fits together. Column details are in [database_schema.md](database_schema.md).

## 1. Multi-company in one database
- Every business table carries `company_id`. Models use the `CompanyScoped` trait, which adds a global scope `where company_id = <logged-in user's company>` and fills `company_id` on create.
- A user belongs to one company (and optionally a default branch). Roles: `admin > manager > operator > viewer` (route middleware `role:`).
- `CompanySetup::create()` builds a new company: default account groups, **system ledgers** (identified by `ledgers.system_key`), units, a Head Office branch, a Main Store location and the current fiscal year.

```
companies ─┬─ users
           ├─ branches ── locations
           ├─ financial_years
           ├─ account_groups ── ledgers (customers, suppliers, cash, bank, sales, purchase, VAT...)
           ├─ item_groups, units ── items
           ├─ vouchers ─┬─ voucher_lines      (item bills)
           │            ├─ account_lines      (Dr/Cr vouchers)
           │            └─ ledger_entries     (postings)
           ├─ vat_returns (Mushak-9.1)
           ├─ treasury_challans ── treasury_challan_items
           └─ vds_certificates ── vds_certificate_lines
```

## 2. One voucher table for everything
`vouchers.vtype` decides the behaviour (`Voucher::TYPES`):

| vtype | Prefix | Lines | Stock | Party |
|---|---|---|---|---|
| SALES | SI | voucher_lines | -1 | customer |
| PURCHASE | PL | voucher_lines | +1 | supplier |
| IMPORT | IP | voucher_lines (+CD/RD/AT/AIT) | +1 | supplier |
| CREDIT_NOTE | CN | voucher_lines, `against_id` = SALES | +1 | customer |
| DEBIT_NOTE | DN | voucher_lines, `against_id` = PURCHASE or IMPORT (`supply_type = import`) | -1 | supplier |
| PAYMENT / RECEIPT / JOURNAL / CONTRA | PV / RV / JV / CV | account_lines | - | - |

- Numbers: `PREFIX#000001/26-27`, serial per type per financial year (`VoucherService::number`, row lock on max serial).
- Header totals (`total_value`, `total_sd`, `total_vat`, `total_rebate`, `total_cd/rd/at/ait`, `net_amount`) are stored for fast lists and reports.
- Party name/address/BIN are copied onto the voucher so prints stay correct when the ledger changes.

## 3. Status and posting
- `draft → approved → cancelled`. Only drafts can be edited.
- `VoucherService::post()` deletes and rebuilds the voucher's `ledger_entries` on every save; a cancelled voucher has none and its `stock_qty` is zeroed.
- Posting rules (simplified):
  - Sales: Dr party net / Cr sales value / Cr VAT Output / Cr SD Payable.
  - Purchase: Dr purchase (+SD, +non-rebatable VAT) / Dr VAT Input (rebate) / Cr party.
  - Import: Dr purchase (AV+CD+RD+SD+non-rebate VAT) / Dr VAT Input / Dr AT Paid / Dr AIT Paid; Cr foreign supplier (AV) / Cr duties-paid-by ledger or Customs Duty Payable (all duties).
  - Import debit note: Dr supplier (AV) / Dr Import Duty on Returned Goods (CD+RD+SD+VAT) / Cr purchase (landed cost) / Cr VAT Input (rebate).
  - Stock transfer (Mushak-6.5): no ledger entries; moves stock between locations only (`stock_transfers` + lines, counted when approved). The first location of the company holds item opening stock.
  - Sales order: no ledger or stock effect; invoices link by `vouchers.sales_order_id`, pending = ordered − invoiced (non-cancelled).
  - Production: an approved one adds `qty` of the finished good (valued at `total_cost`) and takes the inputs out, both at `location_id` on `date`.
  - Disposals (`form` 4.4 unused raw materials, 4.5 finished goods damage, 4.6 wastage settlement): no ledger entries; a 4.4 / 4.5 record with `status = disposed` takes its lines out of stock at `location_id` on `disposal_date`. 4.6 is a register only (its sales invoice moved the stock).
  - Account vouchers: each `account_lines` row becomes one entry; total Dr = total Cr is validated.
- Reports (ledger, trial balance, outstanding) read `ledger_entries`; stock reads `voucher_lines.stock_qty`.

## 4. Bill-wise settlement
`account_lines.against_id` points a payment/receipt line at a bill. Due of a bill = bill amount − credit/debit notes against it − settled lines. Import bills are owed to the supplier only for the assessable value. Used by the "Against Bill" dropdown (`/api/party-bills`) and the Party Outstanding report.

## 5. VAT return (Mushak-9.1)
- `Mushak91::compute(year, month, manual, challans, refund)` classifies the month's approved voucher lines into notes 1-22 (by vtype, supply_type, party_type, item vat_type, rate), reads VDS from `ledger_entries` on `vds_payable`/`vds_receivable` (notes 24, 29), AT on imports (note 30), CN/DN (31, 26), then applies the formulas (notes 34-37, 50-51, 65-66).
- Draft returns are recomputed live; `submit` freezes `notes` and the TR-6 rows into `challans`. A submitted month is locked (`VatReturn::isLocked`) until an amended revision is prepared.
- Notes 52-55 carry forward from the previous submitted return.

## 6. VDS and treasury
- A VDS deduction is simply a payment voucher line crediting `VDS Payable` (issued) or a receipt line debiting `VDS Receivable` (received). `VdsService::register()` finds them and joins the deposit and certificate.
- A treasury challan (TR-6) owns a PAYMENT voucher (Dr liability ledger, Cr bank). Its status is that voucher's status. VDS challans list the deposited deductions in `treasury_challan_items`.
- A Mushak-6.6 issued certificate requires each deduction to be deposited by an approved TR-6. Cancelling is blocked bottom-up: certificate → challan → payment voucher.

## 7. Integrity rules in code
- Month lock (`ensureOpen`) on every create/edit/approve/cancel.
- Cannot cancel a bill with payments against it, an invoice with notes against it, a voucher inside a TR-6 or 6.6, or a TR-6's own voucher from the voucher screen.
- Foreign keys use `restrictOnDelete` for masters so history cannot lose its ledgers/items.
