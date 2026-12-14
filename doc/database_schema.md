# Database Schema

MySQL / MariaDB, InnoDB, utf8mb4. Created by the migrations in `database/migrations`. Laravel's own tables (cache, jobs, sessions, password_reset_tokens, personal_access_tokens, migrations) are not listed.

Conventions: every table has `id` (bigint PK). `created_at`/`updated_at` timestamps are omitted below. Money is `decimal(16,2)`, quantity `decimal(16,3)`, rates `decimal(6,2)`.

## Migrations

- `0001_01_01_000000_create_users_table.php`
- `0001_01_01_000001_create_cache_table.php`
- `0001_01_01_000002_create_jobs_table.php`
- `2026_12_13_210444_create_personal_access_tokens_table.php`
- `2026_12_14_000001_create_vat_core_tables.php`
- `2026_12_14_000002_create_vat_returns.php`
- `2026_12_14_000003_import_and_account_vouchers.php`
- `2026_12_14_000004_vds_and_treasury.php`
- `2026_12_14_000005_import_debit_note_ledger.php`
- `2026_12_14_000006_item_duty_rates_and_custom_houses.php`
- `2026_12_14_000007_stock_transfers.php`
- `2026_12_14_000008_input_output_coefficients.php`
- `2026_12_14_000009_sales_orders.php`
- `2026_12_14_000010_contract_challans.php`
- `2026_12_14_000011_disposals.php`
- `2026_12_14_000012_disposal_forms.php`
- `2026_12_14_000013_return_applications.php`
- `2026_12_14_000014_productions.php`
- `2026_12_14_000015_audit_logs.php`
- `2026_12_15_000001_price_levels.php`
- `2026_12_15_000002_batches.php`
- `2026_12_15_000003_cost_centres.php`
- `2026_12_15_000004_fixed_assets.php`
- `2026_12_15_000005_vds_refunds.php`
- `2026_12_15_000006_pos_sales.php`
- `2026_12_16_000001_contract_challan_received.php`
- `2026_12_16_000002_contract_manufacturing_stock.php`

## account_groups

Chart of accounts tree. `nature`: asset | liability | income | expense.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| name | varchar(150) |  |  |
| parent_id | bigint(20) unsigned | yes | account_groups |
| nature | varchar(20) |  |  |
| is_default | tinyint(1) |  |  |

## account_lines

Dr/Cr lines of payment/receipt/journal/contra. `against_id` = bill reference (bill-wise settlement).

| Column | Type | Null | References |
|---|---|---|---|
| voucher_id | bigint(20) unsigned |  | vouchers |
| sl | int(10) unsigned |  |  |
| ledger_id | bigint(20) unsigned |  | ledgers |
| cost_centre_id | bigint(20) unsigned | yes | cost_centres |
| debit | decimal(16,2) |  |  |
| credit | decimal(16,2) |  |  |
| against_id | bigint(20) unsigned | yes | vouchers |
| note | varchar(300) | yes |  |

## audit_logs

Written by the `AuditTrail` middleware after every API request that is not a GET: user, action (create / update / delete / approve / cancel / ... / login / login failed), entity (API path without ids), record id and document number, HTTP status, IP and the request data without passwords (max 4,000 characters). Time is in the app time zone (Asia/Dhaka). Read-only in the app (Settings → Audit Log, admin).

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned | yes | companies |
| user_id | bigint(20) unsigned | yes | users |
| user_name | varchar(150) | yes |  |
| action | varchar(30) |  |  |
| entity | varchar(60) | yes |  |
| record_id | bigint(20) unsigned | yes |  |
| record_no | varchar(60) | yes |  |
| method | varchar(8) |  |  |
| path | varchar(255) |  |  |
| status | smallint(5) unsigned |  |  |
| ip | varchar(45) | yes |  |
| payload | text | yes |  |

## batches

Lots of an item (`batch_no` unique per item) with manufacture and expiry dates; `status` active | suspended | complete. Created from the Batches master or on the fly when goods come in (purchase, import, sales return) with a new batch no. Batch stock = sum of `voucher_lines.stock_qty` with that `batch_id` (non-cancelled vouchers).

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| item_id | bigint(20) unsigned |  | items |
| batch_no | varchar(60) |  |  |
| mfg_date | date | yes |  |
| expiry_date | date | yes |  |
| status | varchar(10) |  |  |
| remarks | varchar(255) | yes |  |

