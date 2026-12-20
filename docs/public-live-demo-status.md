# Frontend-only live demo

The public demo is live at https://greenchoice-live-demo.vercel.app/demo in the independent Vercel project `greenchoice-live-demo`. It is a frontend-only route on the shared GreenChoice Next.js codebase. Its state exists only in the visitor's browser memory. Refreshing or using Reset Demo returns the baseline. No demo Supabase project, authentication, durable storage, or payment service is used.

## Source data and sanitization

`lib/demo/frontend-data.ts` contains selected product names, categories, prices, and inventory quantities read from the authorized source store. It contains new demo IDs. Source image URLs and paths were not copied; the demo uses bundled local placeholder images. Supplier names and balances, sales, customer identity, and franchise store names are fictional. No people, phone numbers, email addresses, payment data, documents, or notes were imported.

## Isolation and external action boundary

The demo UI keeps products, suppliers, cart, and sales in React state. A visitor's edits affect only that browser tab and disappear on refresh. The Next.js proxy allows only `/demo` and local static assets when `GREENCHOICE_ENV=demo`; all normal API, auth, dashboard, billing, registration, and payment routes return 404. It redirects `/` to `/demo`. Startup and proxy checks require the designated demo Vercel project ID and reject Supabase, Paystack, and Redis credentials. Production and staging deployments retain their original behavior.

## Setup and deployment

1. Use the `feature/public-live-demo` branch of the GreenChoice repository. The Vercel project is linked locally to the worktree; it is not connected to GitHub for automatic deployments. Deploy from this worktree with `vercel deploy --prod --scope <team>` after testing. This avoids the existing workstation project's Git settings.
2. The Vercel project uses Node 24 and the Next.js preset. Its Production and Preview variables are `GREENCHOICE_ENV=demo`, `DEMO_VERCEL_PROJECT_ID=<demo project ID>`, `APP_URL=<demo URL>`, and `NEXT_PUBLIC_APP_URL=<demo URL>`. Do not link Supabase, Redis, Paystack, or other integrations.
3. Run typecheck, lint, targeted security tests, build, and browser checks. Verify `/api/*`, `/login`, `/dashboard/*`, and `/billing` return 404 on the demo deployment. Verify `/` and `/demo` are public, POS simulation changes inventory and sales in one browser context, another remains unaffected, and Reset Demo restores the baseline.

## Verification on 2026-12-19

- Local TypeScript check, targeted lint, six environment security tests, all 952 application tests, and Next.js production build passed.
- Vercel deployment `dpl_8qcCe3RfqC6eA4bdUyL7nU6K1EFp` was READY and aliased to the public URL.
- HTTP checks: `/` redirected to `/demo`; `/demo` returned 200; `/login`, `/billing`, `/dashboard/manager`, and `/api/health` returned 404.
- Two independent Chromium contexts confirmed isolated stock edits, Reset Demo, role switching, simulated POS sale and inventory decrement. A mobile 390px viewport confirmed the Franchise store view and no horizontal page overflow.
- `node scripts/verify-public-demo-browser.mjs` reproduces the browser checks. Set `DEMO_URL` to check another deployment.
- The first deployment exposed a demo-only CSP hydration issue. It was corrected in commit `5c9bfdb` and the browser checks passed against the replacement deployment.

The frontend demonstration uses existing dashboard backdrop, Manager welcome, POS product card, and cart components. It does not reproduce every existing screen or operation yet. Do not describe it as a complete replica of the production app without further UI review.

## Manager dashboard parity update

The Manager home now uses the same `gc-manager-dashboard-page` and shell layout, `ManagerWelcomePanel`, and `ManagerDashboardActions` component as the main application. All seven existing action cards retain their names, icons, colour treatments, sizes, order, and responsive grid. The demo adds only a compact Live Demo menu in the account-control position. Each action card opens a simulated browser-only view; the original Manager page and its production links are unchanged. The custom demo horizontal navigation and KPI tiles are absent from the Manager home.
