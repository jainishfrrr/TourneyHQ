import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Search } from 'lucide-react';
import type { TournamentContext } from './TournamentLayout';
import { getSport } from '@/data/sports';
import { getParticipants, participantNoun } from '@/services/eventService';
import { EventFilters, matchesFilter } from '@/components/tournament/EventFilters';
import type { EventFilterState } from '@/components/tournament/EventFilters';
import { Badge, Card, EmptyState, Input, Monogram, SportChip } from '@/components/ui/primitives';

export function ParticipantsPage() {
  const { tournament } = useOutletContext<TournamentContext>();
  const [filter, setFilter] = useState<EventFilterState>({ sport: 'all', eventKey: 'all' });
  const [q, setQ] = useState('');
  const groups = useMemo(() => tournament.events.filter((e) => matchesFilter(e, filter)).map((e) => ({
    e, parts: getParticipants(e).filter((p) => p.name.toLowerCase().includes(q.toLowerCase())),
  })), [tournament.events, filter, q]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <EventFilters events={tournament.events} value={filter} onChange={setFilter} />
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input aria-label="Search participants" className="pl-9" placeholder="Search participants" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {groups.length === 0 ? <Card><EmptyState title="No events to show" /></Card> : groups.map(({ e, parts }) => (
        <Card key={e.id} className="p-5">
          <div className="flex items-center justify-between mb-3">
            <p className="font-display font-semibold text-ink flex items-center gap-2.5"><SportChip sportId={e.sportId} size="sm" /> {getSport(e.sportId).name} · {e.name} <span className="text-muted font-normal text-sm">· {getParticipants(e).length} {participantNoun(e)}</span></p>
            <Link to={`/tournaments/${tournament.id}/events/${e.id}/participants`} className="text-sm font-medium text-accent hover:underline">Manage</Link>
          </div>
          {parts.length === 0 ? <p className="text-sm text-muted">{q ? 'No matches.' : 'No participants yet.'}</p> : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {parts.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-border-soft bg-surface-2 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2 min-w-0"><Monogram name={p.name} size={24} /><span className="truncate text-ink">{p.name}</span></span>
                  {p.type === 'team' ? <Badge>{p.playerIds.length} players</Badge> : p.seed ? <Badge tone="accent">Seed {p.seed}</Badge> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </div>
  );
}
