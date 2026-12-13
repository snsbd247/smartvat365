# Chat History (summary)

Summary of the requirement discussion between the owner and the AI assistant that built SmartVAT365. The owner wrote in Bangla; requests are given here in English. Credentials, personal contact details and the reference system's address are deliberately left out.

| # | Owner's request | What was done |
|---|---|---|
| 1 | Log in to the existing VAT software we use and build our own like it. | Owner logged in themselves; the assistant only read pages. |
| 2 | Check all the modules. | Every module mapped (`module-map` study notes). |
| 3 | Yes, start. | Study continued form by form. |
| 4 | Backend Laravel, frontend React JS, database MySQL; hosted on shared cPanel and on a local Windows 10 PC. | Stack fixed; API in web routes, PHP 8.2, XAMPP setup. |
| 5 | Check how every form is built - but do not input any data, it is live software. | All forms documented read-only; nothing saved or submitted there. Phase 1 and 2 built locally. |
| 6 | Full Mushak 9.1. | Complete VAT return (notes 1-68) built and tested. |
| 7 | The whole software language must be English; no Bangla anywhere. | All Bangla removed from UI and prints. |
| 8 | Import and Payment. | Import Purchase + Payment/Receipt/Journal/Contra built and tested. |
| 9 | VDS and TR-6. | VDS Register, Mushak-6.6, T.R. Form 6 and 9.1 integration built and tested. |
| 10 | Party Outstanding. | Receivable/payable ageing report built. |
| 11 | Push the work so far to GitHub with 8 markdown files (development_history, database_schema, database_architecture, chat_history, UI, README, CLAUDE, CHANGELOG). | This commit. |

## Standing instructions from the owner
- Never enter, save or submit anything in the live reference system.
- The product is SmartVAT365; do not copy the reference system's name, logo or design, or its clients' data.
- Software UI and prints in English only; conversation stays in Bangla.
- Must install on shared cPanel and on Windows 10.
