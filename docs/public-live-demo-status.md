# Frontend-only live demo

The public demo is a frontend-only route at `/demo` on the shared GreenChoice Next.js codebase. Its state exists only in the visitor's browser memory. Refreshing or using Reset Demo returns the baseline. No demo Supabase project, authentication, durable storage, or payment service is used.

## Source data and sanitization

`lib/demo/frontend-data.ts` contains selected product names, categories, prices, and inventory quantities read from the authorized source store. It contains new demo IDs. Source image URLs and paths were not copied; the demo uses bundled local placeholder images. Supplier names and balances, sales, customer identity, and franchise store names are fictional. No people, phone numbers, email addresses, payment data, documents, or notes were imported.

## Isolation and external action boundary

The demo UI keeps products, suppliers, cart, and sales in React state. A visitor's edits affect only that browser tab and disappear on refresh. The Next.js proxy allows only `/demo` and local static assets when `GREENCHOICE_ENV=demo`; all normal API, auth, dashboard, billing, registration, and payment routes return 404. It redirects `/` to `/demo`. Startup and proxy checks require the designated demo Vercel project ID and reject Supabase, Paystack, and Redis credentials. Production and staging deployments retain their original behavior.

## Setup and deployment

1. Use the `feature/public-live-demo` branch of the GreenChoice repository.
2. Create a separate Vercel project and set its root to the repository root. Set its production branch to `feature/public-live-demo`.
3. Configure only `GREENCHOICE_ENV=demo`, `DEMO_VERCEL_PROJECT_ID=<new project ID>`, `APP_URL=<demo URL>`, and `NEXT_PUBLIC_APP_URL=<demo URL>`. Do not link Supabase, Redis, Paystack, or other integrations.
4. Run typecheck, lint, targeted security tests, build, and browser checks. Verify `/api/*`, `/login`, `/dashboard/*`, and `/billing` return 404 on the demo deployment. Verify `/` and `/demo` are public, POS simulation changes inventory and sales in one tab, a second tab is unaffected, and Reset Demo restores the baseline.

The frontend demonstration uses existing dashboard backdrop, Manager welcome, POS product card, and cart components. It does not reproduce every existing screen or operation yet. Do not describe it as a complete replica of the production app without further UI review.
