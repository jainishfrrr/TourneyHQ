import { useOutletContext } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import type { PublicContext } from './PublicTournamentLayout';
import { getSport } from '@/data/sports';
import { entryNameMap, getParticipants } from '@/services/eventService';
import { finalMatch } from '@/utils/bracketGenerator';
import { Card, EmptyState, Monogram, SportChip } from '@/components/ui/primitives';

/**
 * Only single-elimination is a supported event format in this app (see
 * TournamentFormat in types/sport.ts), so knockout standings — champion,
 * runner-up, semi-finalists — are the only ranking this page computes.
 * No league/group points table is invented for a format that doesn't exist.
 */
export function PublicResults() {
  const { tournament } = useOutletContext<PublicContext>();
  const completedEvents = tournament.events.filter((e) => e.matches.some((m) => m.status === 'completed'));

  if (completedEvents.length === 0) {
    return <Card><EmptyState title="No results yet" description="Results appear here once matches are completed." /></Card>;
  }

  return (
    <div className="flex flex-col gap-5">
      {completedEvents.map((event) => {
        const names = entryNameMap(event);
        const parts = getParticipants(event);
        const final = finalMatch(event.matches);
        const champion = final && final.status === 'completed' && final.winnerId ? names.get(final.winnerId) : null;
        const runnerUp = final && final.status === 'completed' && final.winnerId
          ? names.get(final.entry1Id === final.winnerId ? final.entry2Id! : final.entry1Id!) ?? null
          : null;
        const semiRound = final ? final.round - 1 : -1;
        const semis = semiRound >= 0 ? event.matches.filter((m) => m.round === semiRound && m.status === 'completed') : [];
        const semiFinalists = semis
          .map((m) => (m.winnerId === m.entry1Id ? m.entry2Id : m.entry1Id))
          .filter((id): id is string => !!id)
          .map((id) => names.get(id))
          .filter((n): n is string => !!n && n !== 'BYE');

        if (!champion) return null;

        return (
          <Card key={event.id} className="overflow-hidden">
            <div className="flex items-center gap-2.5 px-5 py-3 border-b border-border bg-surface-2">
              <SportChip sportId={event.sportId} size="sm" />
              <p className="text-sm font-semibold text-ink">{getSport(event.sportId).name} · {event.name}</p>
              <span className="ml-auto text-xs text-muted">{parts.length} entries</span>
            </div>
            <div className="p-5 flex flex-col gap-3">
              <div className="flex items-center gap-4 rounded-xl bg-gradient-to-r from-warning-dim to-transparent border border-warning/25 px-4 py-3.5">
                <span className="h-10 w-10 rounded-full bg-warning/15 text-warning flex items-center justify-center shrink-0"><Trophy size={20} /></span>
                <div className="min-w-0"><p className="font-display font-semibold text-ink text-lg leading-tight truncate">{champion}</p><p className="text-xs font-medium text-warning">Champion</p></div>
              </div>
              {runnerUp && (
                <div className="flex items-center gap-4 px-4">
                  <span className="h-7 w-7 rounded-full bg-black/5 text-ink/70 text-xs font-semibold flex items-center justify-center shrink-0">2</span>
                  <Monogram name={runnerUp} size={26} />
                  <div className="min-w-0"><p className="text-sm font-medium text-ink truncate">{runnerUp}</p><p className="text-xs text-muted">Runner-up</p></div>
                </div>
              )}
              {semiFinalists.length > 0 && (
                <div className="flex items-start gap-4 px-4">
                  <span className="h-7 w-7 rounded-full bg-black/5 text-ink/70 text-xs font-semibold flex items-center justify-center shrink-0">3</span>
                  <div className="min-w-0"><p className="text-sm font-medium text-ink">{semiFinalists.join(' · ')}</p><p className="text-xs text-muted">Semi-finalists</p></div>
                </div>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
