# Deploying TourneyHQ (Vercel + Supabase)

TourneyHQ is a static single-page app (Vite build) plus a Supabase project.
All authorization lives in the database (RLS + SECURITY DEFINER RPCs); the
frontend only ever holds the **anon/public** key.

## 1. Supabase

1. Create a project (see `SUPABASE_SETUP.md`).
2. **Authentication → Providers → Anonymous sign-ins: enable.** Every visitor
   gets an anonymous session; access comes from `tournament_members` rows.
3. **Check what is already applied first** (never blindly re-run migrations on a
   project that has data): paste `supabase/verify_applied.sql` into the SQL
   editor — it is read-only and prints `applied true/false` for each of
   `0001` … `0008`. Apply only the missing ones, in numeric order, using the
   table in `SUPABASE_SETUP.md`. Do not re-run `0001` on a project that already
   has tournaments.
4. **Database → Replication:** confirm the `events` and `tournaments` tables
   are in the `supabase_realtime` publication (0001 does this; verify).
5. Optional hardening: enable CAPTCHA for anonymous sign-ins and set rate
   limits in Authentication settings to reduce session abuse.
6. Copy **Project URL** and the **anon public** key from Project Settings → API.
   Never use, store or commit the `service_role` key anywhere in this project.

## 2. Vercel

1. Push the project to a Git repository and import it in Vercel
   (framework preset: **Vite**; `vercel.json` already sets build command
   `npm run build`, output `dist`).
2. Add Environment Variables (Production and Preview):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Deploy. `vercel.json` rewrites every path to `index.html`, so deep links
   such as `/tournament/ABC123/live` and a browser refresh on any page work.
   Static assets are cached immutably. Headers set for all routes in `vercel.json`:
   `Content-Security-Policy` (self + Google Fonts + `*.supabase.co` over https/wss,
   no inline/eval scripts, `frame-ancestors 'self'`), `Strict-Transport-Security`,
   `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
   The CSP was exercised against a production build in headless Chromium (no
   violations); if you add another third-party origin (analytics, fonts, a custom
   Supabase domain) you must add it to `connect-src`/`font-src` or the browser will block it.

`VITE_*` values are compiled into the public bundle by design — only the
anon key belongs there.

## 3. Post-deploy verification checklist

Run locally with the same credentials in `.env.local`:

```bash
npm run check:connection        # URL/key sanity, anonymous sign-in, RPC reachability
```

Then, on the deployed site:

- [ ] Open `/tournament/<code>` in a private window (no account) → public page loads.
- [ ] Refresh on a deep link (`/tournaments/…`, `/tournament/<code>/draws`) → no 404.
- [ ] Unknown URL → "Page not found" screen.
- [ ] Create a tournament → owner recovery secret is shown once.
- [ ] Second browser: join with code + password → can score a match, **cannot**
      correct a finalized result or delete the tournament.
- [ ] Owner corrects a finalized result with a reason → an audit row exists.
- [ ] A tournament marked private does not appear in Discover search.

## 4. What is and is not verified by the automated suite

| Check | Where it runs | Needs real Supabase? |
|---|---|---|
| Unit/UI tests (`npm test`) | Vitest + jsdom, hermetic/offline | No |
| Engine self-checks (`npm run verify`) | tsx | No |
| RLS / RPC / audit / isolation tests (`node supabase/tests/run.mjs`) | PGlite with the real migration SQL | No (stand-in `auth` schema) |
| Migration chain: 0001→0008 apply in order, 0002–0008 re-apply harmlessly, `verify_applied.sql` fingerprints (`node supabase/tests/chain.mjs`; both SQL suites: `npm run test:sql`) | PGlite | No |
| Live project: which migrations are applied, hosted RLS, anonymous sign-in, Realtime, `check:connection` | Your machine / the Supabase SQL editor | **Yes — NOT VERIFIED in the build sandbox (no route to supabase.co)** |
| Live project reachability (`npm run check:connection`) | Node, your credentials | **Yes** |
| Realtime delivery, anonymous-auth settings, hosted-project defaults | — | **Yes — verify manually (checklist above)** |

A green local suite does not prove a hosted project is configured correctly;
the live checklist above does.

## Troubleshooting sign-in / "session" errors
- *"Sign-in is not enabled for this deployment (anonymous sign-ins are disabled in Supabase)"* → enable **Authentication → Sign In / Providers → Allow anonymous sign-ins**.
- *"Network error — …"* → the browser could not reach `https://<project>.supabase.co` (offline, blocked by a firewall/extension, wrong `VITE_SUPABASE_URL`, or a CSP `connect-src` that omits your Supabase host). The app retries automatically on the next action; no reload is needed.
- *"Your session could not be verified — reload the page"* → the stored session/JWT is invalid; the app re-checks it once per request, then reports this.
- *"You do not have permission…" / "Not authorized for this tournament."* → the signed-in identity is not an owner/operator of that tournament (RLS/RPC working as designed).
