# GreenChoice pre-production remediation — 30 November 2026

## Verdict

**Not ready for production.** The local release candidate passes its source quality and unit/security suite, but the database migration history on the isolated staging project diverges from the repository. A production-shaped migration rehearsal, authenticated business-day simulation, multi-session concurrency and financial reconciliation have therefore not been completed. No production deployment, database write or merge was performed.

## Candidate and scope

- Branch: `codex/preproduction-remediation-20261130`, branched from `82067d5` while preserving the inherited working tree.
- Application candidate source commit: `31678aa9161ec8325089ab481f868237851da9f1` (164 changed files), followed by clean-checkout test portability fix `9d03de53ef085539093a7d534390be036dc7dcc2` and framework update `5525395d0ca983eab8d743434e53e3aeb7161987`. The current branch and production `main` at `0524be2` have no merge base; a production delta cannot be inferred by ordinary ancestry. A separate integration review is required before any merge.
- The intended source set includes the manager inventory, supplier, POS, customer and franchise changes already in the working tree, their tests, 29 prior pending migrations and the new transfer migration. Generated `artifacts/`, local environment files, build output and test output are excluded.
- No staging write was made. The explicit staging Supabase project reference is `jezbvjepxosphdrykrcg`; production is `nfrvbnthsmlyqzmvqylh`. The environment guard reported isolation and destructive operations disabled. Always select the staging reference explicitly; the Supabase CLI's linked project is production.
- A detached worktree at `31678aa` had a clean Git status and `npm ci` installed 700 packages from the committed lockfile (exit 0, approximately six minutes). npm reported 15 moderate dependency advisories; no high or critical advisory was reported by that install summary. Its first full test run had 900 passed and one failed: a source-text security assertion expected LF while Git checked out SQL with CRLF on Windows. The test reader now normalises line endings without changing the content assertion in `9d03de5`. At that commit the clean-checkout full rerun passed 901/901 in 200.29 seconds, with zero timeouts.
- A copy of the ignored `.env.staging.local` was used only in the detached verification worktree for `build:staging`. Automated deletion of that specific copy was rejected by the command safety policy. It is not tracked or committed; remove it manually from `greenchoice-rc-verify-20261130` when verification is no longer needed.

The exact file manifest is `git show --name-status --format=fuller 31678aa`. Key remediation files are `components/manager/StockTransferDialog.tsx`, `app/dashboard/manager/inventory/stock-actions.ts`, `supabase/migrations/20261130123039_idempotent_stock_transfers.sql`, `tests/integration/stock-transfer-idempotency.test.ts`, `tests/unit/stock-transfer-dialog.test.tsx`, `app/dashboard/manager/suppliers/actions.ts`, `components/manager/SupplierManagement.tsx`, `eslint.config.mjs`, `.gitignore`, `tests/local/{pos-browser,supplier-history-browser,manager-supply-browser}.mjs`, and `tests/security/franchise-overview-loader.test.ts`. The commit also contains the inherited uncommitted inventory, supplier, POS, customer and franchise source/tests/migrations required by this candidate.

## Original findings and corrections

| ID | Root cause and correction | Evidence | Status |
| --- | --- | --- | --- |
| GC-01, high | Bank/Floor transfer RPC accepted no operation ID. `20261130123039_idempotent_stock_transfers.sql` replaces the four-argument RPC with a five-argument RPC and a `(store_id, request_id)` ledger. The server validates a UUID and the dialog retains one ID for a logical submission across retries and tab refresh. The RPC uses an advisory transaction lock, inventory and lot row locks, rejects changed replay parameters, and writes the lot events, one movement, one audit entry and request record in one transaction. | PGlite integration tests cover identical and changed replays, simultaneous calls on one connection, cross-store and manager checks, insufficient stock and audit-write rollback. Dialog tests cover rapid clicks, interrupted response and remount. The migrated PostgreSQL/Supabase multi-session check remains open. | Implemented locally; database deployment verification open. |
| GC-02, high | The prior candidate consisted of modified and untracked source outside Git. A dedicated branch was created, required source/migrations/tests committed, and generated files/secrets excluded. | Application commit `5525395` has a clean detached checkout with `npm ci`, 901/901 tests, lint, typecheck, migration validation, secret scan and staging build passing. The unrelated production history remains disconnected and needs separate review. | Reproducible application commit; production integration open. |
| GC-03, medium | ESLint scanned generated `artifacts/**/browser.js` bundles. `eslint.config.mjs` now ignores `artifacts/**`; `.gitignore` excludes the generated directory. | `npm run lint`: exit 0, zero errors and one source warning in `components/customer/CustomerCheckout.tsx`. | Resolved. |
| GC-04, medium | POS and supplier local browser mocks lacked current imports/exports; supplier scripts needed the `tsx` loader and favicon handling. The three harnesses now supply current synthetic mocks and assert current registration and supplier flows. | POS, supplier history and manager supply browser results below. | Repaired locally. |
| GC-05, medium | The franchise loader test dynamically imported a large module inside the 30-second timed test body. Under full-suite worker load the cold import consumed that budget. Imports were moved to module setup; test assertions and timeout were unchanged. | Three isolated file runs passed 8/8; test body durations were 68, 39 and 39 ms. Full 165-file suite passed 901/901 in 101.50 seconds with no timeout. | Resolved locally. |

