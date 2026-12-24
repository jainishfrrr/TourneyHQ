/**
 * "Create & Start All" regression tests. The Supabase client is stubbed at its boundary (TESTS ONLY — production never
 * uses a mock). The real atomic/idempotent behaviour of create_tournament_with_events is proven against the actual
 * migration SQL in supabase/tests/creation.mjs; here we prove the CLIENT uses it correctly.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  calls: [] as { fn: string; args: Record<string, unknown> }[],
  failNext: null as null | { code?: string; message: string },
  hydrateFails: false,
  seen: new Map<string, { id: string; code: string }>(),
  authed: true,
  tid: 'srv-t1',
}));

vi.mock('@/services/supabaseClient', () => {
  const T = { get id() { return h.tid; }, code: 'ABC-2026-0001', name: 'Cup', description: '', location: 'Rajkot', start_date: null, end_date: null, status: 'active', is_public: false, created_at: 'n', updated_at: 'n' };
  const thenable = (data: unknown) => ({ then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => (h.hydrateFails ? Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }) : Promise.resolve({ data, error: null })).then(ok, bad) });
  const from = (table: string) => ({
    select: () => ({
      eq: (col: string) => (table === 'tournaments' ? { maybeSingle: async () => (h.hydrateFails ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : { data: T, error: null }) } : table === 'events' ? thenable([]) : thenable(col === 'user_id' ? [{ tournament_id: 'srv-t1' }] : [])),
      in: () => thenable(table === 'tournaments' ? [T] : []),
    }),
  });
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    h.calls.push({ fn, args });
    if (fn !== 'create_tournament_with_events') return { data: null, error: null };
    if (h.failNext) { const e = h.failNext; h.failNext = null; return { data: null, error: e }; }
    const key = String(args.p_request_id);
    const prior = h.seen.get(key);
    if (prior) return { data: [{ tournament_id: prior.id, tournament_code: prior.code, was_created: false }], error: null };
    const row = { id: h.tid, code: 'ABC-2026-0001' };
    h.seen.set(key, row);
    return { data: [{ tournament_id: row.id, tournament_code: row.code, was_created: true }], error: null };
  };
  return {
    supabaseEnabled: true,
    supabase: {
      auth: { getSession: async () => ({ data: { session: h.authed ? { user: { id: 'u1' } } : null }, error: null }), signInAnonymously: async () => ({ data: {}, error: { message: 'anonymous sign-ins are disabled' } }), getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
      from, rpc, channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }),
    },
  };
});

import { tournamentService } from '@/services/tournamentService';
import { createEvent } from '@/services/eventService';
import { uuidv4 } from '@/utils/id';
import { invalidateSession } from '@/services/authService';

const details = { name: 'Cup', description: '', location: 'Rajkot', startDate: '', endDate: '' };
const ev = (i: number) => ({ ...createEvent('tmp', 'badminton', 'mens_singles'), id: `ev_fixed_${i}` });
const creates = () => h.calls.filter((c) => c.fn === 'create_tournament_with_events');

beforeEach(() => { h.tid = 'srv-t1'; invalidateSession(); h.calls = []; h.failNext = null; h.hydrateFails = false; h.seen.clear(); h.authed = true; });

describe('createOnline — single atomic call', () => {
  it('single event: ONE rpc carrying the event; the legacy multi-step RPCs are never used', async () => {
    const r = await tournamentService.createOnline(details, [ev(1)], 'pass1', 'secret1');
    expect(r.error).toBeUndefined();
    expect(r.code).toBe('ABC-2026-0001');
    expect(r.tournamentId).toBe('srv-t1');
    expect(creates()).toHaveLength(1);
    expect((creates()[0].args.p_events as unknown[])).toHaveLength(1);
    expect(h.calls.some((c) => c.fn === 'create_tournament' || c.fn === 'create_event')).toBe(false);
  });

  it('multiple events: all events travel in the same single call, in order, with unique ids', async () => {
    await tournamentService.createOnline(details, [ev(1), ev(2), ev(3)], 'pass1', 'secret1');
    expect(creates()).toHaveLength(1);
    const ids = (creates()[0].args.p_events as { id: string }[]).map((e) => e.id);
    expect(ids).toEqual(['ev_fixed_1', 'ev_fixed_2', 'ev_fixed_3']);
    expect(new Set(ids).size).toBe(3);
  });

  it('sequential creations use different request ids (they are different tournaments)', async () => {
    await tournamentService.createOnline(details, [ev(1)], 'p1', 's1');
    await tournamentService.createOnline(details, [ev(1)], 'p1', 's1');
    const [a, b] = creates().map((c) => c.args.p_request_id);
    expect(a).not.toBe(b);
  });

  it('public / private flag is sent; default is private', async () => {
    await tournamentService.createOnline(details, [], 'pass1', 's1');
    await tournamentService.createOnline(details, [], 'pass1', 's1', uuidv4(), true);
    expect(creates().map((c) => c.args.p_is_public)).toEqual([false, true]);
  });
});

describe('failure and safe retry', () => {
  it('a failed attempt reports the error, and a retry with the SAME request id is recognised as the same creation', async () => {
    const id = uuidv4();
    h.failNext = { message: 'TypeError: Failed to fetch' };
    const first = await tournamentService.createOnline(details, [ev(1), ev(2)], 'pass1', 'secret1', id);
    expect(first.error).toBeTruthy();
    expect(first.code).toBeUndefined();
    const second = await tournamentService.createOnline(details, [ev(1), ev(2)], 'pass1', 'secret1', id);
    expect(second.error).toBeUndefined();
    expect(second.code).toBe('ABC-2026-0001');
    const third = await tournamentService.createOnline(details, [ev(1), ev(2)], 'pass1', 'secret1', id);
    expect(third.tournamentId).toBe(second.tournamentId); // a further retry returns the same tournament
    expect(new Set(creates().map((c) => c.args.p_request_id)).size).toBe(1);
  });

  it('read-back failure after a successful create is a WARNING — the code is still returned (this was the production trigger)', async () => {
    h.hydrateFails = true; h.tid = 'srv-never-loaded'; // an id the client cache has not seen
    const r = await tournamentService.createOnline(details, [ev(1)], 'pass1', 'secret1');
    expect(r.error).toBeUndefined();
    expect(r.code).toBe('ABC-2026-0001');
    expect(r.tournamentId).toBe('srv-never-loaded');
    expect(r.warning).toMatch(/created/i);
  });

  it('database not migrated (function missing) gives an actionable message, not a silent fallback', async () => {
    h.failNext = { code: 'PGRST202', message: 'Could not find the function public.create_tournament_with_events(...) in the schema cache' };
    const r = await tournamentService.createOnline(details, [ev(1)], 'pass1', 'secret1');
    expect(r.error).toMatch(/0008_atomic_tournament_creation\.sql/);
    expect(r.error).toMatch(/nothing was created/i);
    expect(h.calls.some((c) => c.fn === 'create_tournament' || c.fn === 'create_event')).toBe(false);
  });

  it('server-side rejection (duplicate event id) surfaces the server message and creates nothing client-side', async () => {
    h.failNext = { code: 'P0001', message: 'Event id "ev_fixed_1" is already in use by another tournament.' };
    const r = await tournamentService.createOnline(details, [ev(1)], 'pass1', 'secret1');
    expect(r.error).toBeTruthy();
    expect(r.code).toBeUndefined();
  });

  it('unauthorized: with no session and sign-in refused, no creation RPC is sent', async () => {
    h.authed = false;
    const r = await tournamentService.createOnline(details, [ev(1)], 'pass1', 'secret1');
    expect(r.error).toBeTruthy();
    expect(creates()).toHaveLength(0);
  });
});

describe('uuidv4', () => {
  it('produces distinct RFC-4122 v4 ids', () => {
    const a = uuidv4(), b = uuidv4();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });
});
