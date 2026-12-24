# Setting up Supabase for TourneyHQ

TourneyHQ runs two ways:

- **No setup** — leave `.env.local` absent/empty and everything works exactly as
  before: localStorage, one browser, one device. This is the default.
- **Cloud sync** — run the migration below in a Supabase project, set two env
  vars, and tournaments are stored centrally, shared across devices in real
  time, and protected by Postgres Row Level Security.

## 1. Create a Supabase project

Create one at [supabase.com](https://supabase.com) (the free tier is enough).

## 2. Run the migrations — ALL of them, in order

**If the project already exists (or you are not sure), first run the read-only
`supabase/verify_applied.sql` in the SQL editor.** It only reads catalogs and
prints which of `0001`…`0008` are already applied; run just the missing ones.
On a brand-new project, run everything.

Open **SQL Editor** in the Supabase dashboard and run each file below, in this
order, one at a time (paste the whole file, press Run, wait for success):

| # | File | What it adds |
|---|------|--------------|
| 1 | `supabase/migrations/0001_init.sql` | Tables, indexes, RLS policies and the access RPCs |
| 2 | `supabase/migrations/0002_fix_pgcrypto_search_path.sql` | Idempotent patch (already folded into 0001 — safe to run) |
| 3 | `supabase/migrations/0003_public_discovery.sql` | Public discovery / search RPCs (private tournaments never listed) |
| 4 | `supabase/migrations/0004_owner_security.sql` | **Security.** Owner-only deletion + audited result corrections |
| 5 | `supabase/migrations/0005_reason_validation.sql` | **Security.** Server-side validation of correction/deletion reasons |
| 6 | `supabase/migrations/0006_events_rpc_only_writes.sql` | **Security.** Events writable only through the RPCs |
| 7 | `supabase/migrations/0007_discovery_literal_search.sql` | Discovery search matches typed text literally (no `%`/`_` wildcards), length-capped |
| 8 | `supabase/migrations/0008_atomic_tournament_creation.sql` | Adds `tournaments.is_public` if missing (so a project that never got 0003 works), column-level SELECT hardening, and the atomic, idempotent `create_tournament_with_events()` used by **Create & Start All** (one transaction; a retry never duplicates a tournament or events) |

Do not skip 0004–0006 (0007 fixes search correctness): without them an operator could rewrite finalized
results or delete a tournament, and the audit trail would be incomplete.
`0002`–`0008` are idempotent (re-applying them is verified by
`node supabase/tests/chain.mjs`). **`0001` creates the base tables and is not meant to be
re-run on a project that already holds data** — use `verify_applied.sql` instead of guessing.

The SQL has been executed end-to-end against a local Postgres (PGlite) with a
stand-in for Supabase's `auth` schema — see `supabase/tests/` and run
`node supabase/tests/run.mjs`. It has **not** been run inside an actual hosted
Supabase project from this environment: after applying the migrations, run
`npm run check:connection` with your real credentials to verify the live
project, and see `DEPLOYMENT.md` for the full checklist.

## 3. Enable anonymous sign-ins

**Authentication → Providers → Anonymous Sign-Ins** → toggle on. TourneyHQ
never asks anyone to create a normal account: every visitor gets an anonymous
Supabase session automatically, and *authorization* comes entirely from
tournament-specific membership rows (owner / operator), granted by proving a
tournament's code + password. See `authService.ts` for the full rationale.

## 4. Realtime

The migration already adds `events` and `tournaments` to the
`supabase_realtime` publication. Nothing else to enable.

## 5. Configure the app

```bash
cp .env.example .env.local
# then fill in:
# VITE_SUPABASE_URL=https://xxxxx.supabase.co
# VITE_SUPABASE_ANON_KEY=eyJ...   (the anon/public key — never the service_role key)
npm run dev
```

## 6. Check the connection

```bash
npm run check:connection
```

This is the one verification step that can't be done from a development
sandbox with no route to supabase.co — run it yourself, from a machine that
can actually reach your project. It checks, in order: the env vars are set
and look like an anon key (not `service_role`); the project is reachable and
anonymous sign-in works; all four tables from the migration exist and are
queryable; a stray write attempt with no membership doesn't succeed; and (unless
you pass `--readonly`) a full create → read-back → add-event → delete round
trip through the real RPCs, cleaning up after itself. Each line tells you
exactly what passed or failed and why — paste any failures as-is if you need
help debugging them.

