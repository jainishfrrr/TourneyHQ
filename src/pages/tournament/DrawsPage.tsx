import { Link, useOutletContext } from 'react-router-dom';
import { Play } from 'lucide-react';
import type { TournamentContext } from './TournamentLayout';
import { useRole } from '@/hooks/useRole';
import { getSport } from '@/data/sports';
import { getChampion, getParticipants, validateEvent } from '@/services/eventService';
import { startEvent } from '@/services/drawService';
import { Badge, Card, EmptyState, SportChip } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/hooks/useToast';

export function DrawsPage() {
  const { tournament, updateEvent } = useOutletContext<TournamentContext>();
  const role = useRole(tournament.id);
  const { show } = useToast();
  const startAll = () => {
    let started = 0;
    const skipped: string[] = [];
    for (const e of tournament.events) {
      if (e.status !== 'setup' || !e.draw) continue;
      const r = startEvent(e);
      if (r.event) { updateEvent(r.event); started++; } else skipped.push(e.name);
    }
    show(started ? `${started} event${started > 1 ? 's' : ''} started${skipped.length ? ` · ${skipped.length} skipped (invalid)` : ''}` : 'No valid draft draws to start.', started ? 'success' : 'error');
  };
  const draft = tournament.events.filter((e) => e.status === 'setup' && e.draw).length;
  if (!tournament.events.length) return <Card><EmptyState title="No events yet" /></Card>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">{tournament.events.length} events · {draft} draft draws</p>
        {role.isOwner && <Button variant="secondary" disabled={!draft} onClick={startAll}><Play size={15} /> Start all valid events</Button>}
      </div>
      <div className="grid gap-3">
        {tournament.events.map((e) => {
          const champion = getChampion(e);
          const issues = validateEvent(e).length;
          return (
            <Card key={e.id} interactive className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-3">
                <SportChip sportId={e.sportId} />
                <div className="min-w-0">
                <p className="font-medium text-ink">{getSport(e.sportId).name} · {e.name}</p>
                <p className="text-xs text-muted mt-0.5">{getParticipants(e).length} entries{e.draw ? ` · ${e.draw.size}-slot draw · ${e.draw.slots.filter((s) => s === 'BYE').length} BYEs · ${e.draw.method}` : ' · no draw yet'}{champion ? ` · 🏆 ${champion.name}` : ''}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {e.draw?.status === 'locked' ? <Badge tone="success">🔒 Locked</Badge> : e.draw ? <Badge tone="warning">Draft</Badge> : <Badge>Not generated</Badge>}
                {issues > 0 && e.status === 'setup' && <Badge tone="danger">{issues} issue{issues > 1 ? 's' : ''}</Badge>}
                <Link to={`/tournaments/${tournament.id}/events/${e.id}/draw`} className="text-sm font-medium text-accent hover:underline">Open draw</Link>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
