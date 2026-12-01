# GreenChoice pre-production audit — 30 November 2026

## Verdict

**Not ready for production.** This is an evidence-based release gate, not a claim that every untested feature is broken. The current release candidate is not reproducible from one Git revision, a Bank & Floor transfer has no server-side replay protection, the normal lint gate fails, and the authenticated, concurrent business-day workflow and pending database migrations have not been exercised against an isolated migrated database. No production deployment, database write, or merge was performed during this audit.

## Scope and environment

- Application: `greenchoice-workstation`, Next.js 16.4.3, Node 24.14.0, local Windows development server on `127.0.0.1:3001`.
- Checked-out branch: `feat/customer-store-info-source-of-truth`, HEAD `82067d5` (25 October 2026), with substantial uncommitted and untracked work. The local and staging environment verification scripts both passed and identified an isolated staging Supabase project with destructive operations disabled.
- Vercel's latest listed ready production deployment was `dpl_6bER7EzFu1Bdum4ZzpWMzXVTaRof`, sourced from `main` commit `0524be2` (28 November 2026). A read-only `git fetch origin main` obtained that commit. `HEAD` and `origin/main` have no merge base. A direct tree comparison spans 728 files and is not a reliable chronological change list.
- The most material changes visible in the working tree and tree comparison cover stock lots and packaging, physical counts and history, Bank & Floor transfers, Add Stock, suppliers and consignment payments, POS and customer search, franchise dashboards and supply, customer ordering, billing, demo access, and authentication. There are **29 untracked migration files** and 59 modified tracked files. A release manifest and frozen candidate commit are needed before a definitive production delta can be signed off.
- Tests used synthetic fixtures or the guarded staging configuration. Existing local dev server process was launched through `scripts/run-with-local-env.mjs`. No production records were inspected or changed.

## Test summary

| Check | Result | Limit |
| --- | --- | --- |
| Full Vitest run | 892 passed, 1 timed out, 164 files, 893 cases | The timed-out security test passed when its file was rerun alone (8/8). |
| New stock count rapid-click regression | 4/4 in the focused file | One new test; verifies the client submits once during an in-flight request. |
| Main Playwright E2E | 3 passed, 7 skipped | Public and unauthenticated routes only; staging user credentials and explicit fixture opt-ins absent. |
| Isolated franchise browser suite | 29 passed | Synthetic UI fixture, not a live database or authenticated ERP flow. |
| Additional local browser harnesses | 0 passed, 4 attempts failed before interaction | POS bundling and supplier fixture/module resolution errors; see GC-04. |
| Staging production build | Passed | Build completion does not verify runtime operations. |
| Typecheck | Passed | `npm run typecheck`. |
| Migration validator | Passed | Validated 115 forward migration files; did not apply them to a database. |
| Secret scanner | Passed | Checked 1,065 tracked and pending files. |
| Dependency audit | 0 high, 0 critical, 9 moderate | `npm audit --omit=dev --audit-level=high`; moderate advisories require triage. |
| Full lint | Failed: 42 errors, 3,583 warnings | All 42 errors are in three generated `artifacts/**/browser.js` files. |

Across the executed Vitest and Playwright runs there were **944 case executions: 936 passed, 1 failed by timeout, 7 skipped**. This count includes the isolated rerun and focused test rerun. Four failed local harness launches and the failed lint check are reported separately. One regression test was added to `tests/unit/stock-take-count-form.test.tsx`. No statement or branch coverage percentage was measured; test counts must not be interpreted as code coverage.

### Functional evidence and gaps

Existing automated tests exercised validation, stock count UI, stock history UI and export, Add Stock form and product creation, supplier report logic, payment UI and database contract mocks, POS checkout actions, role/security rules, billing, and franchise reporting. The focused stock count test confirms rapid repeat clicks call the action once while pending. Static review found manager authorization and origin checks in stock actions and manager/store checks in the count and transfer RPCs. The stock count RPC has a unique `(store_id, request_id)` session constraint and an advisory lock.

The following required outcomes remain **unverified end to end**: real manager and two-receptionist sign-in; stock receipt from multiple suppliers; consignment and direct purchase reconciliation; concurrent sale versus transfer; partial/full supplier payment against real allocations; customer registration and search; cash/card/split checkout and receipt; historical count integrity on a migrated database; demo/ordinary account billing isolation; and a complete opening-stock-to-closing-stock, sales, and liability reconciliation. The three SQL integration fixtures under `tests/integration/` were reviewed but not executed: a database SQL runner and a migration-matched isolated fixture were not available. They contain rollback-oriented stock, history, and payment checks, but their existence is not execution evidence.

