import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import { ensureSession } from './authService';
import { AppError, classifyError, describeError } from './errors';
import type { Tournament, TournamentStatus } from '@/types/tournament';
import { SCHEMA_VERSION } from '@/types/tournament';
import type { SportEvent } from '@/types/event';
import { computeStatus } from './tournamentService';
import { normalizeReason } from '@/utils/validators';

/**
 * The live, network-backed half of storage. Keeps an in-memory mirror of
 * every tournament this session has fetched, hydrated from Supabase and
 * kept current via Realtime — so the rest of the app (tournamentService,
 * eventService, every hook and page) can keep reading storageService
 * *synchronously*, exactly as it did against localStorage. Nothing about
 * the bracket/scoring/team-tie engine changes: this module only decides
 * what gets persisted, when, and how conflicts are resolved.
 */

interface Row { id: string; code: string; name: string; description: string; location: string; start_date: string | null; end_date: string | null; status: string; is_public?: boolean; created_at: string; updated_at: string }

/** Explicit column list — never '*'. access_password_hash / owner_secret_hash /
 *  created_by are deliberately excluded (the app never reads them client-side,
 *  and as of migration 0003 anon/authenticated no longer even have column-level
 *  SELECT on the hash columns — this list matches that grant). */
const TOURNAMENT_COLUMNS = 'id, code, name, description, location, start_date, end_date, status, is_public, created_at, updated_at';
interface EventRow { id: string; tournament_id: string; sport_id: string; event_type_key: string; name: string; status: string; version: number; data: SportEvent }

export interface PersistOptions { /** Optional reason for an owner correction of a finalized result (max 500 chars). */ reason?: string }

const tournaments = new Map<string, Tournament>();
const codes = new Map<string, string>();          // tournamentId -> code
const locked = new Map<string, boolean>();          // tournamentId -> server lock flag
const versions = new Map<string, number>();         // eventId -> version last seen from the server
let myList: Tournament[] = [];

const listeners = new Set<() => void>();
export const subscribe = (fn: () => void): (() => void) => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = () => listeners.forEach((fn) => fn());

const errorListeners = new Set<(msg: string) => void>();
export const onSyncError = (fn: (msg: string) => void): (() => void) => { errorListeners.add(fn); return () => errorListeners.delete(fn); };
const reportError = (msg: string) => errorListeners.forEach((fn) => fn(msg));

const channels = new Map<string, RealtimeChannel>();

