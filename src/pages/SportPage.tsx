import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTournamentList } from '@/hooks/useTournaments';
import { getSport, SPORTS } from '@/data/sports';
import type { SportId } from '@/types/sport';
import { EventCard } from '@/components/event/EventCard';
import { EmptyState, Select, SkeletonCard } from '@/components/ui/primitives';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';

/** All events of one sport across every tournament. */
export function SportPage() {
  const { sportId } = useParams<{ sportId: string }>();
  const { tournaments, loading } = useTournamentList();
  const [type, setType] = useState('all');
  const valid = !!sportId && sportId in SPORTS;
  const sport = getSport((sportId ?? 'custom') as SportId);

  const items = useMemo(() => tournaments.flatMap((t) => t.events.filter((e) => e.sportId === sportId && (type === 'all' || e.eventTypeKey === type)).map((e) => ({ t, e }))), [tournaments, sportId, type]);

  if (!valid) return <div className="px-8 py-16"><EmptyState title="Sport not found" /></div>;
  return (
    <div className="px-5 md:px-8 py-6 md:py-8 max-w-6xl mx-auto">
      <Breadcrumbs items={[{ label: 'Sports' }, { label: sport.name }]} />
      <h1 className="font-display text-2xl font-semibold text-ink mt-2 mb-1">{sport.icon} {sport.name}</h1>
      <p className="text-sm text-muted mb-6">{sport.description}</p>
      <Select aria-label="Filter by event" className="w-56 mb-6" value={type} onChange={(e) => setType(e.target.value)}>
        <option value="all">All events</option>
        {sport.eventTypes.map((et) => <option key={et.key} value={et.key}>{et.label}</option>)}
      </Select>
      {loading ? <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</div>
        : items.length === 0 ? <div className="bg-surface border border-border rounded-card"><EmptyState title={`No ${sport.name} events yet`} description="Add this sport to a tournament to see its events here." /></div>
        : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{items.map(({ t, e }) => <EventCard key={e.id} event={e} tournamentId={t.id} tournamentName={t.name} />)}</div>}
    </div>
  );
}
