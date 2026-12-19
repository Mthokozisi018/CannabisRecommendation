# Public live demo implementation status

This branch starts from `release/greenchoice-20261207`. It is **not a public demo** and must not be deployed as one. The production runtime intentionally rejects `GREENCHOICE_ENV=demo` until the isolation and simulation work below is complete.

## Completed safety boundary

- Demo identity is accepted only on the explicitly designated `DEMO_VERCEL_PROJECT_ID`.
- The Supabase URL must match `EXPECTED_SUPABASE_PROJECT_REF` and differ from both `PRODUCTION_SUPABASE_PROJECT_REF` and `STAGING_SUPABASE_PROJECT_REF`. Both comparison refs are mandatory in demo mode.
- Production startup refuses to serve the demo. This is a deliberate safety gate, not a feature flag to bypass.

## Blocker and outstanding implementation

The Supabase connection is healthy when supplied its connection `link_id`. The existing organization `Mthokozisi018's Org` is on the Free plan and has two active projects: GreenChoice WorkStation and GreenChoice Staging. The connector quoted $0 monthly for another project, but creation of `greenchoice-demo` was rejected because the organization is at its limit of two active free projects. A plan upgrade would incur a charge and is outside the user's authorization. Do not pause either existing project or use either database as a substitute. No database project, migration, import, Vercel project, or deployment has been created by this branch.

Before lifting the startup gate, implement and verify: dedicated demo Supabase project and migration history; sanitized baseline and image import; visitor owned session data and RLS on every relevant table, RPC, storage path, cache, and realtime channel; role switching with server authorization; reset and expiry cleanup; rate limits; and backend blocks or simulations for billing, Paystack, messages, webhooks, identity, and other external actions. The current application's payment paths include `lib/billing/paystack.ts`, `lib/billing/transactions.ts`, and `app/api/payments/paystack/webhook/route.ts`; each needs a demo mode audit.

The demo should be published only after isolated browser sessions, direct API abuse tests, all three roles, POS and inventory consistency, regression checks, and cost allowance verification pass. Remove the startup gate only in the same reviewed change that supplies and verifies those controls.
