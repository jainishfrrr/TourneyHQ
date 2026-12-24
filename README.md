# TourneyHQ — Multi-sport Tournament Platform

One **tournament** contains many **sports**; each sport contains **events** (Men's Singles,
Mixed Doubles, Team Event …); every event owns its own participants, format, **draw**,
matches, scores and results.

```
Tournament → Sport → Event → Participants / Pairs / Teams → Draw → Matches → Scores → Results
                                                  (team events: Draw → Team Tie → Individual match → Game → Points)
```

## Run
```bash
npm install
npm run dev            # http://localhost:5173 — offline/localStorage unless .env.local is set, see below
npm run verify         # engine checks (67): draws, byes, walkovers, team ties, migration
npm test               # UI + service tests (hermetic, offline): routes, create→score→advance, public pages, discovery, owner security, cloudStore vs a mocked Supabase client
node supabase/tests/run.mjs   # RLS/RPC/audit/isolation tests against the real migration SQL
node supabase/tests/chain.mjs # migration chain 0001→0008 + idempotence + verify_applied.sql fingerprints (npm run test:sql runs both)
node supabase/tests/creation.mjs # Create & Start All: reproduces the two production errors on a legacy DB, 0008 upgrade, atomic/idempotent creation
# supabase/verify_applied.sql   read-only: paste into the Supabase SQL editor to see which migrations a project already has
npm run build          # production build      npm run build:single  # one self-contained HTML file
```

## Cloud sync (multi-device, real-time, tournament-scoped access)

By default TourneyHQ runs exactly as v2 did: localStorage, one browser. Point
it at a Supabase project (see **[SUPABASE_SETUP.md](SUPABASE_SETUP.md)** —
run the six migrations in order, flip on anonymous sign-ins, set two env vars, then
`npm run check:connection` to confirm it end-to-end against your real
project) and it becomes multi-device: an owner creates a tournament and gets a
code + password to hand to operators, with no normal user accounts involved.
The SQL/RLS test suite exercises the real migrations (`supabase/tests/`, run with
`node supabase/tests/run.mjs`) covering role scoping, password changes,
locking, revocation, and — critically — that a stranger's direct table write
is silently rejected by Postgres even if they bypass the app entirely.

The bracket/scoring/team-tie engine (`src/utils/bracketGenerator.ts`,
`src/services/*Service.ts`) is **completely unchanged** by this: only
`storageService.ts` learned a second backend. See `SUPABASE_SETUP.md` for the
full architecture, roles, and this integration's known limitations.

## Architecture
```
src/
├── types/       tournament, event, participant (Player/Pair/Team/Participant), match, team (TeamTie), score, sport
├── data/        sports.ts  ← central catalog: sports, event types, scoring presets, default tie format
│                demoData.ts
├── utils/       bracketGenerator.ts (build bracket, record/clear result), byeCalculator.ts, validators.ts
├── services/
│   ├── storageService.ts     ONLY module touching localStorage; schemaVersion 2 + v1 migration
│   ├── migrationService.ts   v1 single-sport tournament → v2 (one sport, one event)
│   ├── tournamentService.ts  CRUD + derived statistics
│   ├── eventService.ts       events, roster (players/pairs/teams), seeds, validation
│   ├── seedingService.ts     seeding algorithm (separate from bracket generation)
│   ├── drawService.ts        generate / swap / start (lock) / reset
│   ├── byeService.ts         draw & bye validation checklist
│   ├── matchService.ts       score, walkover, clear, schedule
│   ├── teamEventService.ts   team ties: line-ups, eligibility, tie winner from match wins
│   └── scoringService.ts     game → match winner (badminton, TT, tennis sets, totals)
├── components/  ui, bracket, match, team, event, tournament
├── pages/       Dashboard, Tournaments, CreateTournament (7 steps), SportPage, GlobalSettings,
│                tournament/* (Overview, Sports & Events, Participants, Draws, Matches, Results, Settings),
│                event/* (Overview, Draw, Matches, Participants, Results)
└── hooks/ layouts/
```
Routes: `/tournaments/:id/{events,participants,draws,matches,results,settings}` and
`/tournaments/:id/events/:eventId/{draw,matches,participants,results}`.

## Rules the engine enforces
* Bracket size = smallest power of two ≥ participants; byes = size − participants.
* **BYE ≠ win**: a bye node has no score, no winner, isn't a played match, and its participant advances automatically.
* **Walkover / retirement / disqualification** are real results (`resultType`), distinct from byes, and count as played.
* Draw validation (10 checks) must pass before an event can start; starting **locks** the draw and roster.
  Changing it afterwards requires *Reset event*.
* Team ties: winner = match wins (`requiredWins`, optional early finish / play-all, decider match when level).
  Only registered, eligible players of the right team and gender category can be assigned.

## Adding things
* **A sport / event type** – add to `src/data/sports.ts`. Nothing else changes.
* **A draw method** – add a function beside `rankEntries` in `seedingService.ts`.
* **A tournament format** – add a generator producing `Match[]`; the UI reads matches, not formats.

## Storage & migration
Data lives in `localStorage` key `tourneyhq:tournaments:v2` (`schemaVersion: 2`). On first load, tournaments saved by v1
(`tourneyhq:tournaments:v1`) are migrated non-destructively into one sport / one event each.

## Deploying

See [`DEPLOYMENT.md`](DEPLOYMENT.md) (Vercel + Supabase, migrations 0001–0008, verification checklist) and [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md).
