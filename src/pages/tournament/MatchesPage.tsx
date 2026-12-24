import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { TournamentContext } from './TournamentLayout';
import type { MatchStatus } from '@/types/match';
import { EventFilters, matchesFilter } from '@/components/tournament/EventFilters';
import type { EventFilterState } from '@/components/tournament/EventFilters';
import { MatchList } from '@/components/match/MatchList';
import { MatchModal } from '@/components/match/MatchModal';
import { Select } from '@/components/ui/primitives';
import { useRole } from '@/hooks/useRole';

export function MatchesPage() {
  const { tournament, updateEvent } = useOutletContext<TournamentContext>();
  const role = useRole(tournament.id);
  const [filter, setFilter] = useState<EventFilterState>({ sport: 'all', eventKey: 'all' });
  const [status, setStatus] = useState<MatchStatus | 'all'>('all');
  const [date, setDate] = useState('');
  const [open, setOpen] = useState<{ eventId: string; matchId: string } | null>(null);

  const rows = useMemo(() => tournament.events.filter((e) => matchesFilter(e, filter)).flatMap((e) =>
    e.matches.filter((m) => m.status !== 'bye' && (status === 'all' || m.status === status) && (!date || m.scheduledAt === date)).map((m) => ({ event: e, match: m }))), [tournament.events, filter, status, date]);
  const openEvent = open ? tournament.events.find((e) => e.id === open.eventId) : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2 items-center">
        <EventFilters events={tournament.events} value={filter} onChange={setFilter} />
        <Select aria-label="Filter by status" className="w-auto min-w-[9rem]" value={status} onChange={(e) => setStatus(e.target.value as MatchStatus | 'all')}>
          <option value="all">All status</option><option value="upcoming">Upcoming</option><option value="live">Live</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
        </Select>
        <input aria-label="Filter by date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 px-3 rounded-lg border border-border bg-white text-sm outline-none focus:shadow-ring focus:border-accent" />
      </div>
      <MatchList rows={rows} showEvent onOpen={(eventId, matchId) => setOpen({ eventId, matchId })} />
      {openEvent && <MatchModal open={!!open} onClose={() => setOpen(null)} event={openEvent} matchId={open?.matchId ?? null} tournamentName={tournament.name} tournament={tournament} onChange={updateEvent} readOnly={!role.canOperate} isOwner={role.isOwner} />}
    </div>
  );
}
