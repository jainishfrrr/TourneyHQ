import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import type { PublicContext } from './PublicTournamentLayout';
import { getSport } from '@/data/sports';
import { Bracket } from '@/components/bracket/Bracket';
import { Card, EmptyState, Select } from '@/components/ui/primitives';

export function PublicDraws() {
  const { tournament, code } = useOutletContext<PublicContext>();
  const navigate = useNavigate();
  const withDraw = tournament.events.filter((e) => e.draw);
  const [eventId, setEventId] = useState(withDraw[0]?.id ?? '');
  const event = withDraw.find((e) => e.id === eventId) ?? withDraw[0];

  if (!event) {
    return <Card><EmptyState title="No draws yet" description="Draws will appear here once the organizer generates and locks them." /></Card>;
  }

  return (
    <div className="flex flex-col gap-4">
      <Select aria-label="Choose event" className="w-auto min-w-[16rem]" value={event.id} onChange={(e2) => setEventId(e2.target.value)}>
        {withDraw.map((e) => <option key={e.id} value={e.id}>{getSport(e.sportId).name} · {e.name}</option>)}
      </Select>
      <Card className="p-4 md:p-5 overflow-x-auto">
        <Bracket event={event} onMatchClick={(matchId) => navigate(`/tournament/${code}/match/${matchId}`)} />
      </Card>
    </div>
  );
}
