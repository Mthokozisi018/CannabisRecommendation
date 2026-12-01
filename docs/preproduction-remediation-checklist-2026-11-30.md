# Pre-production remediation checklist

| Finding | Implementation | Regression evidence | Release evidence |
| --- | --- | --- | --- |
| GC-01 Transfer replay | Add a per-store transfer request ledger and atomic RPC replay check; thread a stable request ID through server action and dialog. | Identical/different replay, concurrent requests, insufficient stock, failure rollback, UI rapid clicks. | Migrated isolated database test and stock/audit reconciliation. |
| GC-02 Unreproducible candidate | Preserve working tree on `codex/preproduction-remediation-20261130`; classify source versus generated files; commit code, migrations, tests and configuration. | Clean checkout, `npm ci`, test, lint, build. | Exact commit SHA and manifest; no production merge. |
| GC-03 Lint gate | Ignore only generated `artifacts/**` outputs. | Full `npm run lint`. | Clean-checkout lint result. |
| GC-04 Browser harnesses | Repair POS and supplier fixture imports/exports and bundling. | Run all four previously failing launches and relevant Playwright suites. | Browser results with synthetic data. |
| GC-05 Timeout | Profile the franchise overview loader test under full-suite load; fix the cause without extending timeout. | Repeated isolated and full-suite runs. | Timings and zero unexplained timeouts. |

Additional gates: seven skipped E2E cases, isolated staging accounts and synthetic fixtures, migration rehearsal, authenticated business-day and concurrency simulation, inventory/supplier reconciliation, security regression, 1/5/10/25/50-user latency measurements, and backup/recovery documentation.
