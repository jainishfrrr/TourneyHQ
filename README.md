# 🏆 TourneyHQ — Multi-Sport Tournament Management Platform

**Organize. Compete. Track. Celebrate.**

TourneyHQ is a multi-sport tournament management platform designed to simplify sports competition management. It provides a structured system for organizing tournaments, managing sports and events, registering participants, generating draws, tracking matches, recording scores, and publishing results.

🌐 **Live Demo:** https://tourney-hq.vercel.app  
💻 **GitHub:** https://github.com/jainishfrrr/TourneyHQ

---

## ✨ Features

- **Multi-Sport Tournaments** — Manage multiple sports within one tournament.
- **Event Management** — Organize Men's Singles, Women's Singles, Mixed Doubles, Team Events, and more.
- **Participant Management** — Manage individual players, pairs, and teams.
- **Automated Draw Generation** — Generate knockout brackets with automatic bye allocation.
- **Seeding System** — Organize participants using a separate seeding algorithm.
- **Match Management** — Schedule matches, record scores, and track match progress.
- **Advanced Scoring** — Support game-based scoring, tennis sets, walkovers, retirements, and disqualifications.
- **Team Competitions** — Manage team lineups, individual matches, and team tie results.
- **Public Tournament Pages** — Share tournament schedules, draws, live matches, and results.
- **Cloud Synchronization** — Use Supabase for multi-device tournament access.
- **Local Mode** — Run independently using browser localStorage.
- **Database Security** — Tournament-scoped access using PostgreSQL RLS and controlled RPC operations.

---

## 🏗️ Tournament Structure

One tournament can contain multiple sports, and each sport can contain multiple events.

```text
Tournament
    │
    ├── Sport
    │     └── Event
    │           ├── Participants / Pairs / Teams
    │           ├── Draw
    │           ├── Matches
    │           ├── Scores
    │           └── Results
    │
    └── Team Events
          └── Team Tie
                └── Individual Matches
                      └── Games
                            └── Points
```

Every event maintains its own participants, format, draw, matches, scores, and results.

---

## 🛠️ Technology Stack

| Category | Technology |
|---|---|
| Frontend | React, TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Routing | React Router |
| Animations | Framer Motion |
| Backend | Supabase |
| Database | PostgreSQL |
| Authentication | Supabase Auth |
| Testing | Vitest |
| Deployment | Vercel |
| Version Control | Git, GitHub |

---

## ⚙️ Getting Started

### Prerequisites

