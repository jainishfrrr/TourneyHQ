import { useParams } from 'react-router-dom';
import { Radio } from 'lucide-react';
import type { SportEvent } from '@/types/event';
import type { Match } from '@/types/match';
import { usePublicTournament } from '@/hooks/usePublicTournament';
import { supabaseEnabled } from '@/services/supabaseClient';
import { getSport } from '@/data/sports';
import { entryNameMap } from '@/services/eventService';
import { formatScore } from '@/services/scoringService';
import { PublicShell } from './PublicTournamentLayout';
import { Badge, Card, EmptyState, Monogram, SportChip } from '@/components/ui/primitives';

const RESULT_LABEL: Record<string, string> = {
  walkover: 'Walkover', retirement: 'Retirement', disqualification: 'Disqualification',
};

export function PublicMatch() {
  const { code, matchId } = useParams<{ code: string; matchId: string }>();
  const { tournament, loading, error } = usePublicTournament(code);

  if (!supabaseEnabled) {
    return <PublicShell><div className="px-5 py-16"><EmptyState title="Public sharing is not available" description="This deployment is running without cloud sync configured." /></div></PublicShell>;
  }
  if (loading) return <PublicShell><div className="px-5 py-16 text-center text-sm text-muted">Loading…</div></PublicShell>;
  if (error || !tournament) {
    return <PublicShell><div className="px-5 py-16"><EmptyState title="Tournament not found" description={error ?? "This code doesn't match any tournament."} /></div></PublicShell>;
  }

  let found: { event: SportEvent; match: Match } | null = null;
  for (const event of tournament.events) {
    const match = event.matches.find((m) => m.id === matchId);
    if (match) { found = { event, match }; break; }
  }

  if (!found) {
    return <PublicShell><div className="px-5 py-16"><EmptyState title="Match not found" description="This match may have been removed or the link is incorrect." /></div></PublicShell>;
  }

  const { event, match } = found;
  const names = entryNameMap(event);
  const nameA = match.entry1Id ? names.get(match.entry1Id) ?? 'TBD' : 'TBD';
  const nameB = match.entry2Id ? names.get(match.entry2Id) ?? 'TBD' : 'TBD';
  const tie = event.ties[match.id];
  const isTie = !!event.tieFormat;
  const special = match.resultType && match.resultType !== 'normal' && match.resultType !== 'bye';
  const winnerName = match.winnerId ? names.get(match.winnerId) : null;
  const schedule = [match.scheduledAt, match.scheduledTime].filter(Boolean).join(' ');
  const place = [match.venue, match.court].filter(Boolean).join(', ');
  const footer = [schedule, place].filter(Boolean).join(' · ');

  return (
    <PublicShell>
      <div className="px-5 md:px-8 py-8 max-w-xl mx-auto">
        <p className="text-xs text-muted text-center mb-1">
          <span className="inline-flex items-center gap-1.5"><SportChip sportId={event.sportId} size="sm" /> {getSport(event.sportId).name} · {event.name} · {match.roundName} · Match #{match.matchNumber}</span>
        </p>

        <Card className="p-6 sm:p-8 mt-4">
          <div className="flex items-center justify-center gap-2 mb-5">
            {match.status === 'live' && (
              <Badge tone="danger"><Radio size={12} className="animate-pulse" /> LIVE</Badge>
            )}
            {match.status === 'completed' && <Badge tone="success">Final{footer ? ` · ${footer}` : ''}</Badge>}
            {match.status === 'cancelled' && <Badge tone="warning">Cancelled</Badge>}
            {match.status === 'bye' && <Badge>BYE</Badge>}
            {match.status === 'upcoming' && <Badge>Upcoming{footer ? ` · ${footer}` : ''}</Badge>}
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3 sm:gap-6">
            <PublicSide name={nameA} won={!!match.winnerId && match.winnerId === match.entry1Id} />
            <span className="text-[11px] font-semibold tracking-[0.18em] text-muted pt-4">VS</span>
            <PublicSide name={nameB} won={!!match.winnerId && match.winnerId === match.entry2Id} />
          </div>

          {match.status === 'bye' && (
            <p className="text-sm text-muted text-center mt-4">{names.get(match.advancerId ?? '')} advances automatically. No match is played.</p>
          )}

          {match.status === 'live' && !isTie && (
            <p className="text-sm text-muted text-center mt-4">In progress — score updates live.</p>
          )}
          {match.status === 'live' && isTie && tie && (
            <p className="font-display text-2xl font-semibold text-center tabular mt-4">{tie.team1Wins} – {tie.team2Wins}</p>
          )}

          {match.status === 'completed' && special && (
            <p className="text-sm text-warning font-medium text-center mt-4">{RESULT_LABEL[match.resultType!]}{winnerName ? ` — ${winnerName} advances` : ''}</p>
          )}

          {match.status === 'completed' && !special && !isTie && (
            <div className="mt-4 text-center">
              <p className="font-display text-3xl font-semibold tabular text-ink">{formatScore(match.score, event.scoring)}</p>
              {match.score?.games && match.score.games.length > 1 && (
                <div className="flex flex-wrap justify-center gap-2 mt-3 text-xs">
                  {match.score.games.map((g, i) => <span key={i} className="tabular rounded-full bg-black/5 px-2.5 py-1 text-ink/75">G{i + 1}: {g.a}-{g.b}</span>)}
                </div>
              )}
            </div>
          )}

          {match.status === 'completed' && isTie && tie && (
            <div className="mt-4">
              <p className="font-display text-2xl font-semibold text-center tabular mb-3">{tie.team1Wins} – {tie.team2Wins}</p>
              <div className="flex flex-col gap-1.5">
                {tie.fixtures.map((f) => (
                  <div key={f.id} className="flex items-center justify-between text-xs rounded-lg border border-border px-3 py-1.5">
                    <span className="text-muted">{f.label}</span>
                    <span className="tabular text-ink">{f.status === 'completed' ? f.games.map((g) => `${g.a}-${g.b}`).join(', ') : f.status === 'cancelled' ? '—' : 'Pending'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {footer && match.status !== 'completed' && (
            <p className="text-xs text-muted text-center mt-4">{footer}</p>
          )}
        </Card>
      </div>
    </PublicShell>
  );
}

function PublicSide({ name, won }: { name: string; won: boolean }) {
  return (
    <div className="min-w-0 flex flex-col items-center gap-2.5 text-center">
      <Monogram name={name} size={52} />
      <p className={`font-display text-base sm:text-lg font-semibold leading-tight break-words ${won ? 'text-success' : 'text-ink'}`}>{name}</p>
      {won && <span className="text-[10px] font-semibold uppercase tracking-wider text-success bg-success-dim rounded-full px-2 py-0.5">Winner</span>}
    </div>
  );
}
