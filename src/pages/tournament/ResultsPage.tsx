import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import type { TournamentContext } from './TournamentLayout';
import { getSport } from '@/data/sports';
import { getChampion, eventStats } from '@/services/eventService';
import { EventFilters, matchesFilter } from '@/components/tournament/EventFilters';
import type { EventFilterState } from '@/components/tournament/EventFilters';
import { Badge, Card, EmptyState, SectionHeader, SportChip } from '@/components/ui/primitives';

export function ResultsPage() {
  const { tournament } = useOutletContext<TournamentContext>();
  const [filter, setFilter] = useState<EventFilterState>({ sport: 'all', eventKey: 'all' });
  const events = useMemo(() => tournament.events.filter((e) => matchesFilter(e, filter)), [tournament.events, filter]);
  return (
    <div className="flex flex-col gap-5">
      <EventFilters events={tournament.events} value={filter} onChange={setFilter} />
      {events.length === 0 ? <Card><EmptyState icon={<Trophy size={36} strokeWidth={1.5} />} title="No results yet" /></Card> : (
        <Card className="p-5">
          <SectionHeader title="Event champions" count={events.length} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-muted"><th className="pb-2 pr-4 font-medium">Sport</th><th className="pb-2 pr-4 font-medium">Event</th><th className="pb-2 pr-4 font-medium">Champion</th><th className="pb-2 pr-4 font-medium">Progress</th><th /></tr></thead>
              <tbody>
                {events.map((e) => {
                  const c = getChampion(e); const s = eventStats(e);
                  return (
                    <tr key={e.id} className="border-t border-border">
                      <td className="py-3 pr-4 whitespace-nowrap"><span className="inline-flex items-center gap-2"><SportChip sportId={e.sportId} size="sm" /> {getSport(e.sportId).name}</span></td>
                      <td className="py-3 pr-4 text-ink">{e.name}</td>
                      <td className="py-3 pr-4">{c ? <span className="font-medium text-ink">🏆 {c.name}</span> : <Badge>{e.status === 'setup' ? 'Not started' : 'In progress'}</Badge>}</td>
                      <td className="py-3 pr-4 tabular text-muted">{s.completed} / {s.total}</td>
                      <td className="py-3 text-right"><Link className="text-accent font-medium hover:underline" to={`/tournaments/${tournament.id}/events/${e.id}/results`}>Details</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
