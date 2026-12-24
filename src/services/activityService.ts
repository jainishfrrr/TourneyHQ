import type { Tournament } from '@/types/tournament';
import type { MatchRef } from '@/utils/scheduling';
import { liveNextToday } from '@/utils/scheduling';
import { entryNameMap } from '@/services/eventService';

export interface DashboardMatch {
  key: string;
  tournamentId: string;
  tournamentName: string;
  eventId: string;
  eventLabel: string;
  side1: string;
  side2: string;
  when: string; // "" when unscheduled
  court: string;
}

/** Human "2h ago" label. `now` is injected so it stays pure/testable. */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function toDashboardMatch(t: Tournament, r: MatchRef): DashboardMatch {
  const names = entryNameMap(r.event);
  const nm = (id: string | null) => (id ? names.get(id) ?? 'Unknown' : 'TBD');
  return {
    key: `${t.id}:${r.match.id}`,
    tournamentId: t.id,
    tournamentName: t.name,
    eventId: r.event.id,
    eventLabel: r.label,
    side1: nm(r.match.entry1Id),
    side2: nm(r.match.entry2Id),
    when: [r.match.scheduledAt, r.match.scheduledTime].filter(Boolean).join(' · '),
    court: [r.match.venue, r.match.court].filter(Boolean).join(' · '),
  };
}

/** Real, derived data only: matches currently live / scheduled for today across the user's tournaments. */
export function matchesAcross(tournaments: Tournament[], todayStr: string): { live: DashboardMatch[]; today: DashboardMatch[] } {
  const live: DashboardMatch[] = [];
  const today: DashboardMatch[] = [];
  for (const t of tournaments) {
    const r = liveNextToday(t, todayStr);
    live.push(...r.live.map((m) => toDashboardMatch(t, m)));
    today.push(...r.today.map((m) => toDashboardMatch(t, m)));
  }
  return { live, today };
}

export const localDateString = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