## branches

Company branches; BIN and address print on Mushak forms.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| name | varchar(150) |  |  |
| address | varchar(300) | yes |  |
| bin | varchar(20) | yes |  |
| is_head_office | tinyint(1) |  |  |

## companies

One row per client company (multi-company in one database).

| Column | Type | Null | References |
|---|---|---|---|
| name | varchar(200) |  |  |
| name_bn | varchar(200) | yes |  |
| bin | varchar(20) | yes |  |
| tin | varchar(20) | yes |  |
| address | varchar(300) | yes |  |
| phone | varchar(50) | yes |  |
| email | varchar(150) | yes |  |
| ownership | varchar(30) |  |  |
| economic_activity | varchar(100) | yes |  |
| authorized_person | varchar(100) | yes |  |
| authorized_designation | varchar(100) | yes |  |

## contract_challans

Mushak-6.4 challans. `direction`: send (inputs to contract manufacturer) | return (produced goods back to owner). `status`: draft | approved | cancelled. Number like `CM#000001/26-27`. No stock or ledger effect.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| direction | varchar(20) |  |  |
| date | date |  |  |
| issue_time | varchar(10) | yes |  |
| branch_id | bigint(20) unsigned |  | branches |
| location_id | bigint(20) unsigned | yes | locations |
| party_id | bigint(20) unsigned |  | ledgers |
| party_name | varchar(200) |  |  |
| party_address | varchar(300) | yes |  |
| party_bin | varchar(20) | yes |  |
| party_challan_no | varchar(60) | yes |  |
| party_challan_date | date | yes |  |
| contract_no | varchar(100) | yes |  |
| contract_date | date | yes |  |
| vehicle_no | varchar(100) | yes |  |
| note | varchar(500) | yes |  |
| status | varchar(12) |  |  |
| total_qty | decimal(16,3) |  |  |
| total_value | decimal(16,2) |  |  |
| created_by | bigint(20) unsigned | yes | users |

## contract_challan_lines

Items on a contract manufacturing challan.

| Column | Type | Null | References |
|---|---|---|---|
| contract_challan_id | bigint(20) unsigned |  | contract_challans |
| sl | smallint(5) unsigned |  |  |
| item_id | bigint(20) unsigned |  | items |
| description | varchar(300) | yes |  |
| qty | decimal(16,3) |  |  |
| rate | decimal(16,2) |  |  |
| value | decimal(16,2) |  |  |
| remarks | varchar(200) | yes |  |

## cost_centres

Departments / projects / units that income and expenses are booked to (`category` free text). Set per line on payment / receipt / journal / contra (`account_lines.cost_centre_id`) or once on a sales / purchase / import voucher (`vouchers.cost_centre_id`, applied to the sales / purchase ledger row). Posting copies it to `ledger_entries.cost_centre_id`.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| name | varchar(150) |  |  |
| category | varchar(100) | yes |  |
| is_active | tinyint(1) |  |  |

## custom_houses

Customs stations picked on Import Purchase (Bill of Entry).

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| name | varchar(150) |  |  |
| code | varchar(20) | yes |  |
| address | varchar(300) | yes |  |
| is_active | tinyint(1) |  |  |

## depreciation_lines

Per asset in a run: written-down value at the start of the period, days in use inside it, amount = base x rate x days / 365 (base: cost - salvage for straight line, WDV for reducing balance), never below the salvage value.

| Column | Type | Null | References |
|---|---|---|---|
| depreciation_run_id | bigint(20) unsigned |  | depreciation_runs |
| fixed_asset_id | bigint(20) unsigned |  | fixed_assets |
| opening_wdv | decimal(16,2) |  |  |
| days | smallint(5) unsigned |  |  |
| amount | decimal(16,2) |  |  |

## depreciation_runs