function assemble(row: Row, eventRows: EventRow[]): Tournament {
  const events = eventRows.map((r) => ({ ...r.data, id: r.id, tournamentId: r.tournament_id, sportId: r.sport_id as SportEvent['sportId'], eventTypeKey: r.event_type_key, name: r.name, status: r.status as SportEvent['status'] }));
  eventRows.forEach((r) => versions.set(r.id, r.version));
  const derived = computeStatus(events);
  const status: TournamentStatus = row.status === 'locked' ? derived : derived;
  return {
    id: row.id, schemaVersion: SCHEMA_VERSION, name: row.name, description: row.description, location: row.location,
    startDate: row.start_date ?? '', endDate: row.end_date ?? '', sportIds: [...new Set(events.map((e) => e.sportId))],
    events, status, isPublic: row.is_public ?? false, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function put(row: Row, eventRows: EventRow[]) {
  codes.set(row.id, row.code);
  locked.set(row.id, row.status === 'locked');
  tournaments.set(row.id, assemble(row, eventRows));
}

/** Loads one tournament into the cache. On ANY failure the existing cache entry is left untouched and null is returned
 *  (never a half-written entry). `silent` suppresses the toast when the caller already reports its own failure. */
async function fetchOne(id: string, silent = false): Promise<Tournament | null> {
  if (!supabase || !id) return null; // never query with an empty id (Postgres: invalid uuid → error toast)
  try {
    await ensureSession();
    const [{ data: t, error: e1 }, { data: evs, error: e2 }] = await Promise.all([
      supabase.from('tournaments').select(TOURNAMENT_COLUMNS).eq('id', id).maybeSingle(),
      supabase.from('events').select('*').eq('tournament_id', id),
    ]);
    if (e1) { if (!silent) reportError(describeError(e1)); return null; }
    if (!t) return null;
    if (e2) { if (!silent) reportError(describeError(e2)); return null; } // don't cache a tournament with its events missing
    put(t as Row, (evs ?? []) as EventRow[]);
    return tournaments.get(id) ?? null;
  } catch (err) {
    if (!silent) reportError(describeError(err));
    return null;
  }
}

/** "My tournaments": every tournament this session is a member (owner/operator) of.
 *  Returns null (not []) when the load FAILED, so the caller keeps showing the last known list instead of an empty one. */
async function fetchMine(): Promise<Tournament[] | null> {
  if (!supabase) return [];
  try {
    await ensureSession();
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr) { reportError(describeError(userErr)); return null; }
    const uid = userData.user?.id;
    if (!uid) return [];
    const { data: memberships, error } = await supabase.from('tournament_members').select('tournament_id').eq('user_id', uid);
    if (error) { reportError(describeError(error)); return null; }
    const ids = [...new Set((memberships ?? []).map((m) => m.tournament_id))];
    if (ids.length === 0) return [];
    const [{ data: rows, error: e1 }, { data: evs, error: e2 }] = await Promise.all([
      supabase.from('tournaments').select(TOURNAMENT_COLUMNS).in('id', ids),
      supabase.from('events').select('*').in('tournament_id', ids),
    ]);
    if (e1 || e2) { reportError(describeError(e1 ?? e2)); return null; }
    for (const row of (rows ?? []) as Row[]) {
      put(row, ((evs ?? []) as EventRow[]).filter((e) => e.tournament_id === row.id));
    }
    return ids.map((id) => tournaments.get(id)).filter((t): t is Tournament => !!t)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (err) {
    reportError(describeError(err));
    return null;
  }
}

function ensureSubscription(tournamentId: string) {
  if (!supabase || channels.has(tournamentId)) return;
  const channel = supabase
    .channel(`tournament:${tournamentId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `tournament_id=eq.${tournamentId}` }, () => {
      fetchOne(tournamentId).then(() => notify());
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments', filter: `id=eq.${tournamentId}` }, () => {
      fetchOne(tournamentId).then(() => notify());
    })
    .subscribe();
  channels.set(tournamentId, channel);
}

export const cloudStore = {
  subscribe, onSyncError,
  getAllCached: (): Tournament[] => myList,
  getCached: (id: string): Tournament | null => tournaments.get(id) ?? null,
  getCode: (id: string): string | undefined => codes.get(id),
  isLocked: (id: string): boolean => locked.get(id) ?? false,

  async hydrateList(): Promise<void> {
    const mine = await fetchMine();
    if (mine) myList = mine; // on failure keep the last known list rather than blanking the dashboard
    myList.forEach((t) => ensureSubscription(t.id));
    notify();
  },

  async hydrateOne(id: string): Promise<Tournament | null> {
    const t = await fetchOne(id);
    if (t) ensureSubscription(id);
    notify();
    return t;
  },

  registerCreated(row: Row, eventRows: EventRow[]) {
    put(row, eventRows);
    ensureSubscription(row.id);
    notify();
  },

  /** Optimistic write-through for one tournament's full state. Diffs against the
   *  cache by reference (the engine always returns fresh objects for anything
   *  that changed, and passes through unchanged references otherwise — see
   *  tournamentService.withEvent), so only genuinely-changed events are sent. */
  async persist(next: Tournament, opts?: PersistOptions): Promise<void> {
    if (!supabase) return;
    // Optional owner-correction reason, validated BEFORE the optimistic update so an
    // invalid one can never leave the UI showing a change that was never saved. The
    // database re-validates independently (migration 0005) and only records it on an
    // owner correction of a finalized match; the acting user/role always come from
    // the DB session, never from this client.
    const reasonCheck = normalizeReason(opts?.reason);
    if (reasonCheck.error) { reportError(reasonCheck.error); await this.hydrateOne(next.id); return; }
    const reason = reasonCheck.value;

    const prev = tournaments.get(next.id);
    const versionsBefore = new Map(versions);
    tournaments.set(next.id, next); // optimistic
    notify();

    /** A write failed: tell the user, then make the cache match the SERVER again. If the server can't be reached to
     *  reconcile, roll back to the last state we know was saved — an unsaved change must never keep looking saved. */
    const fail = async (err: unknown) => {
      reportError(describeError(err, 'write'));
      const fresh = await fetchOne(next.id, true);
      if (!fresh) {
        if (prev) tournaments.set(next.id, prev); else tournaments.delete(next.id);
        // events already saved earlier in THIS call keep their old version numbers, so the next save conflicts
        // and reloads server truth instead of silently overwriting what was saved.
        for (const [k, v] of versionsBefore) versions.set(k, v);
      }
      notify();
    };

    try {
      await ensureSession();
      const changedEvents = next.events.filter((e) => !prev || prev.events.find((p) => p.id === e.id) !== e);
      const removedIds = (prev?.events ?? []).filter((p) => !next.events.some((e) => e.id === p.id)).map((p) => p.id);

      if (prev && (prev.name !== next.name || prev.description !== next.description || prev.location !== next.location || prev.startDate !== next.startDate || prev.endDate !== next.endDate || !!prev.isPublic !== !!next.isPublic)) {
        const { error } = await supabase.from('tournaments').update({
          name: next.name, description: next.description, location: next.location,
          start_date: next.startDate || null, end_date: next.endDate || null, is_public: !!next.isPublic,
        }).eq('id', next.id);
        if (error) return await fail(error);
      }

      for (const ev of changedEvents) {
        const expected = versions.get(ev.id) ?? 1;
        const { id, tournamentId, sportId, eventTypeKey, name, status, ...rest } = ev;
        const { data, error } = await supabase.rpc('save_event', {
          p_event_id: id, p_expected_version: expected, p_data: { ...rest, id, tournamentId, sportId, eventTypeKey, name, status }, p_status: status,
          p_reason: reason,
        });
        if (error) return await fail(error);
        versions.set(id, data as number);
      }

      for (const id of removedIds) {
        const { error } = await supabase.rpc('delete_event', { p_event_id: id });
        if (error) return await fail(error);
      }
    } catch (err) {
      await fail(err);
    }
  },

  /** Creates one event on the server. Resolves with ok:false (and reports the error) instead of leaving a local-only event. */
  async createEventRemote(tournamentId: string, event: SportEvent): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) return { ok: true };
    const { id, tournamentId: tid, sportId, eventTypeKey, name, status, ...rest } = event;
    try {
      await ensureSession();
      const { error } = await supabase.rpc('create_event', {
        p_event_id: id, p_tournament_id: tournamentId, p_sport_id: sportId, p_event_type_key: eventTypeKey, p_name: name,
        p_data: { ...rest, id, tournamentId: tid, sportId, eventTypeKey, name, status },
      });
      if (error) { const msg = describeError(error, 'write'); reportError(msg); return { ok: false, error: msg }; }
      versions.set(id, 1);
      return { ok: true };
    } catch (err) {
      const msg = describeError(err, 'write'); reportError(msg); return { ok: false, error: msg };
    }
  },

  /** Public tournament discovery. `is_public = true` is hardcoded inside the
   *  search_public_tournaments() function itself — not supplied by this
   *  call — so no client-side query manipulation can surface a private
   *  tournament, and the function's own column list never includes the
   *  password/owner-secret hashes. Pass no query to list every public
   *  tournament. Results are cached the same way hydrateOne's are, so
   *  clicking through to a public tournament's page reuses this data. */
  async searchPublicTournaments(query?: string): Promise<Tournament[]> {
    if (!supabase) return [];
    // Failures THROW (an AppError carrying the failure kind) instead of resolving to [] — "the search failed"
    // must never look like "there are no tournaments". The caller decides how to show it.
    try {
      await ensureSession();
      const { data: rows, error } = await supabase.rpc('search_public_tournaments', { p_query: query?.trim() || null });
      if (error) throw error;
      const list = (rows ?? []) as Row[];
      if (list.length === 0) return [];
      const ids = list.map((r) => r.id);
      const { data: evs, error: e2 } = await supabase.from('events').select('*').in('tournament_id', ids);
      if (e2) throw e2;
      for (const row of list) put(row, ((evs ?? []) as EventRow[]).filter((e) => e.tournament_id === row.id));
      notify();
      return ids.map((id) => tournaments.get(id)).filter((t): t is Tournament => !!t);
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(classifyError(err).kind, describeError(err), err);
    }
  },

  /** Owner-only — enforced inside the delete_tournament() RPC itself (re-derives
   *  membership from the session, never trusts a client-supplied role), not by
   *  hiding the button. See migration 0004: raw client DELETE on `tournaments`
   *  is revoked, so this RPC is the only way a tournament is ever removed, and
   *  it writes a tournament_deletion_log row (survives the cascade) first.
   *
   *  The cache is only touched AFTER the RPC succeeds: on any failure the
   *  tournament stays in the cache/UI and the caller gets a useful error back
   *  (rather than an optimistic removal that silently reappears on refresh). */
  async remove(id: string, reason?: string): Promise<{ ok: boolean; error?: string }> {
    const r = normalizeReason(reason);
    if (r.error) return { ok: false, error: r.error };
    if (supabase) {
      try {
        await ensureSession();
        const { error } = await supabase.rpc('delete_tournament', { p_tournament_id: id, p_reason: r.value });
        if (error) return { ok: false, error: describeError(error, 'write') };
      } catch (err) {
        return { ok: false, error: describeError(err, 'write') };
      }
    }
    tournaments.delete(id);
    codes.delete(id);
    locked.delete(id);
    myList = myList.filter((t) => t.id !== id);
    channels.get(id)?.unsubscribe();
    channels.delete(id);
    notify();
    return { ok: true };
  },
};