The earlier request to remove seven KPI cards from Stock Taking History is reflected in `StockTakeHistoryPage.tsx`: the history screen starts with navigation, filters and the records table; the summary is retained only for pagination.

### Framework security update identified during clean checkout

The clean checkout's first `build:staging` reached page optimization but exited on a Next.js security advisory for pinned `16.4.3`. Repeating the command completed the build with a vulnerability warning. The [official 16.4.5 release](https://github.com/vercel/next.js/releases/tag/v16.4.5) lists seven security fixes, and [16.4.6](https://github.com/vercel/next.js/releases/tag/v16.4.6) is the subsequent stable backport. Commit `5525395` pins `next` and `eslint-config-next` to `16.4.6`. A production dependency audit after the update reported 8 moderate, 0 high and 0 critical advisories. A fresh `npm ci --no-audit --no-fund` from that commit installed 700 packages in four minutes, its clean-checkout `build:staging` passed without the earlier vulnerability warning, and its full regression suite passed 901/901 in 241.48 seconds.

### Other mutation replay review

- POS checkout already takes a checkout ID and database advisory lock; the existing unit/security tests passed. Its actual cross-session behavior remains unverified.
- Batch Add Stock, stock taking and the newer supplier payment modal already send request IDs. Their database functions enforce replay control. The legacy `recordConsignmentPaymentAction` generated a fresh ID per call; it now requires the caller's stable ID and its dialog reuses that ID after an interrupted response or refresh.
- The legacy Add Stock action remains a fallback when lot architecture is unavailable and calls an older receipt RPC without an operation ID. Production release requires migration to the lot architecture and validation that this fallback cannot handle live receipts, or an idempotent replacement. Order fulfillment and inventory adjustment concurrency need migrated database verification.

## Verification ledger

| Gate | Result | Limit |
| --- | --- | --- |
| Full Vitest | Development tree: 165 files, 901 passed in 101.50 seconds. Clean checkout at `31678aa`: 900 passed, 1 CRLF-sensitive test failed; corrected at `9d03de5`, clean rerun: 901 passed in 200.29 seconds. Patched clean checkout at `5525395`: 165 files, 901 passed, 0 failed, 0 skipped, 0 timed out in 241.48 seconds. | Synthetic/mocked application and PGlite database tests, not a migrated Supabase database. |
| Transfer focus | 3 files, 17 passed; 14.81 seconds. | PGlite simultaneous calls share one connection, so not independent database sessions. |
| Lint | Passed in development and patched clean checkout, 0 errors, 1 warning. | The warning is unrelated internal navigation in CustomerCheckout. |
| Typecheck | Passed in development and patched clean checkout. | Static check. |
| Migration validator and secret scan | Patched clean checkout passed: 116 forward migrations and 1,020 tracked/pending files scanned. | Migration validator does not execute SQL. |
| Browser harnesses | Patched clean checkout: POS passed desktop/mobile workflows; supplier history passed four widths plus pagination; manager supply passed three widths. | Synthetic UI fixtures only. POS search fixture measured 370 ms desktop and 135 ms mobile under the final parallel run. |
| Staging build | Development tree passed on Next.js 16.4.3. Clean checkout at `9d03de5` passed only on retry after a security warning. Clean checkout at patched `5525395` passed without that warning. | Build does not prove runtime behavior. |
| Main Playwright E2E | Staging command: 3 passed, 7 skipped, 0 failed in 13.1 seconds. | Missing dedicated staging identities and migrated fixture. The config reuses an existing server on port 3001, so these three cases are not proof of runtime behavior on the patched clean checkout. |
| Authenticated business day, 1/5/10/25/50 load, financial reconciliation | Not executed. | No migration-matched isolated database with synthetic accounts. |

