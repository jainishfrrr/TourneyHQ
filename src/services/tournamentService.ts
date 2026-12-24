import type { SportEvent } from '@/types/event';
import type { SportId } from '@/types/sport';
import type { Tournament, TournamentStatus } from '@/types/tournament';
import { SCHEMA_VERSION } from '@/types/tournament';
import { uid, uuidv4 } from '@/utils/id';
import { norm } from '@/utils/validators';
import { storageService } from './storageService';
import { eventStats } from './eventService';
import { supabaseEnabled } from './supabaseClient';
import { accessService } from './authService';
import { cloudStore } from './cloudStore';
import type { PersistOptions } from './cloudStore';
import type { DeleteResult } from './storageService';

export interface TournamentDetails {
  name: string;
  description: string;
  location: string;
  startDate: string;
  endDate: string;
}

export function computeStatus(events: SportEvent[]): TournamentStatus {
  if (events.length === 0 || events.every((e) => e.status === 'setup')) return 'draft';
  if (events.every((e) => e.status === 'completed')) return 'completed';
  return 'active';
}

const uniqueSports = (events: SportEvent[]): SportId[] => [...new Set(events.map((e) => e.sportId))];

export const tournamentService = {
  list: (): Tournament[] => storageService.getAllTournaments(),
  get: (id: string): Tournament | null => storageService.getTournament(id),

  create(details: TournamentDetails, events: SportEvent[]): Tournament {
    const now = new Date().toISOString();
    const id = uid('t');
    const evs = events.map((e) => ({ ...e, tournamentId: id }));
    const t: Tournament = {
      id,
      schemaVersion: SCHEMA_VERSION,
      ...details,
      name: details.name.trim(),
      sportIds: uniqueSports(evs),
      events: evs,
      status: computeStatus(evs),
      createdAt: now,
      updatedAt: now,
    };
    storageService.createTournament(t);
    return t;
  },

  /** Persists a tournament, keeping derived fields (sports list, status) consistent. */
  save(t: Tournament, opts?: PersistOptions): { tournament: Tournament; ok: boolean } {
    const next: Tournament = {
      ...t,
      sportIds: uniqueSports(t.events),
      status: computeStatus(t.events),
      updatedAt: new Date().toISOString(),
    };
    const ok = storageService.updateTournament(next, opts);
    return { tournament: next, ok };
  },

  /** Cloud mode: creates the tournament server-side (owner password + recovery secret),
   *  then each event. Returns the code and the one-time owner secret to show the organizer. */
  /** One atomic server call (tournament + owner membership + every event in a single transaction).
   *  `requestId` makes it safe to retry: the same id never creates a second tournament or re-inserts events. */
  async createOnline(details: TournamentDetails, events: SportEvent[], accessPassword: string, ownerSecret: string, requestId: string = uuidv4(), isPublic = false):
    Promise<{ tournament?: Tournament; tournamentId?: string; code?: string; error?: string; warning?: string }> {
    if (!supabaseEnabled) return { error: 'Cloud sync is not configured for this deployment.' };
    const r = await accessService.createTournamentWithEvents({ requestId, details, isPublic, accessPassword, ownerSecret, events });
    if (r.error || !r.data) return { error: r.error ?? 'Could not create the tournament.' };
    const { id, code } = r.data;
    // The tournament now EXISTS server-side and the organizer must receive its code, so a failed
    // read-back is only a warning (the old flow reported it as a failure, which invited a duplicate retry).
    try { await storageService.hydrateTournament(id); } catch { /* handled below */ }
    const tournament = storageService.getTournament(id) ?? undefined;
    const warning = tournament ? undefined : 'The tournament was created, but it could not be loaded yet. Note your code, then open it from My tournaments.';
    return { tournament, tournamentId: id, code, warning };
  },

  withEvent(t: Tournament, event: SportEvent): Tournament {
    const exists = t.events.some((e) => e.id === event.id);
    return { ...t, events: exists ? t.events.map((e) => (e.id === event.id ? event : e)) : [...t.events, event] };
  },

  /** Owner-only in cloud mode — enforced inside the delete_tournament() RPC
   *  (see cloudStore.remove / migration 0004), not just by hiding the button.
   *  Resolves only once the deletion actually succeeded (or failed with an error). */
  remove: (id: string, reason?: string): Promise<DeleteResult> => storageService.deleteTournament(id, reason),

  /** Public discovery — see cloudStore.searchPublicTournaments for the
   *  security notes. Offline (no Supabase) deployments have no discovery
   *  concept and always return []. */
  getPublicTournaments(): Promise<Tournament[]> {
    return supabaseEnabled ? cloudStore.searchPublicTournaments() : Promise.resolve([]);
  },
  searchPublicTournaments(query: string): Promise<Tournament[]> {
    return supabaseEnabled ? cloudStore.searchPublicTournaments(query) : Promise.resolve([]);
  },

  /** Owner-only: toggle whether this tournament is listed in public discovery.
   *  Does not change code/link access — see Tournament.isPublic. */
  setPublicListing(t: Tournament, isPublic: boolean): { tournament: Tournament; ok: boolean } {
    return this.save({ ...t, isPublic });
  },
};

/** Statistics are always derived from the stored data — never hardcoded. */
export function tournamentStats(t: Tournament) {
  const names = new Set<string>();
  let teams = 0;
  let matches = 0;
  let completed = 0;
  let upcoming = 0;
  let live = 0;
  for (const e of t.events) {
    e.players.forEach((p) => names.add(norm(p.name)));
    teams += e.teams.length;
    const s = eventStats(e);
    matches += s.total;
    completed += s.completed;
    upcoming += s.upcoming;
    live += s.live;
  }
  return {
    sports: new Set(t.events.map((e) => e.sportId)).size,
    events: t.events.length,
    participants: names.size,
    teams,
    matches,
    completedMatches: completed,
    upcomingMatches: upcoming,
    liveMatches: live,
    completedEvents: t.events.filter((e) => e.status === 'completed').length,
  };
}

export function aggregateStats(list: Tournament[]) {
  const total = { sports: new Set<string>(), events: 0, participants: 0, teams: 0, matches: 0, completedMatches: 0, upcomingMatches: 0, liveMatches: 0, completedEvents: 0 };
  for (const t of list) {
    const s = tournamentStats(t);
    t.events.forEach((e) => total.sports.add(e.sportId));
    total.events += s.events;
    total.participants += s.participants;
    total.teams += s.teams;
    total.matches += s.matches;
    total.completedMatches += s.completedMatches;
    total.upcomingMatches += s.upcomingMatches;
    total.liveMatches += s.liveMatches;
    total.completedEvents += s.completedEvents;
  }
  return { ...total, sports: total.sports.size, tournaments: list.length };
}
