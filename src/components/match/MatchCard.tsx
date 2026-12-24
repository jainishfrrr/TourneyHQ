import type { SportEvent } from '@/types/event';
import type { Match } from '@/types/match';
import type { TeamTie } from '@/types/team';
import { isBye } from '@/types/participant';
import { Monogram } from '@/components/ui/primitives';

function rowScores(m: Match, tie: TeamTie | undefined, e: SportEvent): { a: string[]; b: string[] } {
  if (tie && (tie.status !== 'pending' || m.status === 'completed')) {
    if (m.resultType && m.resultType !== 'normal') return { a: [], b: [] };
    return { a: [String(tie.team1Wins)], b: [String(tie.team2Wins)] };
  }
  if (m.status !== 'completed' || (m.resultType && m.resultType !== 'normal')) return { a: [], b: [] };
  const g = m.score?.games ?? [];
  if (e.scoring.type === 'total') return { a: g.map((x) => String(x.a)), b: g.map((x) => String(x.b)) };
  return { a: g.map((x) => String(x.a)), b: g.map((x) => String(x.b)) };
}

const RESULT_LABEL: Record<string, string> = {
  walkover: 'Walkover', retirement: 'Retirement', disqualification: 'Disqualified',
};

export function MatchCard({
  match, event, names, onClick, showRound = true,
}: {
  match: Match;
  event: SportEvent;
  names: Map<string, string>;
  onClick?: () => void;
  showRound?: boolean;
}) {
  const bye = match.status === 'bye';
  const tie = event.ties[match.id];
  const nameOf = (id: string | null) => (id ? (isBye(id) ? 'BYE' : names.get(id) ?? 'Unknown') : 'TBD');
  const scores = rowScores(match, tie, event);
  const ready = !!match.entry1Id && !!match.entry2Id && !bye;
  const clickable = !!onClick && ready;
  const special = match.resultType && match.resultType !== 'normal' && match.resultType !== 'bye';

  const rows: { id: string | null; s: string[]; won: boolean }[] = [
    { id: match.entry1Id, s: scores.a, won: !!match.winnerId && match.winnerId === match.entry1Id },
    { id: match.entry2Id, s: scores.b, won: !!match.winnerId && match.winnerId === match.entry2Id },
  ];

  return (
    <button
      onClick={clickable ? onClick : undefined}
      disabled={!clickable}
      aria-label={clickable ? `Open match ${bye ? '' : '#' + match.matchNumber}: ${nameOf(match.entry1Id)} vs ${nameOf(match.entry2Id)}` : undefined}
      className={`group relative w-full text-left bg-surface border rounded-card overflow-hidden transition-all duration-150 ${
        bye ? 'border-dashed border-border-strong bg-canvas/60' : match.status === 'live' ? 'border-live/40 shadow-raised' : 'border-border shadow-card'
      } ${clickable ? 'hover:border-accent/50 hover:shadow-raised cursor-pointer active:scale-[0.99]' : 'cursor-default'} ${
        match.status === 'cancelled' ? 'opacity-60' : ''
      }`}
    >
      {match.status === 'live' && <span className="absolute inset-y-0 left-0 w-1 bg-live" aria-hidden />}
      <div className="flex items-center justify-between px-3 pt-1.5 pb-1">
        <span className="text-[11px] font-medium text-muted tabular">
          {bye ? 'BYE' : `#${match.matchNumber}${showRound ? ` · ${match.roundName}` : ''}`}
        </span>
        {match.status === 'live' && (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-live">
            <span className="h-1.5 w-1.5 rounded-full bg-live animate-pulse" /> LIVE
          </span>
        )}
        {special && <span className="text-[10px] font-semibold text-warning uppercase tracking-wide">{RESULT_LABEL[match.resultType!]}</span>}
      </div>
      <div className="flex flex-col">
        {rows.map((r, i) => {
          const isByeRow = isBye(r.id);
          const advances = bye && !isByeRow && r.id === match.advancerId;
          const decided = !!match.winnerId;
          return (
            <div key={i} className={`flex items-center justify-between gap-2 px-3 py-1.5 border-t border-border-soft ${r.won ? 'bg-success-dim/70' : ''}`}>
              <span className="min-w-0 flex-1 flex items-center gap-2">
                {r.id && !isByeRow
                  ? <Monogram name={nameOf(r.id)} size={20} />
                  : <span aria-hidden className="h-5 w-5 rounded-full border border-dashed border-border-strong shrink-0" />}
                <span className={`truncate text-sm ${r.won || advances ? 'font-semibold text-ink' : isByeRow ? 'text-muted italic' : decided ? 'text-muted' : 'text-ink/85'}`}>
                  {r.won && <span className="text-success mr-1" aria-label="Winner">●</span>}
                  {nameOf(r.id)}
                </span>
                {advances && <span className="shrink-0 text-[9px] font-semibold tracking-wide text-accent-ink bg-accent-dim rounded px-1.5 py-0.5">ADVANCES</span>}
              </span>
              {r.s.length > 0 && (
                <span className="flex gap-0.5 text-[13px] tabular shrink-0">
                  {r.s.map((v, k) => {
                    const other = Number((i === 0 ? scores.b : scores.a)[k]);
                    const lead = Number(v) > other;
                    return <span key={k} className={`min-w-[1.5rem] text-center rounded px-0.5 py-px ${lead ? 'bg-ink text-white font-semibold' : 'bg-black/[0.045] text-muted'}`}>{v}</span>;
                  })}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="px-3 py-1 border-t border-border-soft bg-surface-2">
        <span className={`text-[11px] ${match.status === 'completed' ? 'text-success font-medium' : 'text-muted'}`}>
          {bye ? 'No match played' :
            match.status === 'completed' ? (special ? RESULT_LABEL[match.resultType!] : match.score?.summary && event.scoring.type === 'freeform' ? match.score.summary : 'Completed') :
            match.status === 'cancelled' ? 'Cancelled' :
            match.status === 'live' ? 'In progress' :
            ready ? (match.scheduledAt ? `${match.scheduledAt}${match.scheduledTime ? ' · ' + match.scheduledTime : ''}` : 'Ready to play') : 'Awaiting participants'}
        </span>
      </div>
    </button>
  );
}
