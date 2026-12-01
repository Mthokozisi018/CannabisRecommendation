# GreenChoice database reconciliation and stabilisation — 30 November 2026

**1 December update:** The owner lifted the suspension and accepted deployment without a verified backup. The 30 November blocker verdict and baseline below describe the earlier state; use the current production migration history and post-migration reconciliation for release decisions.

**Release status update:** The owner suspended all production database and deployment activity on 30 November 2026. The earlier conditional release authorization no longer applies. See [production-release-suspension-and-resumption-2026-11-30.md](production-release-suspension-and-resumption-2026-11-30.md) for the current stop conditions and resumption gates.

## Verdict and scope

**Not ready for a production database mutation or application promotion.** This report records read-only production catalog and data measurements, the complete version discrepancy, and the upgrade gates. No production SQL, migration-history repair, data update, or deployment was performed. The last tested application commit is `0ced2e8cdea27f49c7641326bac1cd5b6ce08d9c`; production Vercel deployment `dpl_6bER7EzFu1Bdum4ZzpWMzXVTaRof` runs `0524be2a7421e7019340c3429009c282e430f683`.

Production Supabase is `nfrvbnthsmlyqzmvqylh`; staging is `jezbvjepxosphdrykrcg`. The repository contains 118 migration files; production records 91 versions. There are 31 local-only and 4 production-only versions. Staging records 117 versions and is not an authoritative rehearsal of the production upgrade.

There is also a same-version name mismatch at `20260913155800`: the local no-op reconciliation marker is named `remote_pos_payment_alternate`, while production records `pos_payment_and_customer_search`. The marker documents the overlapping POS changes but does not reproduce that production SQL; retain this discrepancy in the convergence plan.

## Actual production catalog

Read-only catalog measurements: 77 public/private tables (73 public, 4 private), 812 columns, 77 primary keys, 160 foreign keys, 42 unique constraints, 187 check constraints, 230 indexes, 105 functions, 177 user triggers, 793 policies, 1 sequence, and no views or materialized views. All 77 public/private tables have RLS enabled. Installed extensions include `pg_trgm`, `pgcrypto`, `postgis`, `pg_cron`, `pg_stat_statements`, `supabase_vault`, `uuid-ossp`, and `plpgsql`. These counts do not prove that each policy or function authorizes the right roles.

Production does not contain `stock_lots`, `stock_allocations`, `stock_take_entries`, `stock_transfer_requests`, or the Customer Share function. All principal objects introduced by the local-only lot, count-history, supplier-dashboard, packaging-conversion, and replay migrations are absent. The four POS customer-search indexes from local-only version `20261114111500` already exist.

Supabase advisors returned 3 security notices (2 warnings), 5 performance notices (3 warnings), and no health notices. The security warnings include executable SECURITY DEFINER functions and leaked-password protection; individual notices require review before security sign-off. The performance notices include foreign-key, RLS, policy, and index findings. No new object was created during this assessment.

## Production business baseline

The read-only measurements below are a point-in-time assessment, **not** the controlled pre-migration snapshot. Repeat them in a coordinated write window immediately before an upgrade and compare at store, product, supplier, and transaction scopes.

| Measurement | Production value |
| --- | ---: |
| Stores / franchises | 13 / 2 |
| Products / inventory rows | 509 / 509 |
| Available inventory units / reserved units | 14,750 / 3 |
| Nonzero inventory rows eligible for legacy opening lots | 487 |
| POS sales / sale items | 4,364 / 8,780 |
| Suppliers / supply deliveries / delivery items | 5 / 13 / 13 |
| Inventory movements / online orders / POS customers | 362 / 3 / 256 |
| Fractional available or reserved stock rows | 0 |
| Fractional receipt quantity rows | 0 |
| Negative stock or reservations; reservations exceeding available stock | 0 |
| Pending order item units / recorded reserved units | 3 / 3 |
| Pending store-product reservations exceeding recorded reserved stock | 0 |

