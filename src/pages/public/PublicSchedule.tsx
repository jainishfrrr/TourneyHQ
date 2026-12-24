import { useNavigate, useOutletContext } from 'react-router-dom';
import type { PublicContext } from './PublicTournamentLayout';
import { getSport } from '@/data/sports';
import { entryNameMap } from '@/services/eventService';
import { MatchCard } from '@/components/match/MatchCard';
import { Card, EmptyState, SectionHeader, SportChip } from '@/components/ui/primitives';

export function PublicSchedule() {
  const { tournament, code } = useOutletContext<PublicContext>();
  const navigate = useNavigate();
  const todayStr = new Date().toISOString().slice(0, 10);

  const refs = tournament.events.flatMap((event) =>
    event.matches
      .filter((m) => m.status !== 'bye' && m.status !== 'completed')
      .map((match) => ({ event, match, label: `${getSport(event.sportId).name} · ${event.name}` }))
  );

  const groups = new Map<string, typeof refs>();
  for (const r of refs) {
    const key = r.match.scheduledAt || 'Unscheduled';
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  const niceDate = (d: string) => {
    if (d === todayStr) return 'Today';
    if (d === 'Unscheduled') return 'Unscheduled';
    const dt = new Date(`${d}T00:00:00`);
    return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };
  for (const list of groups.values()) list.sort((a, b) => (a.match.scheduledTime ?? '99:99').localeCompare(b.match.scheduledTime ?? '99:99'));
  const dates = [...groups.keys()].sort((a, b) => (a === 'Unscheduled' ? 1 : b === 'Unscheduled' ? -1 : a < b ? -1 : 1));

  if (refs.length === 0) {
    return <Card><EmptyState title="No upcoming matches" description="Check back once the organizer schedules matches." /></Card>;
  }

  return (
    <div className="flex flex-col gap-9">
      {dates.map((date) => (
        <section key={date}>
          <SectionHeader title={niceDate(date)} count={groups.get(date)!.length} description={date === 'Unscheduled' ? 'Time and court to be announced by the organizer.' : undefined} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {groups.get(date)!.map(({ event, match, label }) => (
              <div key={match.id}>
                <p className="text-xs font-medium text-muted mb-1.5 flex items-center gap-1.5"><SportChip sportId={event.sportId} size="sm" /> {label}</p>
                <MatchCard match={match} event={event} names={entryNameMap(event)} onClick={() => navigate(`/tournament/${code}/match/${match.id}`)} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