The 29-test franchise browser harness did cover responsive layout and loading/error behavior with synthetic data. Login at widths 390, 768, and 1440 pixels produced no page errors or horizontal overflow. No authenticated responsive inventory, supplier, or POS screen was reached.

## Findings

### GC-01 — Bank & Floor transfer can be replayed — P1 High

- **Affected feature:** Bank & Floor inventory transfer.
- **Evidence and cause:** `components/manager/StockTransferDialog.tsx` sends product, source, quantity, and reason, with no request identifier. `app/dashboard/manager/inventory/stock-actions.ts` forwards the same fields. `supabase/migrations/20261114073608_manager_inventory_lot_architecture.sql`, function `transfer_stock_location_atomic` (lines 318–352), checks availability and commits each accepted request, but has no idempotency key or unique operation record. In contrast, physical counts use `p_request_id` and a unique session constraint.
- **Reproduction path:** On an isolated migrated database with at least four units in Bank, submit the same two-unit Bank-to-Floor transfer twice (for example after a network retry or two requests). Both requests satisfy the availability check and can each move two units. This path is established by code review; a live two-request execution was not performed.
- **Expected:** A retry of one transfer intent returns the original result without moving stock again.
- **Actual:** The RPC has no way to distinguish a retry from another transfer. Both accepted requests represent separate movements and audit entries.
- **Impact:** Bank and Floor allocations can be wrong even though combined stock stays constant. This can cause floor oversupply and incorrect available-to-sell displays.

### GC-02 — Release candidate cannot be reconstructed from Git — P1 High

- **Affected feature:** Release and migration integrity.
- **Evidence and cause:** The deployed production SHA is `0524be2`; the checkout is `82067d5` with no merge base against `origin/main`. The workstation contains 59 modified tracked files, substantial untracked application code/tests, and 29 untracked migrations through `20261127135500`. A direct comparison spans 728 files, so neither a normal merge diff nor a single clean commit identifies the exact candidate.
- **Reproduction:** Run `git merge-base HEAD origin/main`, inspect `git status --short`, and list untracked `supabase/migrations` files.
- **Expected:** A clean, reviewable candidate commit and an ordered migration set compared to the deployed SHA.
- **Actual:** The candidate is an unfrozen working tree on disconnected history.
- **Impact:** A build or test result cannot be tied to a deployable Git artifact; migration order and omitted files may differ at release time.

### GC-03 — Repository lint gate fails on generated browser bundles — P2 Medium

- **Affected feature:** CI quality gate.
- **Evidence and cause:** `npm run lint` returned 42 errors and 3,583 warnings. Error-only output places 14 `react-hooks/rules-of-hooks` errors in each of `artifacts/manage-product-popup/browser.js`, `artifacts/stock-history-actions/browser.js`, and `artifacts/stock-workflow/browser.js`. `eslint.config.mjs` ignores `.next`, `node_modules`, and `tmp`, but does not ignore `artifacts`.
- **Reproduction:** Run `npm run lint` from the workstation directory.
- **Expected:** Source lint runs to completion with a passing release gate.
- **Actual:** Generated bundles are linted and the command exits 1. No source-file lint errors appeared in the error-only result.
- **Impact:** CI cannot use the normal lint gate to approve this candidate; the large generated output obscures source warnings.

### GC-04 — Local browser verification harnesses no longer run — P2 Medium

- **Affected feature:** POS and supplier browser regression coverage.
- **Evidence and cause:** `node tests/local/pos-browser.mjs` fails while bundling Node built-ins (`crypto`, `fs`, `stream`). `node tests/local/supplier-history-browser.mjs` and `node tests/local/manager-supply-browser.mjs` fail to resolve `@/lib` under Node 24. Re-running supplier history through `tsx` gets past that error but fails because its fixture lacks `deleteSupplierAction`, `loadSupplierCustomerPurchasesAction`, and `recordConsignmentPaymentAction` exports now imported by `SupplierManagement.tsx`.
- **Reproduction:** Run those four commands from the workstation directory.
- **Expected:** Browser harnesses launch and verify the current UI.
- **Actual:** They fail before any UI assertion.
- **Impact:** POS and supplier visual/action regressions are not covered by these harnesses. This is a test infrastructure failure, not evidence that the live screens fail.

