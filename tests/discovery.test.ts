/**
 * Public tournament discovery + search (Dashboard "Discover tournaments").
 * There's no live Supabase project in this sandbox — see supabase/tests/
 * for the real SQL-level security tests (is_public filtering, hash-column
 * non-exposure, run against the actual migration via PGlite). This file
 * mocks supabase-js at the network boundary (same approach as
 * tests/cloudStore.test.ts) and exercises cloudStore.searchPublicTournaments
 * directly, mirroring what the real search_public_tournaments() SQL
 * function does so the JS-side plumbing (column mapping, event assembly,
 * caching) is covered independently of the DB layer.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Row {
  id: string; code: string; name: string; description: string; location: string;
  start_date: string | null; end_date: string | null; status: string; is_public: boolean;
  created_at: string; updated_at: string;
}

const state = {
  tournaments: new Map<string, Row>(),
  events: new Map<string, any>(),
  members: new Map<string, any[]>(),
  uid: 'viewer-1',
};

function row(id: string, overrides: Partial<Row>): Row {
  return {
    id, code: `${id.toUpperCase()}-2026-0001`, name: '', description: '', location: '',
    start_date: null, end_date: null, status: 'active', is_public: false,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function reset() {
  state.tournaments.clear();
  state.events.clear();
  state.members.clear();

  state.tournaments.set('pub1', row('pub1', { name: 'Ahmedabad Sports Championship', location: 'Ahmedabad', is_public: true }));
  state.tournaments.set('pub2', row('pub2', { name: 'Rajkot Badminton Open', location: 'Rajkot', is_public: true }));
  state.tournaments.set('priv', row('priv', { name: 'Private Test Tournament', location: 'Ahmedabad', is_public: false }));

  state.events.set('ev-pub1', { id: 'ev-pub1', tournament_id: 'pub1', sport_id: 'badminton', event_type_key: 'mens_singles', name: "Men's Singles", status: 'active', version: 1, data: { players: [], matches: [] } });
  state.events.set('ev-pub2', { id: 'ev-pub2', tournament_id: 'pub2', sport_id: 'badminton', event_type_key: 'mens_singles', name: "Men's Singles", status: 'active', version: 1, data: { players: [], matches: [] } });
}

/** Mirrors the real search_public_tournaments(p_query) SQL function: is_public
 *  is hardcoded here too, never derived from the query argument. */
function searchRows(query: string | null): Row[] {
  const q = (query ?? '').trim().toLowerCase();
  return [...state.tournaments.values()]
    .filter((t) => t.is_public === true)
    .filter((t) => !q || t.name.toLowerCase().includes(q) || t.location.toLowerCase().includes(q))
    .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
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
          if (table === 'tournaments') {
            const r = [...state.tournaments.values()].find((t) => builder._filters.every(([c, v]: [string, string]) => String((t as any)[c]) === v));
            return { data: r ?? null, error: null };
          }
          return { data: null, error: null };
        },
        then(resolve: (v: any) => void) {
          if (table === 'events') {
            const rows = [...state.events.values()].filter((e) =>
              builder._filters.every(([c, v]: [string, string]) => (c === 'tournament_id' ? v.split(',').includes(e.tournament_id) : String((e as any)[c]) === v))
            );
            resolve({ data: rows, error: null });
          } else if (table === 'tournaments') {
            const ids = builder._filters.find(([c]: [string, string]) => c === 'id')?.[1]?.split(',');
            const rows = [...state.tournaments.values()].filter((t) => !ids || ids.includes(t.id));
            resolve({ data: rows, error: null });
          } else if (table === 'tournament_members') {
            const uid = builder._filters.find(([c]: [string, string]) => c === 'user_id')?.[1];
            const rows = [...state.members.entries()].flatMap(([tid, ms]) => ms.filter((m) => m.user_id === uid).map((m) => ({ tournament_id: tid, ...m })));
            resolve({ data: rows, error: null });
          } else resolve({ data: [], error: null });
        },
      };
      return builder;
    },
    rpc(fn: string, args: Record<string, unknown>) {
      if (fn === 'search_public_tournaments') {
        return Promise.resolve({ data: searchRows(args.p_query as string | null), error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    channel() { return { on() { return this; }, subscribe() { return this; }, unsubscribe() {} }; },
  },
}));

const { cloudStore } = await import('@/services/cloudStore');
const { tournamentService } = await import('@/services/tournamentService');

beforeEach(reset);

describe('public discovery: cloudStore.searchPublicTournaments', () => {
  it('lists every public tournament when called with no query', async () => {
    const list = await cloudStore.searchPublicTournaments();
    expect(list.map((t) => t.id).sort()).toEqual(['pub1', 'pub2']);
  });

  it('never returns the private tournament, no matter the query', async () => {
    const byName = await cloudStore.searchPublicTournaments('Private Test Tournament');
    expect(byName).toHaveLength(0);
    const byCity = await cloudStore.searchPublicTournaments('Ahmedabad'); // priv's city too
    expect(byCity.every((t) => t.id !== 'priv')).toBe(true);
  });

  it('searches by tournament name', async () => {
    const list = await cloudStore.searchPublicTournaments('Sports Championship');
    expect(list.map((t) => t.id)).toEqual(['pub1']);
  });

  it('searches by city/location', async () => {
    const list = await cloudStore.searchPublicTournaments('Rajkot');
    expect(list.map((t) => t.id)).toEqual(['pub2']);
  });

  it('is case-insensitive', async () => {
    const list = await cloudStore.searchPublicTournaments('ahmedabad');
    expect(list.map((t) => t.id)).toEqual(['pub1']);
  });

  it('supports partial matches', async () => {
    const list = await cloudStore.searchPublicTournaments('Badminton');
    expect(list.map((t) => t.id)).toEqual(['pub2']);
  });

  it('trims whitespace around the query', async () => {
    const list = await cloudStore.searchPublicTournaments('   Rajkot   ');
    expect(list.map((t) => t.id)).toEqual(['pub2']);
  });

  it('returns an empty list for no match (no-result state)', async () => {
    const list = await cloudStore.searchPublicTournaments('Nonexistent City XYZ');
    expect(list).toHaveLength(0);
  });

  it('assembles full Tournament objects (with events) for discovery results, not just bare rows', async () => {
    const list = await cloudStore.searchPublicTournaments('Ahmedabad');
    expect(list[0].events).toHaveLength(1);
    expect(list[0].events[0].name).toBe("Men's Singles");
  });

  it('never exposes password/owner-secret fields on discovery results', async () => {
    const list = await cloudStore.searchPublicTournaments();
    for (const t of list) {
      expect(Object.keys(t)).not.toContain('accessPasswordHash');
      expect(Object.keys(t)).not.toContain('ownerSecretHash');
      expect(JSON.stringify(t)).not.toMatch(/hash/i);
    }
  });
});

describe('tournamentService public-discovery wrappers', () => {
  it('getPublicTournaments() lists all public tournaments', async () => {
    const list = await tournamentService.getPublicTournaments();
    expect(list.map((t) => t.id).sort()).toEqual(['pub1', 'pub2']);
  });

  it('searchPublicTournaments(query) filters by the query', async () => {
    const list = await tournamentService.searchPublicTournaments('Rajkot');
    expect(list.map((t) => t.id)).toEqual(['pub2']);
  });
});
