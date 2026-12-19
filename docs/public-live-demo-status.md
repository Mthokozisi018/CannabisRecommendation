# Public live demo implementation status

This branch starts from `release/greenchoice-20261207`. It is **not a public demo** and must not be deployed as one. The production runtime intentionally rejects `GREENCHOICE_ENV=demo` until the isolation and simulation work below is complete.

## Completed safety boundary

- Demo identity is accepted only on the explicitly designated `DEMO_VERCEL_PROJECT_ID`.
- The Supabase URL must match `EXPECTED_SUPABASE_PROJECT_REF` and differ from both `PRODUCTION_SUPABASE_PROJECT_REF` and `STAGING_SUPABASE_PROJECT_REF`. Both comparison refs are mandatory in demo mode.
- Production startup refuses to serve the demo. This is a deliberate safety gate, not a feature flag to bypass.

## Blocker and outstanding implementation

The Supabase connection is healthy when supplied its connection `link_id`. The existing organization `Mthokozisi018's Org` is on the Free plan and has two active projects: GreenChoice WorkStation and GreenChoice Staging. The connector quoted $0 monthly for another project, but creation of `greenchoice-demo` was rejected because the organization is at its limit of two active free projects. A plan upgrade would incur a charge and is outside the user's authorization. Do not pause either existing project or use either database as a substitute. No database project, migration, import, Vercel project, or deployment has been created by this branch.

Supabase's current billing policy counts the two active Free projects across **all** organizations where the account is an Owner or Administrator. Creating a second Free organization under the same account therefore cannot supply another free slot. Both connected Supabase identities list only the one existing organization. This rules out the proposed organization workaround without a plan change, regardless of whether organization creation is available in the dashboard.

## No-cost backend alternatives assessed

- Self-hosted Supabase would preserve Auth, PostgREST, Storage, and Realtime compatibility, but needs a separately available, publicly reachable server. Supabase documents a minimum of 4 GB RAM, 2 CPU cores, and 40 GB SSD for the full stack. No such no-cost host has been identified or authorized. Vercel Functions cannot serve as a durable Postgres and Storage host.
- A free hosted Postgres service such as Neon can provide a separate database, but it is not a drop-in Supabase project. The app uses Supabase Auth, Storage, RLS-aware Data API calls, and RPCs across dozens of files. Adapters or replacement services would need implementation and a new security review; a Postgres connection alone does not make the current application operational.
- A browser-local database could support development fixtures but cannot provide the required secure shared backend, per-visitor server authorization, storage, and cleanup for a public live demo.

No alternative is presently verified to provide the full backend at zero additional cost. The existing environment guard must stay in place.

Before lifting the startup gate, implement and verify: dedicated demo Supabase project and migration history; sanitized baseline and image import; visitor owned session data and RLS on every relevant table, RPC, storage path, cache, and realtime channel; role switching with server authorization; reset and expiry cleanup; rate limits; and backend blocks or simulations for billing, Paystack, messages, webhooks, identity, and other external actions. The current application's payment paths include `lib/billing/paystack.ts`, `lib/billing/transactions.ts`, and `app/api/payments/paystack/webhook/route.ts`; each needs a demo mode audit.

The demo should be published only after isolated browser sessions, direct API abuse tests, all three roles, POS and inventory consistency, regression checks, and cost allowance verification pass. Remove the startup gate only in the same reviewed change that supplies and verifies those controls.