Production `inventory_stock.current_quantity` is available stock and `reserved_quantity` is held separately: the current reservation path subtracts from available when reserving and returns it on release. The proposed legacy lot opening state should therefore use `floor_quantity = current_quantity` and `reserved_quantity = reserved_quantity`, yielding 14,753 combined physical units. The present migration follows this convention. It assigns no supplier to opening stock; this is appropriate when remaining historic receipt provenance cannot be proven.

## Complete migration reconciliation matrix

“Absent” below means the defining table or function was checked in the production catalog and was missing. For function-only follow-ups, the prerequisite base function is also absent. A recorded production version is evidence of execution, but a fresh-install equivalent and data-level effect must still be verified.

| Version | Description | Local status | Production status | Actual schema status | Required action |
| --- | --- | --- | --- | --- | --- |
| 20261113072051 | Supplier receipt reuse | File present | Version absent | Exact SQL matches production 20261113080232 after whitespace normalization; function exists | Treat as applied under a different version; reconcile history only after isolated verification |
| 20261113080232 | Supplier receipt reuse | File absent | Recorded | Function exists; statement stored in production history | Preserve production version and its SQL; avoid double execution |
| 20261114073608 | Lot and allocation architecture | File present | Absent | Lots, allocations, events, consignment payments absent | Rehearse transactional, reconciled opening-lot backfill |
| 20261114111500 | POS customer-search indexes | File present | Absent | All four target indexes exist | Determine earlier creating version; avoid redundant builds; reconcile version with evidence |
| 20261116154213 | Permanent demo access | File absent | Recorded | Demo account table, access function, and demo policies exist | Preserve protected SQL and account data; create a sanitized reproducible fresh-install equivalent |
| 20261116154427 | Demo franchise RLS lookup | File absent | Recorded | Private franchise lookup function exists | Preserve and verify role-specific behavior |
| 20261116155816 | Demo franchise supply fixtures | File absent | Recorded | Four target Master Supply tables exist; fixture rows not independently verified | Recover fixture identifiers in protected evidence; do not replay data blindly |
| 20261125151609 | Decimal Flower packaging | File present | Absent | Package-size column and dependent lot RPC absent | Apply only after lot base; verify quantity and cost precision |
| 20261126091628 | Stock-taking history | File present | Absent | Session and entry tables absent | Rehearse immutable history and legacy audit backfill |
| 20261126091907 | History search fix | File present | Absent | Base search function absent | Apply after history base |
| 20261126092035 | Historical product snapshot | File present | Absent | Entry table absent | Apply after history base; retain deleted-product snapshots |
| 20261126092606 | History read security | File present | Absent | Read functions absent | Apply after history RPCs; test RLS |
| 20261126094534 | Supplier financial dashboard ledger | File present | Absent | Liability and payment-allocation tables absent | Rehearse liability and payment conservation |
| 20261126094543 | Supplier dashboard queries | File present | Absent | Directory, overview and tab RPCs absent | Apply after supplier ledger |
| 20261126094738 | Supplier reporting | File present | Absent | Reporting RPCs absent | Apply after dashboard queries |
| 20261126095346 | Supplier profile type | File present | Absent | RPC absent | Apply after reporting |
| 20261126100137 | Supplier search indexes/report fix | File present | Absent | Target reporting RPC absent; index effects need comparison | Review index duplication before applying |
| 20261126100245 | Supplier read security | File present | Absent | Target RPCs absent | Apply and test cross-store access |
| 20261126152120 | Supplier filter/reversal fix | File present | Absent | Target RPCs absent | Apply after reporting and reversal ledger |
| 20261126153309 | Void liability adjustment | File present | Absent | Refund adjustment RPC absent | Rehearse void and partial-return balances |
| 20261126153447 | Legacy payment RPC compatibility | File present | Absent | Payment RPC absent | Preserve old app compatibility during rollout |
| 20261126153731 | Unclassified supplier type | File present | Absent | Target RPCs absent | Apply after supplier directory |
| 20261126165309 | Per-sale supplier payments | File present | Absent | Payment-link RPC absent | Rehearse partial and duplicate payments |
| 20261127104841 | Supplier identity preservation | File present | Absent | Identity table and deletion RPC absent | Preserve supplier attribution after deletion |
| 20261127113823 | Supply overview | File present | Absent | Overview RPC absent | Apply after supplier structures |
| 20261127120554 | Supply overview year filter | File present | Absent | Overview RPC absent | Apply after overview base |
| 20261127121429 | Packaged name encoding fix | File present | Absent | Batch receipt RPC absent | Apply after lot receipt; audit product rename effects |
| 20261127131110 | History navigation facets | File present | Absent | Entry table and search RPC absent | Rehearse metadata backfill and trigger handling |
| 20261127133931 | Packaging conversion | File present | Absent | Conversion table and RPC absent | Rehearse cost and lot provenance conservation |
| 20261127134500 | Packaging conversion correction | File present | Absent | Conversion RPC absent | Apply after conversion base |
| 20261127135000 | Lot cent-cost correction | File present | Absent | Conversion RPC absent | Reconcile exact cost cents |
| 20261127135500 | Split-cost repackaging | File present | Absent | Conversion RPC absent | Reconcile sibling lots and costs |
| 20261130123039 | Transfer replay ledger | File present | Absent | Request table and new RPC absent | Apply after lot base; multi-session replay tests |
| 20261130154732 | History image/facet preview | File present | Absent | History search RPC absent | Apply after history facets |
| 20261130155336 | Customer Share | File present | Absent | Supplier allocation RPC absent | Apply after allocations; test supplier isolation and returns |

