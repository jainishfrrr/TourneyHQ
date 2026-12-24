# TourneyHQ — release candidate status

## Verified in the build sandbox (offline, hermetic)
| Command | Result |
|---|---|
| `npm ci` | ok (289 packages) |
| `npm run verify` (engine self-checks) | 67 passed, 0 failed |
| `npm test` (Vitest) | 154 passed, 0 failed (17 files) |
| `npx tsc --noEmit` | exit 0 |
| `npm run build` | ok |
| `node supabase/tests/run.mjs` (RLS/RPC/audit/isolation/discovery, PGlite) | 130 passed, 0 failed |
| `node supabase/tests/chain.mjs` (0001→0008 chain, idempotence, fingerprints) | 23 passed, 0 failed |
| `node supabase/tests/creation.mjs` (Create & Start All: legacy-DB reproduction of both production errors, 0008 upgrade preserving data, atomic/idempotent creation, authorization) | 51 passed, 0 failed |
| Responsive overflow audit, 3 widths × ~29 views (390 / 820 / 1440 px) | no horizontal overflow, no page errors |
| CSP in `vercel.json` against a production build in headless Chromium | no violations |

## NOT VERIFIED (needs your real Supabase project / Vercel account)
- `npm run check:connection` against the live project (the sandbox has no route to supabase.co).
- Which migrations are applied on the live project — run `supabase/verify_applied.sql` (read-only) in the SQL editor first.
- Hosted RLS/RPC behaviour, anonymous sign-in setting, Realtime publication, CAPTCHA/rate limits.
- A real Vercel deployment, real response headers on the deployed URL, custom domain/HSTS.
- Screenshots in the delivery use a **mocked** Supabase backend for cloud screens (discovery, join, public pages); offline screens use demo data in the browser.

## Never committed
`.env.local` and any real keys are excluded from the ZIP. Only the anon/public key may ever be put in `VITE_SUPABASE_ANON_KEY`.

## Auth-initialisation fix (this revision)
Root cause: `ensureSession()` cached its Promise in a module variable and never cleared it on failure, so one failed
`getSession()` / `signInAnonymously()` (e.g. a flaky connection at page load) made every later call reject until a hard
reload; `humanize()` then showed every such failure — including expired JWTs, which are not network errors — as
"Network error — check your connection and try again." See `src/services/errors.ts` for the new classification
(network / auth / authorization / conflict / validation / database). Whether the *live* project's sign-in works is
still **NOT VERIFIED** (no route to supabase.co from the build sandbox): in Supabase, Authentication → Sign In / Providers
→ "Allow anonymous sign-ins" must be ON.
