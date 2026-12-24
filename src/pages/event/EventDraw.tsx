import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { EventContext } from './EventLayout';
import { Bracket } from '@/components/bracket/Bracket';
import { DrawPanel } from '@/components/event/DrawPanel';
import { MatchModal } from '@/components/match/MatchModal';
import { Card, SectionHeader } from '@/components/ui/primitives';

export function EventDraw() {
  const { tournament, event, updateEvent, role } = useOutletContext<EventContext>();
  const [openId, setOpenId] = useState<string | null>(null);
  const locked = event.status !== 'setup';
  return (
    <div className="flex flex-col gap-5">
      {/* Once the draw is locked the bracket is the page; the slot editor is reference material, so it folds away. */}
      {locked ? (
        <details className="group rounded-card border border-border bg-surface shadow-card order-last">
          <summary className="cursor-pointer list-none flex items-center justify-between px-5 py-3.5 text-sm font-medium text-ink select-none">
            <span>Draw details &amp; format <span className="text-muted font-normal">· locked</span></span>
            <span className="text-xs text-muted group-open:hidden">Show</span><span className="text-xs text-muted hidden group-open:inline">Hide</span>
          </summary>
          <div className="px-5 pb-5"><DrawPanel event={event} onChange={updateEvent} mode="event" /></div>
        </details>
      ) : (
        <DrawPanel event={event} onChange={updateEvent} mode="event" />
      )}
      {event.draw && (
        <Card className="p-4 md:p-5">
          <SectionHeader title="Bracket" description={locked ? 'Tap a match to score it or edit its schedule.' : 'Preview — start the event to lock this draw.'} />
          <Bracket event={event} onMatchClick={setOpenId} />
        </Card>
      )}
      <MatchModal open={!!openId} onClose={() => setOpenId(null)} event={event} matchId={openId} tournamentName={tournament.name} tournament={tournament} onChange={updateEvent} readOnly={!role.canOperate} isOwner={role.isOwner} />
    </div>
  );
}