For the final executed case-based suites, **904 passed, 0 failed, 7 skipped, 0 timed out** (901 Vitest plus 3 Playwright passes and 7 Playwright skips). The separate browser harness scripts all exited successfully; their UI assertions are not added to this case count. The first clean-checkout run's one CRLF-sensitive failure is retained above as a resolved historical result, not hidden in the final count.

### Seven originally skipped E2E cases

The admin-manager creation and franchise administration specs require explicit fixture opt-ins. Two local authentication cases require manager/receptionist credentials; manager onboarding needs synthetic temporary/new credentials; manager sales and receptionist account creation need manager credentials. The functionality still exists, but the required isolated accounts and migrated fixture have not been provisioned. These seven cases remain release gates, not waived tests. Any applicable skip after fixture provisioning requires a specific decision and replacement coverage.

## Migration rehearsal and staging blocker

Read-only `supabase migration list --remote=jezbvjepxosphdrykrcg` found **82 versions matched, 34 local-only and 33 staging-only**. The remote-only versions overlap the inventory and supplier migration period. Applying local migrations to that database without reconciling the histories could collide with existing schema or data. The CLI is linked to the production project, so an implicit remote command is unsafe. No migration was pushed to either remote. The transfer SQL was exercised against a synthetic PGlite schema, which does not validate full PostgreSQL extensions, trigger interactions, RLS behavior or the production schema upgrade path.

Next staging gate: export a schema-only snapshot and migration history from a production-shaped authorised fixture; recover the missing migration sources and reconcile their order with the repository; create a fresh isolated project or local PostgreSQL/Supabase instance; apply the complete ordered migrations twice from a clean fixture; compare inventory totals, supplier obligations, billing records and permissions before and after. Only then provision synthetic actors and perform live business, concurrency and load runs.

## Reconciliation, performance and security

- The PGlite transfer fixture confirms combined Bank + Floor quantity is unchanged, the moved quantity retains supplier, unit cost and acquisition type, and a successful key yields one movement plus one audit entry. An injected audit failure rolls back the whole transfer. Real migrated stock, sales and consignment ledgers were not reconciled.
- The original audit measured only unauthenticated local development navigation, not production latency. The repaired POS synthetic search took 61/37 ms desktop/mobile in a focused run, 141/95 ms in the development-tree parallel run, and 370/135 ms in the patched clean-checkout parallel run. These fixture timings vary with machine load and are not application response-time results. No representative before/after p50 or p95, error rate, contention or resource-utilisation data are available at 1, 5, 10, 25 or 50 users.
- Source checks and existing security tests cover manager/store guard paths. The new transfer ledger has RLS, manager/current-store read policy, and a security-definer RPC that independently checks `auth.uid`, active manager and assigned store. Cross-store and unauthorised calls were rejected in the synthetic fixture. Direct authenticated endpoint and cross-tenant RLS probes against migrated staging are still required. The prior audit's secret scan and dependency audit are not a substitute for these probes.

## Backup and recovery plan

Before any future staging or production migration, capture a verified database backup and schema-only dump, record the exact migration version list, confirm restore permissions, and rehearse restoring into a separate project. Freeze application writes during any inventory backfill or financial conversion that cannot safely run alongside sales. The transfer migration creates a ledger and replaces an RPC; its safe forward recovery is to fix defects in a new migration while preserving movement/audit history. Do not delete the ledger or reverse already committed transfers to roll back application code. For an unrecoverable schema/data mismatch, restore the pre-migration backup to an isolated environment, reconcile stock/supplier totals, then follow the approved operational recovery procedure. None of these restore steps has yet been rehearsed.

## Remaining release gates

1. Reconcile the divergent staging migration history and rehearse the full migration set on a production-shaped isolated fixture twice.
2. Provision synthetic users for all roles and stores; run the seven E2E cases and complete the 20-step authenticated business-day flow.
3. Run real multi-session transfer/sale/count/payment/receipt concurrency and reconcile inventory, sales and supplier liabilities with zero unexplained differences.
4. Run direct unauthorised and cross-store security probes, representative 1/5/10/25/50-user load tests, and document p50/p95 against the requested thresholds.
5. Review the disconnected branch against production `0524be2`, finish clean-checkout verification of application commit `5525395`, and perform a reviewed integration. No production merge or deployment is authorised by this report.

**Final verdict: NOT READY FOR PRODUCTION.**
