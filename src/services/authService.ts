import { supabase, supabaseEnabled } from './supabaseClient';
import { AppError, classifyError, describeError, isTransient } from './errors';

/**
 * Identity for TourneyHQ is intentionally lightweight: every visitor gets a
 * Supabase anonymous session (one per browser, persisted by supabase-js),
 * and *authorization* comes entirely from tournament_members rows granted
 * by the RPCs below — never from "having an account". An operator never
 * creates a normal user; they just prove they know a tournament's code +
 * password once, and that session keeps its membership from then on.
 */

let ready: Promise<void> | null = null;

/** One attempt at establishing identity. Never replaces a stored session just because reading it failed. */
async function initSession(): Promise<void> {
  if (!supabase) return;
  let got;
  try { got = await supabase.auth.getSession(); }
  catch (err) { throw new AppError(classifyError(err).kind, describeError(err), err); }
  if (got.error) {
    // Reading/refreshing the stored session failed (often a transient network problem). Do NOT fall
    // through to signInAnonymously(): that would swap the user's identity and silently drop the
    // operator/owner membership attached to the existing session.
    throw new AppError(classifyError(got.error).kind, describeError(got.error), got.error);
  }
  if (got.data.session) return; // valid existing session — reuse it
  let signed;
  try { signed = await supabase.auth.signInAnonymously(); }
  catch (err) { throw new AppError(classifyError(err).kind, describeError(err), err); }
  if (signed.error) throw new AppError(classifyError(signed.error).kind, describeError(signed.error), signed.error);
}

/**
 * Ensures the current browser has an (anonymous) Supabase session. Call before any RPC.
 *
 * Concurrent callers share ONE in-flight attempt. A failed attempt is forgotten as soon as it
 * settles, so the next call tries again (transient network failures must not poison the page
 * until a hard reload). A successful attempt is cached for the life of the page.
 */
export function ensureSession(): Promise<void> {
  if (!supabaseEnabled || !supabase) return Promise.resolve();
  if (!ready) {
    const attempt: Promise<void> = initSession().catch((err) => {
      if (ready === attempt) ready = null;
      throw err;
    });
    ready = attempt;
  }
  return ready;
}

/** Forget the cached initialisation so the next ensureSession() re-checks the stored session. */
export function invalidateSession(): void { ready = null; }

export interface RpcResult<T> { data?: T; error?: string }

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<RpcResult<T>> {
  if (!supabaseEnabled || !supabase) return { error: 'Cloud sync is not configured for this deployment.' };
  const attempt = async () => {
    await ensureSession();
    return supabase!.rpc(fn, args);
  };
  try {
    let { data, error } = await attempt();
    if (error && classifyError(error).kind === 'auth') {
      // Expired/missing token: re-check the session once and retry. (Not a credentials bypass —
      // the RPC still re-derives the caller from the session, so authorization is unchanged.)
      invalidateSession();
      ({ data, error } = await attempt());
    }
    if (error) {
      const raw = `${(error as { code?: string }).code ?? ''} ${(error as { message?: string }).message ?? ''}`;
      if (fn === 'create_tournament_with_events' && /PGRST202|Could not find the function|schema cache/i.test(raw)) {
        return { error: 'The database is missing migration 0008 (atomic tournament creation). Apply supabase/migrations/0008_atomic_tournament_creation.sql in the Supabase SQL editor, then try again — nothing was created.' };
      }
      return { error: describeError(error, 'write') };
    }
    return { data: data as T };
  } catch (err) {
    return { error: describeError(err, 'write') };
  }
}

export interface TournamentRef { id: string; code: string }

