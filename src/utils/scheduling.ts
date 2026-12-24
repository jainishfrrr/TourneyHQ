import type { Tournament } from '@/types/tournament';
import type { SportEvent } from '@/types/event';
import type { Match } from '@/types/match';
import { isReady } from './bracketGenerator';
import { getSport } from '@/data/sports';

/** A match together with the event (and a display label) it belongs to —
 *  the shape the live/today/next/public pages need, without duplicating
 *  any bracket or scoring logic. */
export interface MatchRef {
  event: SportEvent;
  match: Match;
  label: string;
}

function allPlayable(tournament: Tournament): MatchRef[] {
  const refs: MatchRef[] = [];
  for (const event of tournament.events) {
    const label = `${getSport(event.sportId).name} · ${event.name}`;
    for (const match of event.matches) {
      if (match.status === 'bye') continue;
      refs.push({ event, match, label });
    }
  }
  return refs;
}

const byScheduleAsc = (a: MatchRef, b: MatchRef) => {
  const ka = `${a.match.scheduledAt ?? '9999-99-99'} ${a.match.scheduledTime ?? '99:99'}`;
  const kb = `${b.match.scheduledAt ?? '9999-99-99'} ${b.match.scheduledTime ?? '99:99'}`;
  return ka < kb ? -1 : ka > kb ? 1 : 0;
};

/**
 * Buckets every playable match in a tournament into live / today / next,
 * given "today" as an explicit date string (never reads the system clock
 * itself, so it stays pure and testable).
 */
export function liveNextToday(
  tournament: Tournament,
  todayStr: string
): { live: MatchRef[]; today: MatchRef[]; next: MatchRef[] } {
  const all = allPlayable(tournament);

  const live = all.filter((r) => r.match.status === 'live').sort(byScheduleAsc);

  const today = all
    .filter((r) => r.match.status !== 'live' && r.match.status !== 'completed' && r.match.scheduledAt === todayStr)
    .sort(byScheduleAsc);

  const next = all
    .filter((r) => r.match.status === 'upcoming' && isReady(r.match) && r.match.scheduledAt !== todayStr)
    .sort(byScheduleAsc);

  return { live, today, next };
}

export interface SchedulingConflict {
  date: string;
  time: string;
  place: string;
  matches: MatchRef[];
}

const placeKey = (m: Match): string | null => {
  const place = (m.court ?? m.venue ?? '').trim().toLowerCase();
  if (!place || !m.scheduledAt || !m.scheduledTime) return null;
  return `${m.scheduledAt}|${m.scheduledTime}|${place}`;
};

/**
 * Deliberately simple: two matches conflict only when they share the exact
 * same date, time and court/venue (case/whitespace-insensitive). This is
 * not a duration-aware overlap check — avoiding that complexity is the
 * point, per spec.
 */
export function findSchedulingConflicts(tournament: Tournament): SchedulingConflict[] {
  const all = allPlayable(tournament).filter((r) => r.match.status !== 'cancelled');
  const groups = new Map<string, MatchRef[]>();
  for (const ref of all) {
    const key = placeKey(ref.match);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(ref);
    groups.set(key, list);
  }
  const conflicts: SchedulingConflict[] = [];
  for (const [key, matches] of groups) {
    if (matches.length < 2) continue;
    const [date, time, place] = key.split('|');
    conflicts.push({ date, time, place: (matches[0].match.court ?? matches[0].match.venue ?? '').trim(), matches });
  }
  return conflicts;
}

export function conflictsForMatch(tournament: Tournament, matchId: string): SchedulingConflict | null {
  const conflicts = findSchedulingConflicts(tournament);
  return conflicts.find((c) => c.matches.some((m) => m.match.id === matchId)) ?? null;
}