One run per period (`DP#serial/FY`), periods of posted runs never overlap. Posts an approved journal (`voucher_id`): Dr Depreciation, Cr Accumulated Depreciation (system ledgers `depreciation`, `accum_depreciation`). Only the latest posted run can be cancelled; cancelling also cancels the journal.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| date | date |  |  |
| period_from | date |  |  |
| period_to | date |  |  |
| total | decimal(16,2) |  |  |
| voucher_id | bigint(20) unsigned | yes | vouchers |
| status | varchar(10) |  |  |
| created_by | bigint(20) unsigned | yes | users |

## disposals

Mushak-4.4 unused raw materials (`form` 4.4, UR#), 4.5 finished goods damage (FD#, `source` stock / sales / transfer) and 4.6 wastage settlement (WS#, against a sales invoice). `status`: draft | applied | disposed | cancelled. 4.4 and 4.5 leave `location_id` on `disposal_date` once disposed; 4.6 is a register only.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| form | varchar(5) |  |  |
| source | varchar(10) |  |  |
| date | date |  |  |
| branch_id | bigint(20) unsigned |  | branches |
| location_id | bigint(20) unsigned |  | locations |
| against_id | bigint(20) unsigned | yes | vouchers |
| transfer_id | bigint(20) unsigned | yes | stock_transfers |
| reason | varchar(500) |  |  |
| method | varchar(200) | yes |  |
| status | varchar(12) |  |  |
| approval_no | varchar(100) | yes |  |
| approval_date | date | yes |  |
| disposal_date | date | yes |  |
| total_qty | decimal(16,3) |  |  |
| total_value | decimal(16,2) |  |  |
| total_vat | decimal(16,2) |  |  |
| total_recovery | decimal(16,2) |  |  |
| created_by | bigint(20) unsigned | yes | users |

## disposal_lines

Inputs to dispose: purchase value, VAT on them and the recommended scrap value.

| Column | Type | Null | References |
|---|---|---|---|
| disposal_id | bigint(20) unsigned |  | disposals |
| sl | smallint(5) unsigned |  |  |
| item_id | bigint(20) unsigned |  | items |
| description | varchar(300) | yes |  |
| batch | varchar(60) | yes |  |
| qty | decimal(16,3) |  |  |
| rate | decimal(16,2) |  |  |
| value | decimal(16,2) |  |  |
| vat_rate | decimal(6,2) |  |  |
| vat_amount | decimal(16,2) |  |  |
| recovery_amount | decimal(16,2) |  |  |

## financial_years

Bangladesh fiscal year 1 July - 30 June. Voucher numbers restart each year (`/26-27`).

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| start_date | date |  |  |
| end_date | date |  |  |
| is_active | tinyint(1) |  |  |

## fixed_assets

Asset register: code (unique), category, branch, optional asset ledger, put-to-use date, cost, salvage value, method straight_line | reducing_balance, yearly `rate_pct`, depreciation charged before this software (`opening_depreciation`), disposal date (no depreciation after it). The cost itself is booked by the user's own purchase / payment voucher.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| code | varchar(40) |  |  |
| name | varchar(200) |  |  |
| category | varchar(100) | yes |  |
| branch_id | bigint(20) unsigned | yes | branches |
| asset_ledger_id | bigint(20) unsigned | yes | ledgers |
| purchase_date | date |  |  |
| cost | decimal(16,2) |  |  |
| salvage_value | decimal(16,2) |  |  |
| method | varchar(20) |  |  |
| rate_pct | decimal(6,2) |  |  |
| opening_depreciation | decimal(16,2) |  |  |
| disposal_date | date | yes |  |
| remarks | varchar(255) | yes |  |

## io_declarations

Mushak-4.3 price declarations. `status`: draft | submitted | cancelled. `value_additions` JSON [{head, amount}] for `output_qty`. `sale_price` is per unit excl. SD and VAT.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| date | date |  |  |
| effective_date | date |  |  |
| item_id | bigint(20) unsigned |  | items |
| output_qty | decimal(16,3) |  |  |
| sale_price | decimal(16,2) |  |  |
| value_additions | longtext | yes |  |
| material_cost | decimal(16,2) |  |  |
| value_addition | decimal(16,2) |  |  |
| status | varchar(12) |  |  |
| note | varchar(500) | yes |  |
| created_by | bigint(20) unsigned | yes | users |

## io_declaration_inputs

Raw / packing materials of a declaration; `value` = qty x (1 + wastage %) x rate.

| Column | Type | Null | References |
|---|---|---|---|
| io_declaration_id | bigint(20) unsigned |  | io_declarations |
| sl | smallint(5) unsigned |  |  |
| item_id | bigint(20) unsigned |  | items |
| qty | decimal(16,4) |  |  |
| wastage_pct | decimal(6,2) |  |  |
| rate | decimal(16,2) |  |  |
| value | decimal(16,2) |  |  |

## items

Stock items. `item_type`: raw | finished | trading | service. `vat_type`: standard | exempt | zero | mrp | specific | trade (drives Mushak-9.1 notes). `cd/rd/at/ait_rate` are default import duty rates.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| code | varchar(50) |  |  |
| name | varchar(200) |  |  |
| description | varchar(300) | yes |  |
| item_group_id | bigint(20) unsigned | yes | item_groups |
| item_type | varchar(20) |  |  |
| maintain_batch | tinyint(1) |  |  |
| hs_code | varchar(20) | yes |  |
| unit_id | bigint(20) unsigned |  | units |
| sale_price | decimal(16,2) |  |  |
| purchase_price | decimal(16,2) |  |  |
| sd_rate | decimal(6,2) |  |  |
| vat_rate | decimal(6,2) |  |  |
| ait_rate | decimal(6,2) |  |  |
| at_rate | decimal(6,2) |  |  |
| rd_rate | decimal(6,2) |  |  |
| cd_rate | decimal(6,2) |  |  |
| vat_type | varchar(12) |  |  |
| reorder_level | decimal(16,3) |  |  |
| opening_qty | decimal(16,3) |  |  |
| opening_rate | decimal(16,2) |  |  |
| is_active | tinyint(1) |  |  |

## item_groups

Stock groups (tree).

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| name | varchar(150) |  |  |
| parent_id | bigint(20) unsigned | yes | item_groups |

## ledgers

All ledgers incl. customers/suppliers/cash/bank. `kind`: general | customer | supplier | cash | bank | sales | purchase | vat. `system_key` marks system ledgers: vat_output, vat_input, sd_payable, vds_receivable, vds_payable, at_paid, ait_paid, tds_payable, customs_payable, import_duty_loss. `party_type`: registered | enlisted | unregistered | export.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| name | varchar(200) |  |  |
| account_group_id | bigint(20) unsigned |  | account_groups |
| kind | varchar(20) |  |  |
| price_level_id | bigint(20) unsigned | yes | price_levels |
| party_type | varchar(20) | yes |  |
| bin | varchar(20) | yes |  |
| tin | varchar(20) | yes |  |
| nid | varchar(30) | yes |  |
| address | varchar(300) | yes |  |
| city | varchar(100) | yes |  |
| contact_person | varchar(100) | yes |  |
| phone | varchar(50) | yes |  |
| email | varchar(150) | yes |  |
| credit_limit | decimal(16,2) |  |  |
| opening_balance | decimal(16,2) |  |  |
| opening_is_debit | tinyint(1) |  |  |
| system_key | varchar(30) | yes |  |
| is_active | tinyint(1) |  |  |

## ledger_entries

Double-entry postings rebuilt from each voucher by `VoucherService::post()`. Source of ledgers, trial balance, outstanding.

| Column | Type | Null | References |
|---|---|---|---|
| voucher_id | bigint(20) unsigned |  | vouchers |
| company_id | bigint(20) unsigned |  | companies |
| date | date |  |  |
| ledger_id | bigint(20) unsigned |  | ledgers |
| cost_centre_id | bigint(20) unsigned | yes | cost_centres |
| debit | decimal(16,2) |  |  |
| credit | decimal(16,2) |  |  |

## locations

Stores / godowns under a branch; stock moves per location.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| branch_id | bigint(20) unsigned |  | branches |
| name | varchar(150) |  |  |

## price_levels

Named sales price levels (e.g. Wholesale, Dealer). A customer ledger can carry a default `price_level_id`; a sales voucher records the level it used.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| name | varchar(100) |  |  |
| description | varchar(255) | yes |  |
| is_active | tinyint(1) |  |  |

## productions

Production voucher (PR#): finished good `item_id` x `qty` made at `location_id` from the inputs in `production_lines`, optionally per a submitted Mushak-4.3 (`io_declaration_id`). `total_cost` = material cost + value addition is the cost of the goods made. `status`: draft | approved | cancelled; only approved ones move stock.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| date | date |  |  |
| branch_id | bigint(20) unsigned |  | branches |
| location_id | bigint(20) unsigned |  | locations |
| io_declaration_id | bigint(20) unsigned | yes | io_declarations |
| contract_party_id | bigint(20) unsigned | yes | ledgers |
| contract_no | varchar(100) | yes |  |
| item_id | bigint(20) unsigned |  | items |
| qty | decimal(16,3) |  |  |
| batch | varchar(60) | yes |  |
| material_cost | decimal(16,2) |  |  |
| value_addition | decimal(16,2) |  |  |
| total_cost | decimal(16,2) |  |  |
| remarks | varchar(255) | yes |  |
| status | varchar(10) |  |  |
| created_by | bigint(20) unsigned | yes | users |
| approved_by | bigint(20) unsigned | yes | users |

## production_lines

Inputs consumed by a production: item, quantity (with wastage), rate (average cost) and amount.

| Column | Type | Null | References |
|---|---|---|---|
| production_id | bigint(20) unsigned |  | productions |
| sl | smallint(5) unsigned |  |  |
| item_id | bigint(20) unsigned |  | items |
| qty | decimal(16,4) |  |  |
| rate | decimal(16,2) |  |  |
| amount | decimal(16,2) |  |  |

## return_applications

Mushak-9.3 late submission (`form` 9.3, LS#, `proposed_date` after the due date = 15th of next month) and Mushak-9.4 return correction (RC#, `vat_return_id` = submitted return, `corrections` JSON rows nature / note / existing / corrected / reason). `status`: draft | submitted | approved | rejected | cancelled.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| form | varchar(5) |  |  |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| period_year | smallint(5) unsigned |  |  |
| period_month | tinyint(3) unsigned |  |  |
| vat_return_id | bigint(20) unsigned | yes | vat_returns |
| date | date |  |  |
| proposed_date | date | yes |  |
| reason | text |  |  |
| corrections | longtext | yes |  |
| status | varchar(10) |  |  |
| approval_no | varchar(60) | yes |  |
| approval_date | date | yes |  |
| remarks | varchar(255) | yes |  |
| created_by | bigint(20) unsigned | yes | users |

## sales_orders

Customer orders. `status`: draft | approved | closed | cancelled. Number like `SO#000001/26-27`. Invoices point here with `vouchers.sales_order_id`.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| date | date |  |  |
| branch_id | bigint(20) unsigned |  | branches |
| party_id | bigint(20) unsigned |  | ledgers |
| party_name | varchar(200) |  |  |
| party_address | varchar(300) | yes |  |
| party_bin | varchar(20) | yes |  |
| reference | varchar(100) | yes |  |
| delivery_date | date | yes |  |
| destination | varchar(200) | yes |  |
| narration | varchar(1000) | yes |  |
| status | varchar(12) |  |  |
| total_qty | decimal(16,3) |  |  |
| total_value | decimal(16,2) |  |  |
| total_sd | decimal(16,2) |  |  |
| total_vat | decimal(16,2) |  |  |
| net_amount | decimal(16,2) |  |  |
| created_by | bigint(20) unsigned | yes | users |

## sales_order_lines

Items ordered (one line per item) with value, SD, VAT and amount.

| Column | Type | Null | References |
|---|---|---|---|
| sales_order_id | bigint(20) unsigned |  | sales_orders |
| sl | smallint(5) unsigned |  |  |
| item_id | bigint(20) unsigned |  | items |
| description | varchar(300) | yes |  |
| qty | decimal(16,3) |  |  |
| rate | decimal(16,2) |  |  |
| sd_rate | decimal(6,2) |  |  |
| vat_rate | decimal(6,2) |  |  |
| value | decimal(16,2) |  |  |
| sd_amount | decimal(16,2) |  |  |
| vat_amount | decimal(16,2) |  |  |
| amount | decimal(16,2) |  |  |

## sales_prices

Price list rows: item rate and discount % in a price level from `applicable_from`, for quantities of at least `min_qty` (slabs). In force = latest `applicable_from` not after the date, per item and slab.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| price_level_id | bigint(20) unsigned |  | price_levels |
| item_id | bigint(20) unsigned |  | items |
| applicable_from | date |  |  |
| min_qty | decimal(16,3) |  |  |
| rate | decimal(16,2) |  |  |
| discount_pct | decimal(6,2) |  |  |

## stock_transfers

Mushak-6.5 transfer challan between locations. `status`: draft | approved | cancelled. Number like `TC#000001/26-27`. No ledger posting.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| date | date |  |  |
| issue_time | varchar(10) | yes |  |
| from_location_id | bigint(20) unsigned |  | locations |
| to_location_id | bigint(20) unsigned |  | locations |
| vehicle_no | varchar(100) | yes |  |
| note | varchar(500) | yes |  |
| status | varchar(12) |  |  |
| total_qty | decimal(16,3) |  |  |
| total_value | decimal(16,2) |  |  |
| total_tax | decimal(16,2) |  |  |
| created_by | bigint(20) unsigned | yes | users |
| approved_by | bigint(20) unsigned | yes | users |

## stock_transfer_lines

Items on a transfer; `tax_amount` (SD+VAT on value) is for the Mushak-6.5 print only.

| Column | Type | Null | References |
|---|---|---|---|
| stock_transfer_id | bigint(20) unsigned |  | stock_transfers |
| sl | smallint(5) unsigned |  |  |
| item_id | bigint(20) unsigned |  | items |
| description | varchar(300) | yes |  |
| qty | decimal(16,3) |  |  |
| rate | decimal(16,2) |  |  |
| value | decimal(16,2) |  |  |
| sd_rate | decimal(6,2) |  |  |
| vat_rate | decimal(6,2) |  |  |
| tax_amount | decimal(16,2) |  |  |
| remarks | varchar(200) | yes |  |

## treasury_challans

T.R. Form 6. `purpose`: vat | sd | vds | excise | dev_surcharge | ict_surcharge | health_surcharge | env_surcharge | other. `voucher_id` = its payment voucher (status comes from it). `period_year/month` = tax period (feeds 9.1 notes 58-64).

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| branch_id | bigint(20) unsigned |  | branches |
| voucher_id | bigint(20) unsigned |  | vouchers |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| purpose | varchar(20) |  |  |
| period_year | smallint(5) unsigned |  |  |
| period_month | tinyint(3) unsigned |  |  |
| date | date |  |  |
| challan_no | varchar(60) | yes |  |
| account_code | varchar(40) |  |  |
| amount | decimal(16,2) |  |  |
| debit_ledger_id | bigint(20) unsigned |  | ledgers |
| bank_ledger_id | bigint(20) unsigned |  | ledgers |
| bank_name | varchar(120) | yes |  |
| bank_branch | varchar(120) | yes |  |
| district | varchar(80) | yes |  |
| depositor | varchar(150) | yes |  |
| depositor_address | varchar(300) | yes |  |
| cheque_no | varchar(40) | yes |  |
| cheque_date | date | yes |  |
| description | varchar(300) | yes |  |
| created_by | bigint(20) unsigned | yes | users |

## treasury_challan_items

VDS deductions (payment vouchers) deposited by a VDS challan.

| Column | Type | Null | References |
|---|---|---|---|
| treasury_challan_id | bigint(20) unsigned |  | treasury_challans |
| voucher_id | bigint(20) unsigned |  | vouchers |
| amount | decimal(16,2) |  |  |

## units

Units of measure.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| name | varchar(50) |  |  |
| name_bn | varchar(50) | yes |  |

## users

Login users. `role`: admin | manager | operator | viewer. `username` or email can log in.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned | yes | companies |
| branch_id | bigint(20) unsigned | yes | branches |
| name | varchar(255) |  |  |
| username | varchar(60) | yes |  |
| email | varchar(255) |  |  |
| email_verified_at | timestamp | yes |  |
| password | varchar(255) |  |  |
| remember_token | varchar(100) | yes |  |
| designation | varchar(100) | yes |  |
| role | varchar(20) |  |  |
| is_active | tinyint(1) |  |  |

## vat_returns

Mushak-9.1. `revision` 0 = original, 1+ = amended. `return_type` A/B/C. JSON: `manual` (note => amount), `challans` (part 9 rows; rows with `source: tr6` are frozen TR-6 copies), `declaration`, `notes` (snapshot frozen on submit). Unique (company, year, month, revision).

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| period_year | smallint(5) unsigned |  |  |
| period_month | tinyint(3) unsigned |  |  |
| revision | tinyint(3) unsigned |  |  |
| return_type | char(1) |  |  |
| trader_option | tinyint(1) |  |  |
| any_activity | tinyint(1) |  |  |
| submission_date | date | yes |  |
| refund_requested | tinyint(1) |  |  |
| status | varchar(10) |  |  |
| manual | longtext | yes |  |
| challans | longtext | yes |  |
| declaration | longtext | yes |  |
| notes | longtext | yes |  |
| vat_payable | decimal(16,2) |  |  |
| sd_payable | decimal(16,2) |  |  |
| created_by | bigint(20) unsigned | yes | users |
| submitted_by | bigint(20) unsigned | yes | users |
| submitted_at | timestamp | yes |  |

## vds_certificates

Mushak-6.6. `direction`: issued (to supplier, auto number) | received (from customer, their number). `status`: active | cancelled.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| branch_id | bigint(20) unsigned |  | branches |
| direction | varchar(10) |  |  |
| serial | int(10) unsigned |  |  |
| number | varchar(60) |  |  |
| date | date |  |  |
| party_id | bigint(20) unsigned |  | ledgers |
| total_vds | decimal(16,2) |  |  |
| status | varchar(12) |  |  |
| note | varchar(500) | yes |  |
| created_by | bigint(20) unsigned | yes | users |
| cancelled_by | bigint(20) unsigned | yes | users |

## vds_certificate_lines

One line per payment/receipt voucher on the certificate, with the bill, value, VAT and VDS amount.

| Column | Type | Null | References |
|---|---|---|---|
| vds_certificate_id | bigint(20) unsigned |  | vds_certificates |
| sl | int(10) unsigned |  |  |
| voucher_id | bigint(20) unsigned |  | vouchers |
| bill_id | bigint(20) unsigned | yes | vouchers |
| bill_no | varchar(60) | yes |  |
| bill_date | date | yes |  |
| bill_value | decimal(16,2) |  |  |
| bill_vat | decimal(16,2) |  |  |
| vds_amount | decimal(16,2) |  |  |

## vds_refunds

Excess VDS given back (`VR#serial/FY`). `direction` issued: we deducted too much from a supplier, the VDS is already deposited (TR-6); journal Dr VDS Payable, Cr Supplier; added to Mushak-9.1 note 32 of the refund month. received: a customer gives back what it deducted too much from us; journal Dr Customer, Cr VDS Receivable; added to note 27. `source_voucher_id` = the payment / receipt / journal that deducted the VDS; refunds never exceed its VDS. `voucher_id` = the journal; cancelling the refund cancels it.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| date | date |  |  |
| direction | varchar(10) |  |  |
| source_voucher_id | bigint(20) unsigned |  | vouchers |
| party_id | bigint(20) unsigned |  | ledgers |
| amount | decimal(16,2) |  |  |
| reason | varchar(300) |  |  |
| voucher_id | bigint(20) unsigned | yes | vouchers |
| status | varchar(10) |  |  |
| created_by | bigint(20) unsigned | yes | users |

## vouchers

Header of every voucher. `vtype`: SALES | PURCHASE | IMPORT | CREDIT_NOTE | DEBIT_NOTE | PAYMENT | RECEIPT | JOURNAL | CONTRA. `status`: draft | approved | cancelled. `supply_type`: local | export | deemed_export | import (a DEBIT_NOTE with `import` returns an import). `against_id`: bill a credit/debit note is issued against. `meta` (JSON): import LC/BE/release order/custom house etc., or cheque/VDS/treasury details. `number` like `SI#000001/26-27`.

| Column | Type | Null | References |
|---|---|---|---|
| company_id | bigint(20) unsigned |  | companies |
| branch_id | bigint(20) unsigned |  | branches |
| financial_year_id | bigint(20) unsigned |  | financial_years |
| location_id | bigint(20) unsigned | yes | locations |
| vtype | varchar(20) |  |  |
| is_pos | tinyint(1) |  |  |
| sdc_invoice_no | varchar(60) | yes |  |
| tendered | decimal(16,2) | yes |  |
| payment_mode | varchar(10) | yes |  |
| supply_type | varchar(15) |  |  |
| serial | int(10) unsigned |  |  |
| number | varchar(40) |  |  |
| date | date |  |  |
| issue_time | time | yes |  |
| party_id | bigint(20) unsigned | yes | ledgers |
| account_ledger_id | bigint(20) unsigned | yes | ledgers |
| duty_ledger_id | bigint(20) unsigned | yes | ledgers |
| party_name | varchar(200) | yes |  |
| party_address | varchar(300) | yes |  |
| party_bin | varchar(20) | yes |  |
| party_nid | varchar(30) | yes |  |
| against_id | bigint(20) unsigned | yes | vouchers |
| sales_order_id | bigint(20) unsigned | yes | sales_orders |
| price_level_id | bigint(20) unsigned | yes | price_levels |
| cost_centre_id | bigint(20) unsigned | yes | cost_centres |
| supplier_challan_no | varchar(60) | yes |  |
| supplier_challan_date | date | yes |  |
| vehicle_no | varchar(40) | yes |  |
| delivery_date | date | yes |  |
| destination | varchar(200) | yes |  |
| reference | varchar(100) | yes |  |
| reason | varchar(200) | yes |  |
| narration | text | yes |  |
| meta | longtext | yes |  |
| total_qty | decimal(16,3) |  |  |
| total_value | decimal(16,2) |  |  |
| total_sd | decimal(16,2) |  |  |
| total_vat | decimal(16,2) |  |  |
| total_rebate | decimal(16,2) |  |  |
| total_at | decimal(16,2) |  |  |
| total_ait | decimal(16,2) |  |  |
| total_rd | decimal(16,2) |  |  |
| total_cd | decimal(16,2) |  |  |
| total_amount | decimal(16,2) |  |  |
| less_amount | decimal(16,2) |  |  |
| add_amount | decimal(16,2) |  |  |
| net_amount | decimal(16,2) |  |  |
| status | varchar(20) |  |  |
| created_by | bigint(20) unsigned |  | users |
| approved_by | bigint(20) unsigned | yes | users |

## voucher_lines

Item lines of bill vouchers with all duty/tax maths. `stock_qty` is signed (+in / -out) and 0 when cancelled.

| Column | Type | Null | References |
|---|---|---|---|
| voucher_id | bigint(20) unsigned |  | vouchers |
| sl | int(10) unsigned |  |  |
| item_id | bigint(20) unsigned |  | items |
| batch_id | bigint(20) unsigned | yes | batches |
| description | varchar(300) | yes |  |
| qty | decimal(16,3) |  |  |
| rate | decimal(16,4) |  |  |
| amount | decimal(16,2) |  |  |
| discount_amount | decimal(16,2) |  |  |
| base_amount | decimal(16,2) |  |  |
| at_rate | decimal(6,2) |  |  |
| at_amount | decimal(16,2) |  |  |
| ait_rate | decimal(6,2) |  |  |
| ait_amount | decimal(16,2) |  |  |
| rd_rate | decimal(6,2) |  |  |
| rd_amount | decimal(16,2) |  |  |
| cd_rate | decimal(6,2) |  |  |
| cd_amount | decimal(16,2) |  |  |
| sd_rate | decimal(6,2) |  |  |
| sd_amount | decimal(16,2) |  |  |
| vat_rate | decimal(6,2) |  |  |
| vat_amount | decimal(16,2) |  |  |
| rebatable | tinyint(1) |  |  |
| rebate_amount | decimal(16,2) |  |  |
| net_amount | decimal(16,2) |  |  |
| stock_qty | decimal(16,3) |  |  |