export const accessService = {
  /** Owner: create a tournament and become its owner. Returns the code and a ONE-TIME owner recovery secret. */
  createTournament(details: { name: string; description: string; location: string; startDate: string; endDate: string }, accessPassword: string, ownerSecret: string) {
    return rpc<TournamentRef[]>('create_tournament', {
      p_name: details.name, p_description: details.description, p_location: details.location,
      p_start_date: details.startDate || null, p_end_date: details.endDate || null,
      p_access_password: accessPassword, p_owner_secret: ownerSecret,
    }).then((r) => (r.data ? { data: r.data[0] } : { error: r.error }));
  },

  /** Owner: create the tournament AND all its events in ONE database transaction.
   *  `requestId` is an idempotency key: re-sending the same id (a retry after a lost response)
   *  returns the already-created tournament instead of creating another. */
  createTournamentWithEvents(a: {
    requestId: string; details: { name: string; description: string; location: string; startDate: string; endDate: string };
    isPublic: boolean; accessPassword: string; ownerSecret: string; events: unknown[];
  }) {
    return rpc<{ tournament_id: string; tournament_code: string; was_created: boolean }[]>('create_tournament_with_events', {
      p_request_id: a.requestId, p_name: a.details.name, p_description: a.details.description, p_location: a.details.location,
      p_start_date: a.details.startDate || null, p_end_date: a.details.endDate || null, p_is_public: a.isPublic,
      p_access_password: a.accessPassword, p_owner_secret: a.ownerSecret, p_events: a.events,
    }).then((r) => (r.data?.[0] ? { data: { id: r.data[0].tournament_id, code: r.data[0].tournament_code, wasCreated: r.data[0].was_created } } : { error: r.error ?? 'Could not create the tournament.' }));
  },

  /** Operator: code + shared password → OPERATOR access on this device. */
  joinTournament(code: string, password: string) {
    return rpc<string>('join_tournament', { p_code: code.trim().toUpperCase(), p_password: password });
  },

  /** Owner recovery on a new device: code + the one-time owner secret shown at creation. */
  claimOwner(code: string, ownerSecret: string) {
    return rpc<string>('claim_owner', { p_code: code.trim().toUpperCase(), p_owner_secret: ownerSecret });
  },

  changePassword(tournamentId: string, newPassword: string) {
    return rpc<null>('change_tournament_password', { p_tournament_id: tournamentId, p_new_password: newPassword });
  },

  revokeOperator(tournamentId: string, userId: string) {
    return rpc<null>('revoke_operator', { p_tournament_id: tournamentId, p_user_id: userId });
  },

  lockTournament(tournamentId: string, locked: boolean) {
    return rpc<null>('lock_tournament', { p_tournament_id: tournamentId, p_locked: locked });
  },

  /** Public code → id lookup (no password needed) — the /join "just view" path, and search-by-code generally. */
  async resolveCode(code: string): Promise<RpcResult<string>> {
    if (!supabaseEnabled || !supabase) return { error: 'Cloud sync is not configured for this deployment.' };
    try {
      await ensureSession();
      const { data, error } = await supabase.from('tournaments').select('id').eq('code', code.trim().toUpperCase()).maybeSingle();
      if (error) return { error: describeError(error) };
      if (!data) return { error: 'Tournament code not found.' };
      return { data: data.id };
    } catch (err) {
      return { error: describeError(err) };
    }
  },

  /** Ends this browser's session (cloud mode only) — clears the local Supabase session so a reload starts fresh. */
  async signOutDevice(): Promise<void> {
    if (supabase) await supabase.auth.signOut();
    invalidateSession(); // next call must establish a fresh session instead of trusting the cached one
  },
};

export type TournamentRole = 'owner' | 'operator' | 'viewer';

export interface MemberInfo { userId: string; role: 'owner' | 'operator'; label: string; isMe: boolean }

/** Reads this session's role for a tournament, and (if a member) the full roster.
 *  On failure it resolves with `error` set (role falls back to the safe read-only 'viewer') so the UI can say
 *  "could not verify your access" instead of silently showing a viewer view or spinning forever. */
export async function getMembership(tournamentId: string): Promise<{ role: TournamentRole; members: MemberInfo[]; error?: string }> {
  if (!supabaseEnabled || !supabase) return { role: 'owner', members: [] }; // offline mode: single local operator is always "owner"
  try {
    await ensureSession();
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr) return { role: 'viewer', members: [], error: describeError(userErr) };
    const myId = userData.user?.id;
    const { data, error } = await supabase.from('tournament_members').select('user_id, role, label').eq('tournament_id', tournamentId);
    if (error || !data) return { role: 'viewer', members: [], error: describeError(error ?? 'No data') };
    const mine = data.find((m) => m.user_id === myId);
    return {
      role: (mine?.role as TournamentRole) ?? 'viewer',
      members: data.filter((m) => m.role !== 'viewer').map((m) => ({ userId: m.user_id, role: m.role as 'owner' | 'operator', label: m.label, isMe: m.user_id === myId })),
    };
  } catch (err) {
    return { role: 'viewer', members: [], error: describeError(err) };
  }
}

export { isTransient };
