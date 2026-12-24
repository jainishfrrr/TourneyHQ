/**
 * cloudStore is the bridge between the (unchanged) TypeScript engine and
 * Supabase. There's no live Supabase project in this sandbox to test
 * against end-to-end (see supabase/tests/ for the real SQL/RLS behavior,
 * verified against the actual migration via PGlite). This file instead
 * mocks the supabase-js client at the network boundary and checks that
 * cloudStore's own logic — caching, optimistic writes, diffing which
 * events actually changed, and reconciling a version conflict — behaves
 * correctly against that mock.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = {
  tournaments: new Map<string, any>(),
  events: new Map<string, any>(),
  members: new Map<string, any[]>(),
  uid: 'user-1',
};

function reset() {
  state.tournaments.clear();
  state.events.clear();
  state.members.clear();
  state.tournaments.set('t1', { id: 't1', code: 'ABC-2026-0001', name: 'Test Cup', description: '', location: '', start_date: null, end_date: null, status: 'active', created_at: 'now', updated_at: 'now' });
  state.events.set('ev1', { id: 'ev1', tournament_id: 't1', sport_id: 'badminton', event_type_key: 'mens_singles', name: "Men's Singles", status: 'active', version: 3, data: { players: [{ id: 'p1', name: 'A' }], matches: [{ id: 'm1' }] } });
  state.members.set('t1', [{ user_id: 'user-1', role: 'owner', label: 'Creator' }]);
}

let saveEventCalls: any[] = [];
let deleteTournamentCalls: any[] = [];
let shouldConflict = false;
let fromCalls = 0;

vi.mock('@/services/supabaseClient', () => ({
  supabaseEnabled: true,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: state.uid } } } }),
      getUser: async () => ({ data: { user: { id: state.uid } } }),
      signInAnonymously: async () => ({ data: {}, error: null }),
    },
    from(table: string) {
      fromCalls++;
      const builder: any = {
        _filters: [] as [string, string][],
        select() { return builder; },
        eq(col: string, val: string) { builder._filters.push([col, val]); return builder; },
        in(col: string, vals: string[]) { builder._filters.push([col, vals.join(',')]); return builder; },
        maybeSingle: async () => {
          if (table === 'tournaments') {
            const row = [...state.tournaments.values()].find((t) => builder._filters.every(([c, v]: [string, string]) => String((t as any)[c]) === v));
            return { data: row ?? null, error: null };
          }
          return { data: null, error: null };
        },
        then(resolve: (v: any) => void) {
          if (table === 'events') {
            const rows = [...state.events.values()].filter((e) => builder._filters.every(([c, v]) => c === 'tournament_id' ? v.split(',').includes(e.tournament_id) : String((e as any)[c]) === v));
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
        update(patch: Record<string, unknown>) {
          return { eq: (col: string, val: string) => { const row = state.tournaments.get(val); if (row) Object.assign(row, patch); return Promise.resolve({ error: null }); } };
        },
      };
      return builder;
    },
    rpc(fn: string, args: Record<string, unknown>) {
      if (fn === 'save_event') {
        saveEventCalls.push(args);
        const row = state.events.get(args.p_event_id as string);
        if (!row) return Promise.resolve({ data: null, error: { message: 'not found' } });
        if (shouldConflict || row.version !== args.p_expected_version) {
          return Promise.resolve({ data: null, error: { message: 'version_conflict' } });
        }
        row.data = args.p_data;
        row.status = args.p_status;
        row.version += 1;
        return Promise.resolve({ data: row.version, error: null });
      }
      if (fn === 'create_event') {
        state.events.set(args.p_event_id as string, { id: args.p_event_id, tournament_id: args.p_tournament_id, sport_id: args.p_sport_id, event_type_key: args.p_event_type_key, name: args.p_name, status: 'setup', version: 1, data: args.p_data });
        return Promise.resolve({ data: null, error: null });
      }
      if (fn === 'delete_tournament') {
        deleteTournamentCalls.push(args);
        state.tournaments.delete(args.p_tournament_id as string);
        return Promise.resolve({ data: null, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    channel() {
      return { on() { return this; }, subscribe() { return this; }, unsubscribe() {} };
    },
  },
}));

const { cloudStore } = await import('@/services/cloudStore');

beforeEach(() => { reset(); saveEventCalls = []; deleteTournamentCalls = []; shouldConflict = false; });

describe('cloudStore: hydration', () => {
  it('assembles a Tournament from the tournaments + events rows', async () => {
    const t = await cloudStore.hydrateOne('t1');
    expect(t?.name).toBe('Test Cup');
    expect(t?.events).toHaveLength(1);
    expect(t?.events[0].name).toBe("Men's Singles");
    expect(cloudStore.getCode('t1')).toBe('ABC-2026-0001');
  });

  it('lists only tournaments this session is a member of', async () => {
    await cloudStore.hydrateList();
    expect(cloudStore.getAllCached().map((t) => t.id)).toEqual(['t1']);
  });
});

describe('cloudStore: never queries with an empty id', () => {
  it('hydrateOne("") returns null without touching the backend (Postgres would reject id=eq. as an invalid uuid)', async () => {
    fromCalls = 0;
    expect(await cloudStore.hydrateOne('')).toBeNull();
    expect(fromCalls).toBe(0);
  });
});

describe('cloudStore: optimistic writes only send events that actually changed', () => {
  it('sends save_event only for the event whose reference changed', async () => {
    state.events.set('ev2', { id: 'ev2', tournament_id: 't1', sport_id: 'tennis', event_type_key: 'mens_singles', name: 'Tennis', status: 'setup', version: 1, data: { players: [], matches: [] } });
    const t = await cloudStore.hydrateOne('t1');
    expect(t!.events).toHaveLength(2);

    // Mimic tournamentService.withEvent: only the touched event gets a new
    // object reference; the other one is passed through unchanged.
    const untouched = t!.events.find((e) => e.id === 'ev2')!;
    const touched = { ...t!.events.find((e) => e.id === 'ev1')!, status: 'completed' as const };
    const next = { ...t!, events: [touched, untouched] };

    await cloudStore.persist(next);
    expect(saveEventCalls).toHaveLength(1);
    expect(saveEventCalls[0].p_event_id).toBe('ev1');
    expect(saveEventCalls[0].p_expected_version).toBe(3);
  });

  it('updates the cache optimistically before the network call resolves', async () => {
    const t = await cloudStore.hydrateOne('t1');
    const touched = { ...t!.events[0], status: 'completed' as const };
    const next = { ...t!, events: [touched] };
    const p = cloudStore.persist(next);
    // synchronous read right after calling persist() — optimistic update already applied
    expect(cloudStore.getCached('t1')!.events[0].status).toBe('completed');
    await p;
  });
});

describe('cloudStore: version conflict reconciliation', () => {
  it('on conflict, discards the losing write and reloads server truth instead of clobbering it', async () => {
    const t = await cloudStore.hydrateOne('t1');
    // Someone else updates the row server-side first (version jumps to 4).
    state.events.get('ev1')!.version = 4;
    state.events.get('ev1')!.data = { players: [{ id: 'p1', name: 'A' }], matches: [{ id: 'm1' }], note: 'server-write' };

    const stale = { ...t!.events[0], status: 'completed' as const, note: 'my-stale-write' };
    const next = { ...t!, events: [stale] };

    let errorMsg = '';
    cloudStore.onSyncError((msg) => { errorMsg = msg; });
    await cloudStore.persist(next);

    expect(errorMsg).toMatch(/someone else/i);
    const reconciled = cloudStore.getCached('t1')!;
    expect((reconciled.events[0] as any).note).toBe('server-write'); // server truth wins, not the stale local write
  });
});

describe('cloudStore: removing a tournament goes through the owner-verified RPC, not a raw DELETE', () => {
  it('calls delete_tournament(p_tournament_id, p_reason) and only then drops the cache', async () => {
    await cloudStore.hydrateOne('t1');
    const r = await cloudStore.remove('t1', '  Duplicate entry ');
    expect(r).toEqual({ ok: true });
    expect(deleteTournamentCalls).toEqual([{ p_tournament_id: 't1', p_reason: 'Duplicate entry' }]);
    expect(cloudStore.getCached('t1')).toBeNull();
  });

  it('sends a null reason (never an empty string) when none or only whitespace is given', async () => {
    await cloudStore.hydrateOne('t1');
    await cloudStore.remove('t1', '   ');
    expect(deleteTournamentCalls[0].p_reason).toBeNull();
  });

  it('keeps the cached tournament and returns the server error when the RPC rejects (e.g. operator)', async () => {
    const supabaseClient = await import('@/services/supabaseClient');
    const rpcSpy = vi.spyOn(supabaseClient.supabase as any, 'rpc').mockImplementation((fn: string) =>
      fn === 'delete_tournament' ? Promise.resolve({ data: null, error: { message: 'Only the tournament owner can delete this tournament.' } }) : Promise.resolve({ data: null, error: null }));
    await cloudStore.hydrateOne('t1');
    await cloudStore.hydrateList();
    const r = await cloudStore.remove('t1');
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/only the tournament owner/i);
    expect(cloudStore.getCached('t1')).not.toBeNull();
    expect(cloudStore.getAllCached().map((t) => t.id)).toContain('t1');
    rpcSpy.mockRestore();
  });

  it('keeps the cached tournament and reports a network failure thrown by the client', async () => {
    const supabaseClient = await import('@/services/supabaseClient');
    const rpcSpy = vi.spyOn(supabaseClient.supabase as any, 'rpc').mockImplementation(() => Promise.reject(new Error('Failed to fetch')));
    await cloudStore.hydrateOne('t1');
    const r = await cloudStore.remove('t1');
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/network error/i);
    expect(cloudStore.getCached('t1')).not.toBeNull();
    rpcSpy.mockRestore();
  });

  it('does not remove anything from the cache while the RPC is still in flight', async () => {
    const supabaseClient = await import('@/services/supabaseClient');
    let release!: () => void;
    const gate = new Promise<void>((res) => { release = res; });
    const rpcSpy = vi.spyOn(supabaseClient.supabase as any, 'rpc').mockImplementation(async () => { await gate; return { data: null, error: null }; });
    await cloudStore.hydrateOne('t1');
    const pending = cloudStore.remove('t1');
    await Promise.resolve();
    expect(cloudStore.getCached('t1')).not.toBeNull();
    release();
    expect((await pending).ok).toBe(true);
    expect(cloudStore.getCached('t1')).toBeNull();
    rpcSpy.mockRestore();
  });

  it('rejects an over-long reason before calling the server', async () => {
    await cloudStore.hydrateOne('t1');
    const r = await cloudStore.remove('t1', 'x'.repeat(501));
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/too long/i);
    expect(deleteTournamentCalls).toHaveLength(0);
    expect(cloudStore.getCached('t1')).not.toBeNull();
  });
});

describe('cloudStore: correction reason is passed to save_event', () => {
  const changed = async () => {
    const t = await cloudStore.hydrateOne('t1');
    return { ...t!, events: [{ ...t!.events[0], status: 'completed' as const }] };
  };

  it('sends the trimmed reason as p_reason', async () => {
    await cloudStore.persist(await changed(), { reason: '  Wrong score entered by scorer.  ' });
    expect(saveEventCalls[0].p_reason).toBe('Wrong score entered by scorer.');
  });

  it('sends null for no / empty reason, and never sends any actor or role field', async () => {
    await cloudStore.persist(await changed(), { reason: '   ' });
    expect(saveEventCalls[0].p_reason).toBeNull();
    expect(Object.keys(saveEventCalls[0]).sort()).toEqual(['p_data', 'p_event_id', 'p_expected_version', 'p_reason', 'p_status']);
  });

  it('refuses an over-long reason client-side: no save_event call, error surfaced, server truth reloaded', async () => {
    let errorMsg = '';
    const off = cloudStore.onSyncError((m) => { errorMsg = m; });
    await cloudStore.persist(await changed(), { reason: 'x'.repeat(501) });
    off();
    expect(saveEventCalls).toHaveLength(0);
    expect(errorMsg).toMatch(/too long/i);
    expect(cloudStore.getCached('t1')!.events[0].status).toBe('active'); // not left optimistically changed
  });
});

describe('cloudStore: creating an event remotely', () => {
  it('stores a fresh event row and tracks its version for future saves', async () => {
    await cloudStore.createEventRemote('t1', {
      id: 'ev-new', tournamentId: 't1', sportId: 'badminton', eventTypeKey: 'mens_doubles', name: 'Doubles',
      status: 'setup', format: 'single-elimination', scoring: {} as any, players: [], pairs: [], teams: [], seeds: {}, draw: null, matches: [], ties: {}, createdAt: 'now',
    } as any);
    const t = await cloudStore.hydrateOne('t1');
    expect(t!.events.some((e) => e.id === 'ev-new')).toBe(true);
  });
});
