/**
 * Failed requests must never leave an optimistic change looking saved, and a failed load must never look like
 * "no data". Supabase is stubbed at the client boundary (tests only — production never uses a mock).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  offline: false,
  saveError: null as null | { message: string; code?: string },
  saved: [] as unknown[],
  members: true,
}));

vi.mock('@/services/supabaseClient', () => {
  const T = { id: 't1', code: 'ABC-2026-0001', name: 'Cup', description: '', location: 'Rajkot', start_date: null, end_date: null, status: 'active', is_public: true, created_at: 'n', updated_at: 'n' };
  const E = { id: 'ev1', tournament_id: 't1', sport_id: 'badminton', event_type_key: 'mens_singles', name: "Men's Singles", status: 'active', version: 3, data: { players: [{ id: 'p1', name: 'Server Name' }], matches: [] } };
  const netErr = () => ({ message: 'TypeError: Failed to fetch' });
  const res = (data: unknown) => (h.offline ? { data: null, error: netErr() } : { data, error: null });
  const thenable = (data: unknown) => ({ then: (ok: (v: unknown) => unknown) => Promise.resolve(res(data)).then(ok) });
  const from = (table: string) => ({
    select: () => ({
      eq: (col: string) => (table === 'tournaments'
        ? { maybeSingle: async () => res(T) }
        : table === 'events' ? thenable([E]) : thenable(h.members && col === 'user_id' ? [{ tournament_id: 't1' }] : [])),
      in: () => thenable(table === 'tournaments' ? [T] : [E]),
    }),
    update: () => ({ eq: async () => res(null) }),
  });
  const rpc = async (fn: string, args: unknown) => {
    if (h.offline) return { data: null, error: netErr() };
    if (fn === 'save_event') { if (h.saveError) return { data: null, error: h.saveError }; h.saved.push(args); return { data: 4, error: null }; }
    if (fn === 'search_public_tournaments') return { data: [T], error: null };
    if (fn === 'create_event') return { data: null, error: h.saveError };
    return { data: null, error: null };
  };
  return {
    supabaseEnabled: true,
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }), signInAnonymously: async () => ({ data: {}, error: null }), getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
      from, rpc, channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }),
    },
  };
});

import { cloudStore } from '@/services/cloudStore';
import { AppError } from '@/services/errors';
import type { Tournament } from '@/types/tournament';

const errors: string[] = [];
let off: () => void;
beforeEach(() => {
  h.offline = false; h.saveError = null; h.saved = []; h.members = true; errors.length = 0;
  off?.(); off = cloudStore.onSyncError((m) => errors.push(m));
});

const edited = (t: Tournament): Tournament => ({ ...t, events: t.events.map((e) => ({ ...e, players: [...e.players, { id: 'p2', name: 'Unsaved Newcomer' } as never] })) });
const names = (t: Tournament | null) => t?.events[0].players.map((p) => p.name);

describe('optimistic writes', () => {
  it('success: the change stays, is sent once, and nothing is reported', async () => {
    const t = (await cloudStore.hydrateOne('t1'))!;
    await cloudStore.persist(edited(t));
    expect(names(cloudStore.getCached('t1'))).toContain('Unsaved Newcomer');
    expect(h.saved).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it('OFFLINE write: reports "not saved" and ROLLS BACK — the unsaved change does not keep looking saved', async () => {
    const t = (await cloudStore.hydrateOne('t1'))!;
    h.offline = true;
    await cloudStore.persist(edited(t));
    expect(names(cloudStore.getCached('t1'))).toEqual(['Server Name']);
    expect(errors.some((m) => /^Network error — your change was not saved/.test(m))).toBe(true);
    expect(errors.filter((m) => /Network error/.test(m))).toHaveLength(1); // reconcile failure is not toasted a second time
  });

  it('after an offline failure, the next write (back online) uses the unchanged version and succeeds', async () => {
    const t = (await cloudStore.hydrateOne('t1'))!;
    h.offline = true; await cloudStore.persist(edited(t)); h.offline = false;
    await cloudStore.persist(edited(cloudStore.getCached('t1')!));
    expect(h.saved).toHaveLength(1);
    expect((h.saved[0] as { p_expected_version: number }).p_expected_version).toBe(3);
  });

  it('permission refusal: reports the server reason (not "network"), and the cache is reconciled to server truth', async () => {
    const t = (await cloudStore.hydrateOne('t1'))!;
    h.saveError = { message: 'Not authorized for this tournament.', code: 'P0001' };
    await cloudStore.persist(edited(t));
    expect(errors).toEqual(['Not authorized for this tournament.']);
    expect(names(cloudStore.getCached('t1'))).toEqual(['Server Name']);
  });

  it('version conflict: says someone else updated it and loads the latest', async () => {
    const t = (await cloudStore.hydrateOne('t1'))!;
    h.saveError = { message: 'version_conflict', code: 'P0001' };
    await cloudStore.persist(edited(t));
    expect(errors[0]).toMatch(/Someone else just updated this/);
    expect(names(cloudStore.getCached('t1'))).toEqual(['Server Name']);
  });

  it('database error: not shown as a network problem', async () => {
    const t = (await cloudStore.hydrateOne('t1'))!;
    h.saveError = { message: 'duplicate key value violates unique constraint', code: '23505' };
    await cloudStore.persist(edited(t));
    expect(errors[0]).toMatch(/server could not complete/i);
    expect(errors[0]).not.toMatch(/Network error/);
  });
});

describe('loads', () => {
  it('a failed "my tournaments" refresh keeps the last known list instead of blanking it, and says why', async () => {
    await cloudStore.hydrateList();
    expect(cloudStore.getAllCached()).toHaveLength(1);
    h.offline = true;
    await cloudStore.hydrateList();
    expect(cloudStore.getAllCached()).toHaveLength(1);
    expect(errors.some((m) => /^Network error/.test(m))).toBe(true);
  });

  it('a failed single-tournament load leaves the cache untouched', async () => {
    await cloudStore.hydrateOne('t1');
    h.offline = true;
    expect(await cloudStore.hydrateOne('t1')).toBeNull();
    expect(cloudStore.getCached('t1')).not.toBeNull();
  });
});

describe('public discovery', () => {
  it('a failed search THROWS a typed error — it is never returned as an empty list', async () => {
    h.offline = true;
    const err = await cloudStore.searchPublicTournaments('rajkot').catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.kind).toBe('network');
    expect(err.message).toMatch(/^Network error/);
  });
  it('and works again once the connection returns', async () => {
    h.offline = true; await cloudStore.searchPublicTournaments().catch(() => 0); h.offline = false;
    expect((await cloudStore.searchPublicTournaments('rajkot')).map((t) => t.name)).toEqual(['Cup']);
  });
});

describe('event creation', () => {
  it('createEventRemote reports failure instead of pretending the event exists', async () => {
    h.saveError = { message: 'Only the owner can add events.', code: 'P0001' };
    const r = await cloudStore.createEventRemote('t1', { id: 'e9', tournamentId: 't1', sportId: 'badminton', eventTypeKey: 'mens_singles', name: 'X', status: 'draft' } as never);
    expect(r.ok).toBe(false);
    expect(r.error).toBe('Only the owner can add events.');
  });
});
