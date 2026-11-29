# Production readiness and known limitations

The current implementation targets a local client demonstration and staging evaluation. It includes real D1 posting, inventory and accounting state. Before handling real customer records, complete the checks below.

## Business and accounting decisions

- Have the accountant approve the GST configuration, CGST/SGST split and rounding, invoice content and numbering, treatment of exchange acquisitions, input credit, and reversal documents. The current HSN and GST defaults are demonstration values. E-invoicing, e-way bills, filing integrations and credit-note sequences are outside the implementation.
- Confirm opening balances, stock costs and units against signed statements. Opening balances require explicit posting. The application does not import the owner's real books.
- Confirm cash and bank controls, cheque clearing and reconciliation. Cash, bank, UPI and card are separate accounts. Multiple named bank accounts, gateway integrations, and automatic reconciliation still need implementation.
- Monetary and metal obligations are separate ledgers. Party statements display both directions for each unit. Metal obligations carry a weighted agreed value by party, metal and direction. Add invoice-by-invoice settlement allocation if the business needs it.
- Finished purchases support up to ten identical pieces per posting, and a POS invoice is capped at forty pieces. Supplier invoices with multiple heterogeneous lines should be split for the demo. Multi-line procurement, purchase counterparty credit notes, and per-line GST categories need production expansion.
- Customer orders support cash and fine-metal advances, design photographs, rate terms and conversion to a sale. Pledged metal remains in a separate lot until application or return. Earmarking specific finished items to an order needs a dedicated workflow.
- Manufacturing reconciliation tracks issued weight, output, unused return, approved wastage, labour and remaining metal. Jobs use one initial issue and support multiple receipts. Material top-ups, subcontractor transfer, repair and customer-owned metal work orders need dedicated flows.
- Stock adjustments support reservation/repair/returned status, raw stock counts and conversion to scrap. A complete sale-return and refund workflow, location-level reservations and barcode label printing remain out of scope.
- Inventory reports use current physical positions. Historical inventory-aging and as-of-date lot valuation need dedicated queries. The interactive view pages over bounded query results, currently 500 transactions, 1,000 jewellery items, and 2,000 recent book or metal movement rows. Add cursor-based server paging and unbounded streamed exports before high-volume use.

## Infrastructure and security

- Use separate Cloudflare D1 and R2 resources, owners, and credentials for each environment. Confirm HTTPS, cookie behavior, date/time, grants and scheduled backup execution in staging.
- The owner account is bootstrapped from Worker secrets using SHA-256 PBKDF2 stages within Workers Web Crypto limits. Set a strong deployment password. Establish an out-of-band credential recovery and rotation process and evaluate MFA before production.
- Configure R2 access and retention. JSON backups contain business records and photo references. A disaster-recovery run also needs an independent backup of the R2 photo objects. The restore screen validates downloaded snapshots already stored in the same environment. External-file import, encryption key management and off-site archival are future work.
- Restore creates a pre-restore snapshot and replaces the business records in one D1 batch. Restore detects edits after the pre-restore backup and asks for a retry. Schedule production restores in a maintenance window. Test backup and recovery with representative volume, including D1 query and maximum binding limits.
- Plan incident monitoring, restricted log retention, support ownership, and an operational change and migration review. Load-test concurrent sales, larger batches and queries against the intended Cloudflare plan.
- Print layout supports A4 and 80 mm compact views through browser printing and save-as-PDF. Validate the actual receipt printer, fonts, paper sizing and legal document retention.
- PWA installation uses the browser. Posting requires connectivity. Validate installation and print behavior on the owner’s Android, iPhone and desktop devices before rollout.
