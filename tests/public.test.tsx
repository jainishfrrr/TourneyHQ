/**
 * Public, read-only tournament/match pages reuse the exact same
 * data-fetching + caching + Realtime infrastructure as the authenticated
 * views (usePublicTournament -> useTournament -> storageService ->
 * cloudStore). There's no live Supabase project in this sandbox, so this
 * mocks supabase-js at the network boundary (same approach as
 * tests/cloudStore.test.ts) and renders the actual public page components
 * through react-router. Assertions avoid jest-dom matchers (not registered
 * in this project's vitest setup — see tests/ui.test.tsx for the house
 * style: .toBeTruthy() / .toEqual([]) / getAllByText(...).length).
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/hooks/useToast';

const state = {
  tournaments: new Map<string, any>(),
  events: new Map<string, any>(),
  uid: 'viewer-1',
};

function tournamentRow(id: string, code: string, name: string) {
  return { id, code, name, description: '', location: 'Ahmedabad', start_date: null, end_date: null, status: 'active', created_at: 'now', updated_at: 'now' };
}

function singlesEvent(overrides: Partial<any> = {}) {
  return {
    tournamentId: '', sportId: 'badminton', eventTypeKey: 'mens_singles', name: "Men's Singles",
    participantType: 'individual', format: 'single-elimination',
    scoring: { type: 'games', bestOf: 3, pointsToWin: 21, winBy: 2, unitLabel: 'Game' },
    players: [], pairs: [], teams: [], seeds: {}, draw: null, matches: [], ties: {}, createdAt: 'now',
    ...overrides,
  };
}

function reset() {
  state.tournaments.clear();
  state.events.clear();

  // Tournament A: one live match in progress (no result yet).
  state.tournaments.set('tid-a', tournamentRow('tid-a', 'ALF-2026-AAAA', 'Alpha Open'));
  state.events.set('ev-a', {
    id: 'ev-a', tournament_id: 'tid-a', sport_id: 'badminton', event_type_key: 'mens_singles', name: "Men's Singles", status: 'active', version: 1,
    data: singlesEvent({
      players: [{ id: 'p1', name: 'Alice', gender: 'female' }, { id: 'p2', name: 'Bob', gender: 'male' }],
      draw: { method: 'seeded', size: 2, slots: ['p1', 'p2'], status: 'locked', generatedAt: 'now' },
      matches: [{
        id: 'ma1', eventId: 'ev-a', round: 0, roundName: 'Final', matchNumber: 1, slotInRound: 0,
        entry1Id: 'p1', entry2Id: 'p2', status: 'live', resultType: null, score: null,
        winnerId: null, advancerId: null, nextMatchId: null, nextSlot: null,
      }],
    }),
  });

  // Tournament B: one completed match with a champion.
  state.tournaments.set('tid-b', tournamentRow('tid-b', 'BET-2026-BBBB', 'Beta Cup'));
  state.events.set('ev-b', {
    id: 'ev-b', tournament_id: 'tid-b', sport_id: 'badminton', event_type_key: 'mens_singles', name: "Men's Singles", status: 'completed', version: 1,
    data: singlesEvent({
      players: [{ id: 'p3', name: 'Eve', gender: 'female' }, { id: 'p4', name: 'Frank', gender: 'male' }],
      draw: { method: 'seeded', size: 2, slots: ['p3', 'p4'], status: 'locked', generatedAt: 'now' },
      matches: [{
        id: 'mb1', eventId: 'ev-b', round: 0, roundName: 'Final', matchNumber: 1, slotInRound: 0,
        entry1Id: 'p3', entry2Id: 'p4', status: 'completed', resultType: 'normal',
        score: { games: [{ a: 21, b: 15 }, { a: 21, b: 18 }], winner: 'a' },
        winnerId: 'p3', advancerId: 'p3', nextMatchId: null, nextSlot: null,
      }],
    }),
  });
}

vi.mock('@/services/supabaseClient', () => ({
  supabaseEnabled: true,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: state.uid } } } }),
      getUser: async () => ({ data: { user: { id: state.uid } } }),
      signInAnonymously: async () => ({ data: {}, error: null }),
    },
    from(table: string) {
      const builder: any = {
        _filters: [] as [string, string][],
        select() { return builder; },
        eq(col: string, val: string) { builder._filters.push([col, val]); return builder; },
        in(col: string, vals: string[]) { builder._filters.push([col, vals.join(',')]); return builder; },
        maybeSingle: async () => {
          const source = table === 'tournaments' ? state.tournaments : null;
          if (!source) return { data: null, error: null };
          const row = [...source.values()].find((r) => builder._filters.every(([c, v]: [string, string]) => String((r as any)[c]) === v));
          return { data: row ?? null, error: null };
        },
        then(resolve: (v: any) => void) {
          if (table === 'events') {
            const rows = [...state.events.values()].filter((e) =>
              builder._filters.every(([c, v]: [string, string]) => (c === 'tournament_id' ? v.split(',').includes(e.tournament_id) : String((e as any)[c]) === v))
            );
            resolve({ data: rows, error: null });
          } else resolve({ data: [], error: null });
        },
      };
      return builder;
    },
    rpc() { return Promise.resolve({ data: null, error: null }); },
    channel() { return { on() { return this; }, subscribe() { return this; }, unsubscribe() {} }; },
  },
}));

const { PublicTournamentLayout } = await import('@/pages/public/PublicTournamentLayout');
const { PublicOverview } = await import('@/pages/public/PublicOverview');
const { PublicSchedule } = await import('@/pages/public/PublicSchedule');
const { PublicLive } = await import('@/pages/public/PublicLive');
const { PublicDraws } = await import('@/pages/public/PublicDraws');
const { PublicResults } = await import('@/pages/public/PublicResults');
const { PublicMatch } = await import('@/pages/public/PublicMatch');
const { cloudStore } = await import('@/services/cloudStore');

function renderPublicApp(initialPath: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/tournament/:code" element={<PublicTournamentLayout />}>
            <Route index element={<PublicOverview />} />
            <Route path="schedule" element={<PublicSchedule />} />
            <Route path="live" element={<PublicLive />} />
            <Route path="draws" element={<PublicDraws />} />
            <Route path="results" element={<PublicResults />} />
          </Route>
          <Route path="/tournament/:code/match/:matchId" element={<PublicMatch />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

beforeEach(reset);
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('public tournament page: read-only access, no owner/operator controls', () => {
  it('shows the tournament overview with no settings/access UI', async () => {
    renderPublicApp('/tournament/ALF-2026-AAAA');
    await waitFor(() => expect(screen.getByText('Alpha Open')).toBeTruthy());
    expect(screen.getAllByText(/Badminton/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Access/i)).toBeNull();
    expect(screen.queryByText(/Danger zone/i)).toBeNull();
  });

  it('schedule tab lists the in-progress match', async () => {
    renderPublicApp('/tournament/ALF-2026-AAAA/schedule');
    await waitFor(() => expect(screen.getByText('Alice')).toBeTruthy());
    expect(screen.getByText('Bob')).toBeTruthy();
    expect(screen.getByText('LIVE')).toBeTruthy();
  });

  it('live tab shows the live match for tournament A, and an empty state for tournament B', async () => {
    const r1 = renderPublicApp('/tournament/ALF-2026-AAAA/live');
    await waitFor(() => expect(screen.getByText('Alice')).toBeTruthy());
    r1.unmount();
    cleanup();

    renderPublicApp('/tournament/BET-2026-BBBB/live');
    await waitFor(() => expect(screen.getByText('Nothing live right now')).toBeTruthy());
  });

  it('draws tab renders the bracket', async () => {
    renderPublicApp('/tournament/BET-2026-BBBB/draws');
    await waitFor(() => expect(screen.getAllByText('Eve').length).toBeGreaterThan(0));
    expect(screen.getByText('Frank')).toBeTruthy();
  });

  it('results tab shows the champion for a completed event, and nothing for one still in progress', async () => {
    const r1 = renderPublicApp('/tournament/BET-2026-BBBB/results');
    await waitFor(() => expect(screen.getByText('Champion')).toBeTruthy());
    expect(screen.getAllByText('Eve').length).toBeGreaterThan(0);
    r1.unmount();
    cleanup();

    renderPublicApp('/tournament/ALF-2026-AAAA/results');
    await waitFor(() => expect(screen.getByText('No results yet')).toBeTruthy());
  });

  it('shows a not-found state for an unknown tournament code', async () => {
    renderPublicApp('/tournament/ZZZ-9999-ZZZZ');
    await waitFor(() => expect(screen.getByText('Tournament not found')).toBeTruthy());
  });
});

describe('public match page: live scoreboard', () => {
  it('shows a live match with no final score yet', async () => {
    renderPublicApp('/tournament/ALF-2026-AAAA/match/ma1');
    await waitFor(() => expect(screen.getByText('Alice')).toBeTruthy());
    expect(screen.getByText('Bob')).toBeTruthy();
    expect(screen.getByText('LIVE')).toBeTruthy();
    expect(screen.getByText(/In progress/)).toBeTruthy();
  });

  it('shows a completed match with the final score and winner', async () => {
    renderPublicApp('/tournament/BET-2026-BBBB/match/mb1');
    await waitFor(() => expect(screen.getByText('Eve')).toBeTruthy());
    expect(screen.getByText('Frank')).toBeTruthy();
    expect(screen.getByText('21-15, 21-18')).toBeTruthy();
    expect(screen.getByText('Final')).toBeTruthy();
  });

  it('shows a not-found state for an unknown match id', async () => {
    renderPublicApp('/tournament/ALF-2026-AAAA/match/does-not-exist');
    await waitFor(() => expect(screen.getByText('Match not found')).toBeTruthy());
  });
});

describe('cross-tournament isolation on public pages', () => {
  it("tournament A's public page never shows tournament B's players", async () => {
    renderPublicApp('/tournament/ALF-2026-AAAA');
    await waitFor(() => expect(screen.getByText('Alpha Open')).toBeTruthy());
    expect(screen.queryByText('Eve')).toBeNull();
    expect(screen.queryByText('Frank')).toBeNull();
  });

  it("tournament B's public page never shows tournament A's players", async () => {
    renderPublicApp('/tournament/BET-2026-BBBB');
    await waitFor(() => expect(screen.getByText('Beta Cup')).toBeTruthy());
    expect(screen.queryByText('Alice')).toBeNull();
    expect(screen.queryByText('Bob')).toBeNull();
  });
});

// NOTE: keep this block before 'realtime-style updates' — that test mutates the shared cloud cache module and the
// bracket-click navigation below then depends on a fresh cache.
describe('public navigation (interactions)', () => {
  it('Draws tab → click a bracket card opens the public match page for a completed match with its score', async () => {
    renderPublicApp('/tournament/BET-2026-BBBB/draws');
    const card = await screen.findByRole('button', { name: /Open match #1: Eve vs Frank/ });
    fireEvent.click(card);
    expect((await screen.findAllByText(/21-15/, {}, { timeout: 4000 })).length).toBeGreaterThan(0);
    expect(screen.getByText('G2: 21-18')).toBeTruthy();
  });

  it('Live tab → click the live match → public match page shows the scoreboard; no edit controls', async () => {
    const user = (await import('@testing-library/user-event')).default.setup();
    renderPublicApp('/tournament/ALF-2026-AAAA/live');
    const card = await screen.findByRole('button', { name: /Open match #1: Alice vs Bob/ });
    await user.click(card);
    await waitFor(() => expect(screen.getAllByText(/In progress/).length).toBeGreaterThan(0));
    expect(screen.getAllByText('LIVE').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Save result/ })).toBeNull();
    expect(screen.queryByText(/Clear result/)).toBeNull();
  });

});

describe('realtime-style updates on public pages', () => {
  it('an operator completing a match (pushed into the shared cache, simulating a Realtime event) updates the public scoreboard with no user action', async () => {
    renderPublicApp('/tournament/ALF-2026-AAAA/match/ma1');
    await waitFor(() => expect(screen.getByText(/In progress/)).toBeTruthy());

    // Simulate what cloudStore's postgres_changes callback does: the server
    // row changed (operator completed the match), so we mutate the mock DB
    // and re-hydrate — exactly what the Realtime subscription triggers.
    const row = state.events.get('ev-a')!;
    row.version = 2;
    row.data = {
      ...row.data,
      matches: [{
        ...row.data.matches[0],
        status: 'completed', resultType: 'normal',
        score: { games: [{ a: 21, b: 18 }, { a: 21, b: 19 }], winner: 'a' },
        winnerId: 'p1', advancerId: 'p1',
      }],
    };

    await act(async () => { await cloudStore.hydrateOne('tid-a'); });

    await waitFor(() => expect(screen.getByText('Final')).toBeTruthy());
    expect(screen.getByText('21-18, 21-19')).toBeTruthy();
    expect(screen.queryByText(/In progress/)).toBeNull();
  });
});

