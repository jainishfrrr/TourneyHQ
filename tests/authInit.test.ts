/**
 * Regression: ensureSession() used to cache its Promise forever, so one failed getSession()/signInAnonymously()
 * (a flaky network at page load) made every later call fail until a hard reload — surfacing as
 * "Network error — check your connection and try again." Mocks exist ONLY in this test file.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  getSession: vi.fn(), signInAnonymously: vi.fn(), getUser: vi.fn(), rpc: vi.fn(), from: vi.fn(), signOut: vi.fn(),
}));
vi.mock('@/services/supabaseClient', () => ({
  supabaseEnabled: true,
  supabase: { auth: { getSession: h.getSession, signInAnonymously: h.signInAnonymously, getUser: h.getUser, signOut: h.signOut }, rpc: h.rpc, from: h.from },
}));

import { accessService, ensureSession, getMembership, invalidateSession } from '@/services/authService';
import { classifyError, describeError } from '@/services/errors';

const netErr = () => Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 });
const ok = { data: { session: { user: { id: 'u1' } } }, error: null };
const none = { data: { session: null }, error: null };

beforeEach(() => {
  Object.values(h).forEach((f) => f.mockReset());
  invalidateSession();
  h.signInAnonymously.mockResolvedValue({ data: {}, error: null });
});

describe('ensureSession — retry after failure', () => {
  it('a failed anonymous sign-in is NOT cached: the next call tries again and succeeds', async () => {
    h.getSession.mockResolvedValue(none);
    h.signInAnonymously.mockResolvedValueOnce({ data: {}, error: netErr() }).mockResolvedValueOnce({ data: {}, error: null });
    await expect(ensureSession()).rejects.toThrow(/Network error/);
    await expect(ensureSession()).resolves.toBeUndefined();
    expect(h.signInAnonymously).toHaveBeenCalledTimes(2);
  });

  it('a getSession() that throws (offline at page load) is retried on the next call', async () => {
    h.getSession.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ok);
    await expect(ensureSession()).rejects.toThrow(/Network error/);
    await expect(ensureSession()).resolves.toBeUndefined();
    expect(h.getSession).toHaveBeenCalledTimes(2);
  });

  it('after a success the result is cached — no further auth calls', async () => {
    h.getSession.mockResolvedValue(ok);
    await ensureSession(); await ensureSession(); await ensureSession();
    expect(h.getSession).toHaveBeenCalledTimes(1);
  });
});

describe('ensureSession — concurrency', () => {
  it('many simultaneous callers share ONE initialisation attempt', async () => {
    let release!: () => void;
    h.getSession.mockImplementation(() => new Promise((res) => { release = () => res(none); }));
    const calls = Array.from({ length: 6 }, () => ensureSession());
    await Promise.resolve();
    release();
    await Promise.all(calls);
    expect(h.getSession).toHaveBeenCalledTimes(1);
    expect(h.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('when the shared attempt fails every waiter sees the failure, and the NEXT call starts a fresh attempt', async () => {
    h.getSession.mockResolvedValue(none);
    h.signInAnonymously.mockResolvedValueOnce({ data: {}, error: netErr() });
    const results = await Promise.allSettled([ensureSession(), ensureSession(), ensureSession()]);
    expect(results.every((r) => r.status === 'rejected')).toBe(true);
    expect(h.signInAnonymously).toHaveBeenCalledTimes(1);
    await expect(ensureSession()).resolves.toBeUndefined();
    expect(h.signInAnonymously).toHaveBeenCalledTimes(2);
  });
});

describe('ensureSession — existing sessions are preserved', () => {
  it('reuses a valid stored session and never signs in anonymously', async () => {
    h.getSession.mockResolvedValue(ok);
    await ensureSession();
    expect(h.signInAnonymously).not.toHaveBeenCalled();
  });

  it('if the stored session cannot be READ (error), it does not mint a new anonymous identity over it', async () => {
    h.getSession.mockResolvedValue({ data: { session: null }, error: netErr() });
    await expect(ensureSession()).rejects.toThrow(/Network error/);
    expect(h.signInAnonymously).not.toHaveBeenCalled();   // would have orphaned the operator/owner membership
  });
});

describe('error kinds are distinguished', () => {
  const cases: [string, unknown, string][] = [
    ['network (fetch TypeError)', new TypeError('Failed to fetch'), 'network'],
    ['network (auth retryable)', netErr(), 'network'],
    ['network (gateway 503)', { message: 'Service Unavailable', status: 503 }, 'network'],
    ['auth (expired JWT)', { message: 'JWT expired', code: 'PGRST301' }, 'auth'],
    ['auth (sign-in required)', { message: 'Sign-in required.', code: 'P0001' }, 'auth'],
    ['authorization (RLS 42501)', { message: 'new row violates row-level security policy', code: '42501' }, 'authorization'],
    ['authorization (RPC text)', { message: 'Not authorized for this tournament.', code: 'P0001' }, 'authorization'],
    ['authorization (owner only)', { message: 'Only the tournament owner can delete this tournament.', code: 'P0001' }, 'authorization'],
    ['conflict', { message: 'version_conflict', code: 'P0001' }, 'conflict'],
    ['validation (wrong password)', { message: 'Incorrect password.', code: 'P0001' }, 'validation'],
    ['database (unique violation)', { message: 'duplicate key value violates unique constraint "x"', code: '23505' }, 'database'],
  ];
  it.each(cases)('%s', (_n, err, kind) => { expect(classifyError(err).kind).toBe(kind); });

  it('only real network failures say "Network error"', () => {
    for (const [, err, kind] of cases) {
      expect(/^Network error/.test(describeError(err))).toBe(kind === 'network');
    }
  });

  it('a disabled-anonymous-sign-in project gets a specific, actionable message', () => {
    expect(describeError({ name: 'AuthApiError', status: 422, message: 'Anonymous sign-ins are disabled' })).toMatch(/anonymous sign-ins are disabled in Supabase/i);
  });
});

describe('RPC calls (accessService)', () => {
  it('recovers on retry after a transient network failure at session start', async () => {
    h.getSession.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(ok);
    h.rpc.mockResolvedValue({ data: 'tid-1', error: null });
    const first = await accessService.joinTournament('abc', 'pw12');
    expect(first.error).toMatch(/^Network error/);
    expect(h.rpc).not.toHaveBeenCalled();
    const second = await accessService.joinTournament('abc', 'pw12');
    expect(second).toEqual({ data: 'tid-1' });
  });

  it('an expired token is re-checked and the RPC retried exactly once', async () => {
    h.getSession.mockResolvedValue(ok);
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'JWT expired', code: 'PGRST301' } }).mockResolvedValueOnce({ data: 'tid-2', error: null });
    expect(await accessService.joinTournament('abc', 'pw12')).toEqual({ data: 'tid-2' });
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it('a persistent auth failure is reported as a session problem after one retry (no loop)', async () => {
    h.getSession.mockResolvedValue(ok);
    h.rpc.mockResolvedValue({ data: null, error: { message: 'JWT expired', code: 'PGRST301' } });
    const r = await accessService.joinTournament('abc', 'pw12');
    expect(h.rpc).toHaveBeenCalledTimes(2);
    expect(r.error).toMatch(/session could not be verified/i);
  });

  it('authorization, validation and database errors are NOT reported as network errors, and are never retried', async () => {
    h.getSession.mockResolvedValue(ok);
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Not authorized for this tournament.', code: 'P0001' } });
    expect((await accessService.lockTournament('t', true)).error).toBe('Not authorized for this tournament.');
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Incorrect password.', code: 'P0001' } });
    expect((await accessService.joinTournament('a', 'b')).error).toBe('Incorrect password.');
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'duplicate key value violates unique constraint', code: '23505' } });
    expect((await accessService.changePassword('t', 'pw12')).error).toMatch(/server could not complete/i);
    expect(h.rpc).toHaveBeenCalledTimes(3);
  });
});

describe('getMembership', () => {
  it('resolves with an error (and the safe read-only role) instead of throwing or hanging when the session cannot start', async () => {
    h.getSession.mockRejectedValue(new TypeError('Failed to fetch'));
    const r = await getMembership('t1');
    expect(r.role).toBe('viewer');
    expect(r.error).toMatch(/^Network error/);
  });
  it('reports a membership query failure rather than silently looking like a viewer', async () => {
    h.getSession.mockResolvedValue(ok);
    h.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    h.from.mockReturnValue({ select: () => ({ eq: async () => ({ data: null, error: { message: 'JWT expired', code: 'PGRST301' } }) }) });
    const r = await getMembership('t1');
    expect(r.error).toMatch(/session could not be verified/i);
  });
});
