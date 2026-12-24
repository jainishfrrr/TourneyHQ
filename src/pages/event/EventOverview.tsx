import { useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Play, Trophy } from 'lucide-react';
import type { EventContext } from './EventLayout';
import { entryNameMap, eventStats, getChampion } from '@/services/eventService';
import { resetEvent } from '@/services/drawService';
import { MatchCard } from '@/components/match/MatchCard';
import { MatchModal } from '@/components/match/MatchModal';
import { FormatPanel } from '@/components/event/FormatPanel';
import { Card, ProgressBar, SectionHeader } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { isReady } from '@/utils/bracketGenerator';
import { useToast } from '@/hooks/useToast';

export function EventOverview() {
  const { tournament, event, updateEvent, deleteEvent, role } = useOutletContext<EventContext>();
  const navigate = useNavigate();
  const { show } = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'reset' | 'delete'>(null);
  const names = useMemo(() => entryNameMap(event), [event]);
  const stats = eventStats(event);
  const champion = getChampion(event);
  const next = event.matches.filter((m) => m.status !== 'completed' && isReady(m) && m.status !== 'cancelled');
  const current = next[0]?.roundName;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 flex flex-col gap-5">
        {champion && (
          <Card className="p-5 bg-gradient-to-r from-warning-dim to-surface border-warning/30 flex items-center gap-4">
            <span className="h-12 w-12 rounded-full bg-warning/15 flex items-center justify-center shrink-0"><Trophy size={24} className="text-warning" /></span>
            <div><p className="text-xs text-warning font-semibold uppercase tracking-wider">Event champion</p><p className="font-display text-xl font-semibold text-ink">{champion.name}</p></div>
          </Card>
        )}
        {event.status === 'setup' && (
          <Card className="p-5">
            <p className="font-display font-semibold text-ink mb-1">Set up this event</p>
            <p className="text-sm text-muted mb-4">Add participants, configure the draw, then start the event to lock it and begin scoring.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => navigate('participants')}>Participants</Button>
              <Button onClick={() => navigate('draw')}><Play size={15} /> Draw &amp; start</Button>
            </div>
          </Card>
        )}
        {event.matches.length > 0 && (
          <Card className="p-5">
            <SectionHeader title="Progress" action={<span className="text-sm text-muted tabular">{stats.completed} / {stats.total} matches</span>} />
            <ProgressBar value={stats.completed} max={Math.max(stats.total, 1)} />
            <p className="text-xs text-muted mt-2">{current ? `Current round: ${current}` : champion ? 'Event complete' : event.status === 'setup' ? 'Not started' : 'Waiting for results'} · {stats.upcoming} ready · {stats.live} live</p>
          </Card>
        )}
        {event.status !== 'setup' && (
          <Card className="p-5">
            <SectionHeader title="Next matches" count={next.length} />
            {next.length === 0 ? <p className="text-sm text-muted">No matches waiting.</p> : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {next.slice(0, 4).map((m) => <MatchCard key={m.id} match={m} event={event} names={names} onClick={() => setOpenId(m.id)} />)}
              </div>
            )}
          </Card>
        )}
        {role.isOwner && (
          <div>
            <SectionHeader title="Format &amp; rules" />
            <FormatPanel event={event} onChange={updateEvent} />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-5">
        <Card className="p-5">
          <SectionHeader title="Quick actions" />
          <div className="flex flex-col gap-2">
            <Button variant="secondary" className="justify-start" onClick={() => navigate('draw')}>Open draw</Button>
            <Button variant="secondary" className="justify-start" onClick={() => navigate('matches')}>Manage matches</Button>
            <Button variant="secondary" className="justify-start" onClick={() => navigate('participants')}>Participants</Button>
          </div>
        </Card>
        {role.isOwner && (
          <Card className="p-5 border-danger/30">
            <p className="text-sm font-semibold text-danger mb-3">Danger zone</p>
            <div className="flex flex-col gap-2">
              <Button variant="secondary" disabled={event.status === 'setup' && !event.matches.length} onClick={() => setConfirm('reset')}>Reset event</Button>
              <Button variant="danger" onClick={() => setConfirm('delete')}>Delete event</Button>
            </div>
          </Card>
        )}
      </div>

      <MatchModal open={!!openId} onClose={() => setOpenId(null)} event={event} matchId={openId} tournamentName={tournament.name} tournament={tournament} onChange={updateEvent} readOnly={!role.canOperate} isOwner={role.isOwner} />
      <ConfirmDialog open={confirm === 'reset'} onClose={() => setConfirm(null)} danger confirmLabel="Reset event" title="Reset this event?"
        description="All scores, walkovers and team ties are cleared and the draw is unlocked so it can be edited again."
        onConfirm={() => { updateEvent(resetEvent(event)); show('Event reset — draw unlocked', 'success'); }} />
      <ConfirmDialog open={confirm === 'delete'} onClose={() => setConfirm(null)} danger confirmLabel="Delete event" title="Delete this event?"
        description="The event, its participants, draw and results are permanently removed from the tournament." onConfirm={deleteEvent} />
    </div>
  );
}