The supplier receipt statements are equal after whitespace normalization (4,742 characters each). The production-only statement lengths are 14,516, 856, and 2,384 characters for the three demo versions; SQL is available in production migration history. It is intentionally not copied into this report because demo account material is embedded in those statements. No migration-history row has been inserted, deleted, renamed, or marked applied during this investigation.

## Intended architecture and historical limits

Keep `inventory_stock` as the existing available-stock aggregate while the lot ledger carries supplier, receipt, cost, Bank, Floor and reserved provenance. New receipts must produce supplier-specific lots; sale and order movements must allocate from the actual lots consumed. Existing 4,364 sales predate allocations. Product identity or a receipt list alone cannot prove which historic lot supplied a sale. Leave those sales unattributed unless a reliable transaction-level source is found. Customer Share must therefore exclude fabricated historical supplier links.

The 487 opening lots should be identified as legacy/unattributed. The current pending migration creates them with `supplier_id = null`, preserving quantities and avoiding fictional liabilities. Rehearsal must verify one opening lot per eligible inventory row, uniqueness and safe retry, no unexplained quantity change, the three reservations, subsequent receipt attribution, FIFO allocation, and exact decimal supplier costs. Existing receipt records should be assessed individually before assigning provenance to any remaining opening stock.

Supplier financial reconciliation must compare sold consignment allocations, refunds/voids, liability adjustments, payments and per-sale allocations at supplier and store scope. No financial reconciliation was performed against a current migrated production clone; no supplier balance is certified by this report.

## Backup, rehearsal and recovery

The 25 October backup and isolated restore are historical evidence only. A protected, user-only directory for a new export was prepared outside the repository. The explicit production `supabase db dump` attempt failed before output because Docker Desktop is unavailable on this machine. Its zero-byte output was removed. A read-only `supabase backups list --remote=nfrvbnthsmlyqzmvqylh` returned `pitr_enabled: false` and an empty physical-backup list.

**Docker-free follow-up:** PostgreSQL 17.12 client and server tools were installed in an isolated Ubuntu WSL environment. The Supabase CLI supplied a temporary database login in a restricted private connection plan, and native `pg_dump` was attempted without printing credentials. PostgreSQL denied that login access to the `auth` schema and protected `public.staff_profiles` table. Failed dump artifacts were removed; no partial archive is considered a backup. The remaining dependency is an approved production database credential or full-backup role with access to Auth and protected business tables. It must be supplied through a secure channel. A fresh complete export, Storage-object backup and isolated restore are still required. Production has **no verified current recovery point**.

