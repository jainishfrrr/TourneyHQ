import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
import type { EventContext } from './EventLayout';
import type { MatchStatus } from '@/types/match';
import { MatchList } from '@/components/match/MatchList';
import { MatchModal } from '@/components/match/MatchModal';
import { Card, EmptyState, FilterBar, SectionHeader, Select } from '@/components/ui/primitives';

export function EventMatches() {
  const { tournament, event, updateEvent, role } = useOutletContext<EventContext>();
  const [status, setStatus] = useState<MatchStatus | 'all'>('all');
  const [round, setRound] = useState('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const rounds = useMemo(() => [...new Set(event.matches.map((m) => m.roundName))], [event.matches]);
  const rows = event.matches.filter((m) => m.status !== 'bye' && (status === 'all' || m.status === status) && (round === 'all' || m.roundName === round));

  if (!event.matches.length) return <Card><EmptyState icon={<ListChecks size={36} strokeWidth={1.5} />} title="No matches yet" description="Generate a draw to create the bracket and its matches." /></Card>;
  return (
    <div>
 <SectionHeader title="Matches" description="Tap a match to score it or view the result" count={rows.length} />
      <FilterBar>
        <Select aria-label="Filter by status" className="w-full sm:w-40" value={status} onChange={(e) => setStatus(e.target.value as MatchStatus | 'all')}>
          <option value="all">All status</option><option value="upcoming">Upcoming</option><option value="live">Live</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
        </Select>
        <Select aria-label="Filter by round" className="w-full sm:w-44" value={round} onChange={(e) => setRound(e.target.value)}>
          <option value="all">All rounds</option>{rounds.map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
      </FilterBar>
      <MatchList rows={rows.map((m) => ({ event, match: m }))} onOpen={(_, id) => setOpenId(id)} />
      <MatchModal open={!!openId} onClose={() => setOpenId(null)} event={event} matchId={openId} tournamentName={tournament.name} tournament={tournament} onChange={updateEvent} readOnly={!role.canOperate} isOwner={role.isOwner} />
    </div>
  );
}