## What's stored where

- `tournaments` / `tournament_members` — real relational tables; this is
  where access control lives, and it's what Row Level Security is written
  against.
- `events` — one JSONB row per sport event, holding exactly the `SportEvent`
  object the existing TypeScript engine already produces (participants,
  draw, matches, team ties). The bracket/scoring/team-tie logic is **not**
  reimplemented in SQL; it stays in `src/utils/bracketGenerator.ts` and
  `src/services/*Service.ts`, completely unchanged. A `version` column gives
  optimistic concurrency (`save_event` in the migration): two operators
  scoring the same match can never silently overwrite each other's result.

## Roles, in one paragraph

Anyone can **create** a tournament (becomes its OWNER) and sets a shared
**access password** plus a one-time **owner key**. Sharing the code +
password lets someone else join as an OPERATOR (matches, scores, walkovers —
not settings, roster, or draws). The owner key lets the *creator* regain
OWNER access from a second device. Anyone with just the code can open the
tournament read-only (VIEWER) — no password needed to look. All of this is
enforced by the RLS policies and RPCs in the migration, not by the frontend;
see `supabase/tests/run.mjs` for the exact scenarios checked, including a
signed-in stranger with no membership being rejected at the database level
even if they bypass the UI entirely.

## Migrating existing local data into a newly-configured cloud project

This is **not currently automatic**, and shouldn't be made automatic without a
deliberate decision from whoever owns the data — here's exactly why, so it's
a documented trade-off rather than a silent gap:

- **Local tournaments have no password.** Cloud tournaments require an access
  password and an owner recovery key by construction (`create_tournament`
  won't accept a blank one). Auto-migrating would mean either inventing a
  password on someone's behalf (and now they don't know it) or publishing
  their tournament to a shared backend with no access control at all.
- **IDs don't carry over.** Local tournament ids are client-generated strings
  (`t_xxxxxxxx`); `tournaments.id` in Postgres is a `uuid` generated by
  `create_tournament`. A local tournament becomes a *new* cloud tournament
  with a new id and a freshly generated code — "preserve IDs where possible"
  isn't safely possible here without weakening the uuid primary key, which
  isn't worth doing for a one-time import.
- **It's a one-way trust decision.** Moving a tournament from "only on this
  device" to "on a shared backend, accessible to anyone with the code" is
  exactly the kind of action that should require the person to type a
  password in, not happen as a side effect of setting two env vars.

**Manual path**, until/unless this gets a dedicated import flow: open the
local tournament, note its sports/events/participants, and recreate it
through the normal **Create tournament** wizard once `.env.local` is set —
that flow already asks for the password an equivalent cloud tournament needs.
For a handful of tournaments this is a few minutes of re-entry; for a large
archive, `storageService.exportAll()` (Settings → Export JSON, offline mode)
at least gives a structured backup to work from while a real importer is
built.

The v1 → v2 *schema* migration (single-sport tournaments from the original
version of this app) is a different, already-solved problem — see
`migrationService.ts` and the "Migration from v1" checks in
`scripts/verify.ts` — and continues to work unchanged; it runs entirely
within localStorage and isn't affected by whether Supabase is configured.

## Known limitations of this integration

- No live Supabase project exists in this development environment, so the
  RPC-calling TypeScript (`authService.ts`, `cloudStore.ts`) is correct
  against the Supabase JS client's documented API and against a mocked
  client in `tests/cloudStore.test.ts`, but has not been exercised against
  a real network round trip. Point it at a real project and it should work
  as described — please report back anything that doesn't.
- "Add operator by user id" (`add_operator` RPC) is written for a
  same-room, same-screen invite flow; the primary path or a normal invite is
  the code + password screen at `/join`.
