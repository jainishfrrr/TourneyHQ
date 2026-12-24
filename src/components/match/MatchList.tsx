import { CalendarClock, MapPin } from 'lucide-react';
import type { SportEvent } from '@/types/event';
import type { Match, MatchStatus } from '@/types/match';
import { getSport } from '@/data/sports';
import { entryNameMap } from '@/services/eventService';
import { formatScore } from '@/services/scoringService';
import { Badge, Card, EmptyState, Monogram, SportChip } from '@/components/ui/primitives';
import { isReady } from '@/utils/bracketGenerator';

const TONE: Record<MatchStatus, 'default' | 'success' | 'danger' | 'accent' | 'warning'> = {
  upcoming: 'default', live: 'accent', completed: 'success', cancelled: 'danger', bye: 'default',
};
const RAIL: Record<MatchStatus, string> = {
  upcoming: 'bg-border-strong', live: 'bg-live', completed: 'bg-success', cancelled: 'bg-danger/60', bye: 'bg-border',
};

export interface MatchRow { event: SportEvent; match: Match }

/** Match cards, used at event level and (with showEvent) across a whole tournament. */
export function MatchList({ rows, onOpen, showEvent = false }: { rows: MatchRow[]; onOpen: (eventId: string, matchId: string) => void; showEvent?: boolean }) {
  if (rows.length === 0) return <Card><EmptyState title="No matches match these filters" /></Card>;
  const maps = new Map<string, Map<string, string>>();
  const namesFor = (e: SportEvent) => { if (!maps.has(e.id)) maps.set(e.id, entryNameMap(e)); return maps.get(e.id)!; };

  return (
    <div className="flex flex-col gap-2.5">
      {rows.map(({ event, match: m }) => {
        const names = namesFor(event);
        const nm = (id: string | null) => (id ? names.get(id) ?? '?' : 'TBD');
        const clickable = isReady(m);
        const special = m.resultType && m.resultType !== 'normal' && m.resultType !== 'bye';
        const tie = event.ties[m.id];
        const sides = [{ id: m.entry1Id }, { id: m.entry2Id }];
        const when = m.scheduledAt ? `${m.scheduledAt}${m.scheduledTime ? ' · ' + m.scheduledTime : ''}` : null;
        return (
          <button key={m.id} onClick={() => clickable && onOpen(event.id, m.id)} disabled={!clickable}
            className={`group relative text-left bg-surface border border-border rounded-card shadow-card pl-5 pr-4 py-3.5 grid grid-cols-1 sm:grid-cols-[7.5rem_1fr_auto] items-center gap-x-6 gap-y-3 overflow-hidden transition-all duration-150 ${clickable ? 'hover:border-accent/40 hover:shadow-raised cursor-pointer' : 'cursor-default opacity-70'}`}>
            <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${RAIL[m.status]}`} />
            <div className="min-w-0">
              <p className="text-xs text-muted tabular">#{m.matchNumber}</p>
              <p className="text-xs font-semibold text-ink">{m.roundName}</p>
              {showEvent && <p className="text-[11px] text-muted truncate mt-1 flex items-center gap-1.5"><SportChip sportId={event.sportId} size="sm" /> {event.name}</p>}
            </div>
            <div className="min-w-0 flex flex-col gap-1.5">
              {sides.map((side, i) => {
                const won = !!m.winnerId && m.winnerId === side.id;
                return (
                  <p key={i} className={`flex items-center gap-2 text-sm min-w-0 ${won ? 'font-semibold text-ink' : m.winnerId ? 'text-muted' : 'text-ink/85'}`}>
                    <Monogram name={nm(side.id)} size={22} />
                    <span className="truncate">{nm(side.id)}</span>
                    {won && <span className="text-success text-[10px]" aria-label="Winner">●</span>}
                  </p>
                );
              })}
            </div>
            <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 text-right">
              <div className="text-xs text-muted flex flex-col sm:items-end gap-0.5">
                {when && <span className="flex items-center gap-1"><CalendarClock size={12} /> {when}</span>}
                {m.venue && <span className="flex items-center gap-1"><MapPin size={12} /> {m.venue}</span>}
                {!when && !m.venue && <span>—</span>}
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-sm text-ink tabular font-semibold">
                  {special ? <span className="uppercase text-xs font-semibold text-warning">{m.resultType}</span>
                    : tie && m.status === 'completed' ? `${tie.team1Wins} – ${tie.team2Wins}` : formatScore(m.score, event.scoring)}
                </span>
                <Badge tone={TONE[m.status]}>{m.status}</Badge>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
