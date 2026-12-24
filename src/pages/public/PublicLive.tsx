import { useNavigate, useOutletContext } from 'react-router-dom';
import { Radio } from 'lucide-react';
import type { PublicContext } from './PublicTournamentLayout';
import { entryNameMap } from '@/services/eventService';
import { liveNextToday } from '@/utils/scheduling';
import { MatchCard } from '@/components/match/MatchCard';
import { Card, EmptyState, SportChip } from '@/components/ui/primitives';

export function PublicLive() {
  const { tournament, code } = useOutletContext<PublicContext>();
  const navigate = useNavigate();
  const todayStr = new Date().toISOString().slice(0, 10);
  const { live } = liveNextToday(tournament, todayStr);

  if (live.length === 0) {
    return <Card><EmptyState icon={<Radio size={36} strokeWidth={1.5} />} title="Nothing live right now" description="Live matches will appear here the moment an operator starts one." /></Card>;
  }

  return (
    <div>
      <p className="text-sm font-semibold text-live mb-4 flex items-center gap-1.5">
        <Radio size={16} className="animate-pulse" /> Live now
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {live.map(({ event, match, label }) => (
          <div key={match.id}>
            <p className="text-xs font-medium text-muted mb-1.5 flex items-center gap-1.5"><SportChip sportId={event.sportId} size="sm" /> {label}</p>
            <MatchCard match={match} event={event} names={entryNameMap(event)} onClick={() => navigate(`/tournament/${code}/match/${match.id}`)} />
          </div>
        ))}
      </div>
    </div>
  );
}