- Node.js
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/jainishfrrr/TourneyHQ.git
```

### 2. Navigate to the project

```bash
cd TourneyHQ
```

### 3. Install dependencies

```bash
npm install
```

### 4. Start the development server

```bash
npm run dev
```

Open http://localhost:5173 in your browser.

By default, the application runs in offline/localStorage mode.

### 5. Configure Cloud Sync (Optional)

Create a `.env.local` file in the project root:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

See [SUPABASE_SETUP.md](SUPABASE_SETUP.md) for complete configuration instructions.

---

## ☁️ Cloud Sync Architecture

TourneyHQ supports two storage modes:

### Local Mode

- Uses browser localStorage.
- Works without a Supabase connection.
- Data is stored locally in one browser.

### Cloud Mode

- Uses Supabase and PostgreSQL.
- Supports multi-device tournament access.
- An owner creates a tournament and receives a code and password for operators.
- No conventional user registration is required for tournament operators.
- Access is scoped to individual tournaments.

The SQL/RLS test suite exercises the actual database migrations, including role scoping, password changes, locking, revocation, and unauthorized direct-write rejection.

**Important:** The bracket, scoring, and team-tie engine remain independent of the storage backend. The storage layer handles the local and cloud persistence implementations.

For the full architecture, permissions, and known limitations, see [SUPABASE_SETUP.md](SUPABASE_SETUP.md).

---

## 🧠 Core Tournament Engine Rules

TourneyHQ enforces several important tournament rules.

### Bracket Generation

- Bracket size = smallest power of two greater than or equal to the number of participants.
- Number of byes = bracket size − number of participants.
- Participants receiving byes advance automatically.

### Bye vs Walkover

**A BYE is not a win.**

- A bye has no score.
- A bye has no played match.
- A bye does not count as a match victory.
- The participant advances automatically.

Walkovers, retirements, and disqualifications are recorded as actual match results using `resultType`.

### Draw Validation

- Ten validation checks must pass before an event can start.
- Starting an event locks its draw and roster.
- Changes after starting require resetting the event.

### Team Tie Management

- Team tie winners are determined by match wins.
- Supports required wins, early finishes, and play-all formats.
- Supports decider matches when team scores are level.
- Only registered and eligible players from the correct team and gender category can be assigned.

---

## 🗂️ Project Architecture

```text
src/
├── types/
│   ├── tournament
│   ├── event
│   ├── participant
│   ├── match
│   ├── team
│   ├── score
│   └── sport
│
├── data/
│   ├── sports.ts
│   └── demoData.ts
│
├── utils/
│   ├── bracketGenerator.ts
│   ├── byeCalculator.ts
│   └── validators.ts
│
├── services/
│   ├── storageService.ts
│   ├── migrationService.ts
│   ├── tournamentService.ts
│   ├── eventService.ts
│   ├── seedingService.ts
│   ├── drawService.ts
│   ├── byeService.ts
│   ├── matchService.ts
│   ├── teamEventService.ts
│   └── scoringService.ts
│
├── components/
│   ├── ui/
│   ├── bracket/
│   ├── match/
│   ├── team/
│   ├── event/
│   └── tournament/
│
├── pages/
│   ├── Dashboard
│   ├── Tournaments
│   ├── CreateTournament
│   ├── SportPage
│   ├── GlobalSettings
│   ├── tournament/
│   └── event/
│
└── hooks/
```

### Important Services

| Service | Responsibility |
|---|---|
| `storageService.ts` | Local and cloud storage |
| `migrationService.ts` | Legacy data migration |
| `tournamentService.ts` | Tournament CRUD and statistics |
| `eventService.ts` | Events, rosters, and seeds |
| `seedingService.ts` | Participant seeding |
| `drawService.ts` | Generate, swap, start, and reset draws |
| `byeService.ts` | Bye calculation and validation |
| `matchService.ts` | Scoring, walkovers, and scheduling |
| `teamEventService.ts` | Team ties and lineups |
| `scoringService.ts` | Game and match winner calculation |

---

## 🧪 Testing & Verification

Run the following commands to verify the application.

```bash
# Tournament engine checks
npm run verify

# Application and service tests
npm test

# Production build
npm run build

# Single-file production build
npm run build:single

# Supabase RLS, RPC, audit, and isolation tests
node supabase/tests/run.mjs

# Migration chain and idempotence tests
node supabase/tests/chain.mjs

# Tournament creation and migration tests
node supabase/tests/creation.mjs
```

The SQL tests exercise the migration SQL against a real PostgreSQL test environment.

---

## 🔧 Extending TourneyHQ

The application is designed to make future extensions easier.

- **Add a sport or event type:** Update `src/data/sports.ts`.
- **Add a draw method:** Add a function beside `rankEntries` in `seedingService.ts`.
- **Add a tournament format:** Create a generator that produces `Match[]`.

The UI works with generated matches rather than depending directly on a specific tournament format.

---

## 💾 Storage & Migration

Local data is stored using:

```text
tourneyhq:tournaments:v2
```

The application uses `schemaVersion: 2`.

Legacy v1 tournament data is migrated non-destructively into the v2 structure, with one sport and one event for each migrated tournament.

Cloud database migrations are maintained in:

```text
supabase/migrations/
```

The migration chain contains migrations `0001` through `0008`.

For migration verification, see:

- `supabase/verify_applied.sql`
- `supabase/tests/chain.mjs`

---

## 🚀 Deployment

TourneyHQ is deployed using Vercel, with Supabase providing cloud database functionality.

🌐 **Live Application:** https://tourney-hq.vercel.app

For deployment and database configuration, see:

- [DEPLOYMENT.md](DEPLOYMENT.md)
- [SUPABASE_SETUP.md](SUPABASE_SETUP.md)

---

## 👨‍💻 Author

**Jainish Patel**

- GitHub: [@jainishfrrr](https://github.com/jainishfrrr)
- Project Repository: [TourneyHQ](https://github.com/jainishfrrr/TourneyHQ)
- Live Demo: [TourneyHQ](https://tourney-hq.vercel.app)

---

⭐ If you find TourneyHQ useful, consider giving this repository a star!
