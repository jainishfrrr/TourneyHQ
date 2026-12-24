import { useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { EventContext } from './EventLayout';
import { getParticipants } from '@/services/eventService';
import { RosterEditor } from '@/components/event/RosterEditor';
import { Badge, Card, Monogram, SectionHeader } from '@/components/ui/primitives';

export function EventParticipants() {
  const { event, updateEvent, role } = useOutletContext<EventContext>();
  const stats = useMemo(() => {
    const parts = getParticipants(event);
    return parts.map((p) => {
      const played = event.matches.filter((m) => m.status === 'completed' && (m.entry1Id === p.id || m.entry2Id === p.id));
      const wins = played.filter((m) => m.winnerId === p.id).length;
      const eliminated = played.some((m) => m.winnerId && m.winnerId !== p.id);
      const next = event.matches.find((m) => (m.entry1Id === p.id || m.entry2Id === p.id) && m.status !== 'completed' && m.status !== 'bye');
      const bye = event.matches.some((m) => m.status === 'bye' && m.advancerId === p.id && m.round === 0);
      return { p, wins, losses: played.length - wins, eliminated, next: next?.roundName, bye, champion: !eliminated && !next && played.length > 0 };
    });
  }, [event]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div><RosterEditor event={event} onChange={updateEvent} forceLocked={!role.isOwner} /></div>
      {event.matches.length > 0 && (
        <div>
          <SectionHeader title="Progress" description="Record and next round for every participant" count={stats.length} />
          <div className="flex flex-col gap-2">
            {stats.map(({ p, wins, losses, eliminated, next, bye, champion }) => (
              <Card key={p.id} className="p-3 flex items-center justify-between gap-3">
                <Monogram name={p.name} size={32} />
                <div className="min-w-0 flex-1"><p className="text-sm font-medium text-ink truncate">{p.name}</p><p className="text-xs text-muted tabular">{wins}W – {losses}L{p.seed ? ` · Seed ${p.seed}` : ''}{bye ? ' · first-round BYE' : ''}</p></div>
                {champion ? <Badge tone="success">Champion</Badge> : eliminated ? <Badge tone="danger">Eliminated</Badge> : next ? <Badge tone="accent">{next}</Badge> : <Badge>Waiting</Badge>}
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