Supabase's [database backup guidance](https://supabase.com/docs/guides/platform/backups) recommends manual CLI or `pg_dump` exports when downloadable backups are unavailable, and the [PostgreSQL 17 documentation](https://www.postgresql.org/docs/17/app-pgdump.html) documents native logical dumps. The tooling path is available; the current temporary database role is not privileged enough for the required complete export.

Recovery gate: obtain a current database, Auth, migration-history and Storage-object backup; verify hashes and restore it to an isolated target with outbound email, webhooks and payment actions disabled. Confirm schema, business counts and object bytes. Preserve the pre-upgrade Vercel deployment and record a forward-fix strategy. Do not restore an old snapshot over live sales.

The complete upgrade and fresh-install reconstruction were not run. An isolated PostgreSQL 17 synthetic fixture did execute the transfer migration with independent client sessions: duplicate simultaneous requests returned one movement, and competing transfers serialized with one accepted and one insufficient-stock rejection. Bank/Floor finished at 1/9, combined stock remained 10, and movement and request ledgers each contained 2 rows. This is stronger than the single-connection PGlite replay test, but does not cover production-shaped data or POS competition. The current production-shaped migration rehearsal, business-day simulation, role isolation tests, query benchmarks, post-migration reconciliation and production migration execution remain **not verified**.

## Git and development standards

`codex/preproduction-remediation-20261130` and `origin/main` have different root commits and no merge base. The active production deployment commit `0524be2a7421e7019340c3429009c282e430f683` is an ancestor of `origin/main` but has no merge base with the tested candidate. This is a real repository-history split, not a shallow-clone artifact shown by the available refs. An ordinary merge or force push is unsafe. Compare and integrate trees in a reviewed release branch, preserving production-only demo behavior. The application candidate is committed, while unrelated untracked local files remain outside the candidate.

The current migration validator checks filename format, unique local timestamps and selected function security contracts. It does not compare a target database's migration history or actual catalog, reconstruct a fresh database, or rehearse an upgrade. Permanent CI gates must add version-drift comparison, fresh reconstruction, upgrade from a protected sanitized baseline, RLS/role probes, inventory and financial invariant tests, and release-to-migration traceability.

`npm run validate:migration-history -- <exported-history.json>` is now a read-only gate that compares a Supabase migration-history export with local filenames. It fails on local-only, remote-only, same-version rename, or duplicate versions and reports same-name/different-version conflicts. It deliberately does not mark migrations applied or assert SQL equivalence; the catalog and content review above remain necessary. Against the current production history it fails as expected, reporting the 31/4 discrepancy and the POS marker name mismatch.

Local quality checks after adding this gate: 167 Vitest files and 922 tests passed, typecheck passed, lint passed with one pre-existing navigation warning, and the 118-file migration validator passed. An optimized staging build of the preceding application candidate also passed. These are source and synthetic checks, not proof of a safe production data migration.

## Next execution order

1. Provision a supported backup and isolated restore environment; complete a current backup and restore verification.
2. Recover the production-only demo SQL securely, verify its data-level effects, and design a sanitized fresh-install equivalent. Resolve the two supplier-receipt version records without duplicate execution.
3. Rehearse all required forward migrations in order on the current production-shaped isolated copy. Capture exact store/product/supplier reconciliation before and after, including the 487 legacy lots and three reservations.
4. Run multi-session checkout, transfer, count, receipt, refund and payment contention and authenticated cross-tenant tests. Run the complete synthetic business-day flow and query benchmarks.
5. Only after zero unexplained differences and a verified recovery path, execute a controlled production upgrade. Verify every committed migration and its catalog and business effects before application promotion.

**Final database readiness verdict: BLOCKED by missing full-backup database access and an unrehearsed production upgrade.** Native PostgreSQL tooling is available locally; a complete backup and isolated restore can resume once the approved credential is available. This is not a statement that existing production records are corrupt; the measured stock invariants above passed. Production remains unchanged.
