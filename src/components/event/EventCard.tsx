import { Link } from 'react-router-dom';
import type { SportEvent } from '@/types/event';
import { getSport } from '@/data/sports';
import { eventStats, getChampion, getParticipants, participantNoun } from '@/services/eventService';
import { Badge, Card, ProgressBar, SportChip } from '@/components/ui/primitives';

export function eventStatusBadge(e: SportEvent) {
  if (e.status === 'completed') return <Badge tone="success" dot>Completed</Badge>;
  if (e.status === 'active') return <Badge tone="accent" dot>Live</Badge>;
  return e.draw ? <Badge tone="warning" dot>Draft draw</Badge> : <Badge dot>Setup</Badge>;
}

export function EventCard({ event, tournamentId, showSport = false, tournamentName }: {
  event: SportEvent; tournamentId: string; showSport?: boolean; tournamentName?: string;
}) {
  const sport = getSport(event.sportId);
  const stats = eventStats(event);
  const champion = getChampion(event);
  const count = getParticipants(event).length;
  return (
    <Link to={`/tournaments/${tournamentId}/events/${event.id}`} className="block h-full">
      <Card interactive className="p-5 h-full flex flex-col group">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <SportChip sportId={event.sportId} />
            <div className="min-w-0">
              {(showSport || tournamentName) && <p className="text-xs text-muted mb-0.5 truncate">{sport.name}{tournamentName ? ` · ${tournamentName}` : ''}</p>}
              <h3 className="font-display font-semibold text-[15px] text-ink leading-tight">{event.name}</h3>
              <p className="text-xs text-muted mt-1">{count} {participantNoun(event, count !== 1)} • Knockout</p>
            </div>
          </div>
          {eventStatusBadge(event)}
        </div>
        {champion && <p className="mt-3 text-xs font-semibold text-warning bg-warning-dim rounded-md px-2 py-1 self-start">🏆 {champion.name}</p>}
        <div className="flex-1 min-h-4" />
        <div className="text-xs text-muted mb-1.5">{event.matches.length ? `${stats.completed} / ${stats.total} matches completed` : 'No draw yet'}</div>
        <ProgressBar value={stats.completed} max={Math.max(stats.total, 1)} />
        <span className="mt-4 text-sm font-medium text-accent group-hover:translate-x-0.5 transition-transform">Open event →</span>
      </Card>
    </Link>
  );
}

/** Left-hand picker used by wizard steps that work on one event at a time. */
export function EventPicker({ events, selectedId, onSelect, valid }: {
  events: SportEvent[]; selectedId: string | null; onSelect: (id: string) => void; valid?: (e: SportEvent) => boolean;
}) {
  const groups = [...new Set(events.map((e) => e.sportId))];
  return (
    <nav aria-label="Events" className="flex lg:flex-col gap-3 overflow-x-auto lg:overflow-visible pb-1">
      {groups.map((sid) => (
        <div key={sid} className="min-w-[180px] lg:min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted mb-1.5">{getSport(sid).icon} {getSport(sid).name}</p>
          <div className="flex flex-col gap-1">
            {events.filter((e) => e.sportId === sid).map((e) => (
              <button key={e.id} onClick={() => onSelect(e.id)} aria-current={selectedId === e.id}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm text-left transition-colors ${selectedId === e.id ? 'border-ink bg-ink text-white' : 'border-border bg-surface hover:border-ink/30'}`}>
                <span className="truncate">{e.name}</span>
                {valid && <span className={`h-2 w-2 rounded-full shrink-0 ${valid(e) ? 'bg-success' : 'bg-warning'}`} aria-label={valid(e) ? 'Ready' : 'Needs attention'} />}
              </button>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}
