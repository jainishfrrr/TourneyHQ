import { useCallback, useMemo, useRef, useState } from 'react';
import { Maximize2, Trophy, ZoomIn, ZoomOut } from 'lucide-react';
import type { SportEvent } from '@/types/event';
import { MatchCard } from '@/components/match/MatchCard';
import { Button } from '@/components/ui/Button';
import { entryNameMap, getChampion } from '@/services/eventService';
import { BracketConnectors, CONNECTOR_WIDTH } from './BracketConnectors';

const CARD_HEIGHT = 124;
const UNIT = 148;
const COLUMN_WIDTH = 308;
const HEADER = 28; // round title row
const CHAMPION_WIDTH = 190;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 1.3;

/** Event bracket. The bracket belongs to the event — never to the tournament. */
export function Bracket({ event, onMatchClick }: { event: SportEvent; onMatchClick?: (matchId: string) => void }) {
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const names = useMemo(() => entryNameMap(event), [event]);

  const rounds = useMemo(() => {
    const count = event.matches.length ? Math.max(...event.matches.map((m) => m.round)) + 1 : 0;
    return Array.from({ length: count }, (_, r) =>
      event.matches.filter((m) => m.round === r).sort((a, b) => a.slotInRound - b.slotInRound)
    );
  }, [event.matches]);

  const contentWidth = rounds.length * COLUMN_WIDTH + Math.max(0, rounds.length - 1) * CONNECTOR_WIDTH + 24 + CHAMPION_WIDTH;
  const totalHeight = rounds.length ? UNIT * rounds[0].length : 0;
  const contentHeight = totalHeight + HEADER;

  const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +z.toFixed(2)));
  const fit = useCallback(() => {
    const w = viewport.current?.clientWidth ?? contentWidth;
    setZoom(clamp(w / contentWidth));
  }, [contentWidth]);

  if (rounds.length === 0) return null;
  const champion = getChampion(event);
  // Jump straight to a round (essential on a phone, where the full draw is several screens wide).
  const jumpTo = (r: number) => {
    const left = r * (COLUMN_WIDTH + CONNECTOR_WIDTH) * zoom;
    viewport.current?.scrollTo?.({ left, behavior: 'smooth' });
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-xs text-muted hidden sm:flex items-center gap-3 flex-wrap">
          <span>Scroll sideways to follow the draw. Blue lines trace completed results.</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-live" /> Live</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-success" /> Winner</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-dashed border-ink/40" /> BYE</span>
        </p>
        <div className="flex items-center gap-1 ml-auto">
          <Button variant="ghost" size="sm" aria-label="Zoom out" onClick={() => setZoom((z) => clamp(z - 0.15))}><ZoomOut size={16} /></Button>
          <span className="text-xs text-muted w-10 text-center tabular" aria-live="polite">{Math.round(zoom * 100)}%</span>
          <Button variant="ghost" size="sm" aria-label="Zoom in" onClick={() => setZoom((z) => clamp(z + 0.15))}><ZoomIn size={16} /></Button>
          <Button variant="secondary" size="sm" aria-label="Fit bracket to width" onClick={fit}><Maximize2 size={14} /> Fit</Button>
        </div>
      </div>
      {rounds.length > 2 && (
        <nav aria-label="Jump to round" className="flex gap-1.5 overflow-x-auto bracket-scroll pb-2 mb-1">
          {rounds.map((round, r) => (
            <button key={r} type="button" onClick={() => jumpTo(r)}
              className="shrink-0 h-8 px-3 rounded-full border border-border bg-surface text-xs font-medium text-ink/75 hover:border-accent/50 hover:text-ink transition-colors">
              {round[0]?.roundName}
            </button>
          ))}
        </nav>
      )}
      <div ref={viewport} className="overflow-x-auto bracket-scroll bracket-surface border border-border rounded-card p-4 pb-5" tabIndex={0} aria-label="Bracket (scrollable)">
        {/* Outer box has the *scaled* size so the scroll area shrinks/grows with the zoom. */}
        <div style={{ width: contentWidth * zoom, height: contentHeight * zoom }}>
          <div style={{ width: contentWidth, height: contentHeight, transform: `scale(${zoom})`, transformOrigin: 'top left' }} className="flex items-start">
            {rounds.map((round, r) => {
              const slot = UNIT * Math.pow(2, r);
              const played = round.filter((m) => m.status !== 'bye');
              const doneCount = played.filter((m) => m.status === 'completed').length;
              return (
                <div key={r} className="flex items-start">
                  <div style={{ width: COLUMN_WIDTH }} className="snap-start">
                    <div className="flex items-center justify-between pr-2 mb-0 h-7">
                      <p className="text-[11px] font-semibold text-ink/80 uppercase tracking-[0.1em]">{round[0]?.roundName}</p>
                      {played.length > 0 && <span className={`text-[11px] tabular rounded-full px-2 py-0.5 ${doneCount === played.length ? 'bg-success-dim text-success font-medium' : 'bg-black/5 text-muted'}`}>{doneCount}/{played.length}</span>}
                    </div>
                    <div className="relative" style={{ height: totalHeight }}>
                      {round.map((m, i) => (
                        <div
                          key={m.id}
                          className="absolute left-0 right-2 flex items-center"
                          style={{ top: slot * (i + 0.5) - CARD_HEIGHT / 2, height: CARD_HEIGHT }}
                        >
                          <MatchCard match={m} event={event} names={names} showRound={false} onClick={onMatchClick ? () => onMatchClick(m.id) : undefined} />
                        </div>
                      ))}
                    </div>
                  </div>
                  {r < rounds.length - 1 && (
                    <div style={{ paddingTop: HEADER }}>
                      <BracketConnectors
                        matchesInRound={round.length}
                        unit={slot}
                        totalHeight={totalHeight}
                        done={round.map((m) => m.status === 'completed' || m.status === 'bye')}
                      />
                    </div>
                  )}
                </div>
              );
            })}
            <div className="pl-6 flex items-center" style={{ height: totalHeight, marginTop: HEADER, width: CHAMPION_WIDTH }}>
              <div className={`flex flex-col items-center gap-2 rounded-card border px-5 py-4 w-full ${champion ? 'border-warning/40 bg-gradient-to-b from-warning-dim to-surface shadow-raised' : 'border-dashed border-border-strong bg-surface'}`}>
                <Trophy size={24} className={champion ? 'text-warning' : 'text-ink/20'} />
                <span className="text-[11px] uppercase tracking-wider text-muted">Champion</span>
                <span className="font-display font-semibold text-sm text-ink text-center max-w-[140px]">{champion ? champion.name : 'TBD'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