### GC-05 — Full suite has a load-sensitive security-test timeout — P2 Medium

- **Affected feature:** Test reliability and franchise overview security verification.
- **Evidence and cause:** Full `npm run test` timed out after 30 seconds in `tests/security/franchise-overview-loader.test.ts:33`; the entire file passed 8/8 in 6.12 seconds when rerun alone. The full run took 269.95 seconds. The specific cause under parallel suite load was not established.
- **Reproduction:** Run the full Vitest suite on the current workstation; it yielded 892/893 pass with this timeout.
- **Expected:** Deterministic pass or a reproducible assertion failure.
- **Actual:** A timeout in the full run and a pass in isolation.
- **Impact:** Release gating is unstable and could hide a genuine latency regression until reproduced under representative load.

## Performance measurements

These are **local Next.js development-server measurements**, using Playwright Chromium, `domcontentloaded`, three sequential navigations per path, on this workstation. They are not representative authenticated production measurements. No artificial network throttling or concurrent store load was applied.

| Navigation | Width | Measured times (ms) | Interpretation |
| --- | ---: | --- | --- |
| `/login` | 390 px | 3,599 / 910 / 594 | Cold dev compilation dominates first request. |
| `/login` | 768 px | 567 / 552 / 570 | Public page only. |
| `/login` | 1440 px | 587 / 514 / 527 | Public page only. |
| `/dashboard/manager` | 1440 px | 1,793 / 843 / 1,274 | Unauthenticated redirect to login, not dashboard load. |
| `/dashboard/manager/inventory/history` | 1440 px | 1,098 / 1,159 / 1,043 | Unauthenticated redirect, not history query. |
| `/dashboard/manager/suppliers` | 1440 px | 864 / 815 / 891 | Unauthenticated redirect, not supplier query. |

The one-second navigation target was exceeded by some local redirect measurements, but these data do not establish a production performance defect. Product search, customer search, actual dashboard, inventory, supplier management, POS checkout, stock operations, database query latency, concurrent throughput, memory use, and image loading were **not measured under representative conditions**. The optimized staging build passed; the largest generated JS chunk was approximately 397 KiB and the largest CSS chunk approximately 199 KiB before transfer compression. Chunk size alone does not establish a page-load failure.

## Security and migration review

No confirmed production data exposure was found in this pass. The reviewed stock history tables enable RLS, restrict reads to manager and current store, and the follow-up migration changes their read RPCs to security-invoker mode. Supplier read RPCs have a similar security-invoker follow-up. Stock actions require an active manager and check origin; the transfer/count RPCs repeat manager and store checks. The repo secret scan passed. These are **source-level checks only**: RLS, role grants, tenant isolation, demo access, billing bypasses, payment authorization, and POPIA handling were not probed with multiple authenticated identities against a migrated database.

Migration validation passed for 115 forward files, but no migration was applied or rolled back here. Pending files contain stock lot backfills and triggers, history backfill from audit logs, supplier foreign-key replacements, a supplier deletion/preservation path, packaging conversion functions, and an immutable-history trigger temporarily disabled during a metadata backfill. The correct execution order, data compatibility, index build time, locks, and recovery behavior require rehearsal on a production-like **isolated copy without real customer data**. The current SQL integration fixtures do not substitute for that rehearsal.

## Required release gate before a second audit

1. Freeze a clean candidate commit and exact migration manifest; compare it to production SHA `0524be2` and review every tree change.
2. Resolve GC-01 through GC-05, then repeat the full lint, build, Vitest, SQL integration, and browser suites without skipped business-critical cases.
3. Provide synthetic, isolated staging accounts for admin, franchise admin, manager, two receptionists, and customer workflows. Enable only the explicitly guarded staging fixtures. Run the complete concurrent business-day simulation and reconcile stock, sales, supplier liabilities, and payments.
4. Rehearse all pending migrations on an isolated production-shaped dataset, verify RLS with cross-store identities, and measure the requested latency targets under realistic volumes and network conditions.

Until these gates produce evidence, the platform cannot be signed off for normal commercial daily operations.
