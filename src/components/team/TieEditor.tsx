import { useState } from 'react';
import type { SportEvent } from '@/types/event';
import type { Match } from '@/types/match';
import type { TieFixture } from '@/types/team';
import { Badge, Select } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ScoreEntry } from '@/components/match/ScoreEntry';
import { addDecider, buildTie, clearFixture, eligiblePlayers, isLineupComplete, recordFixture, setLineup } from '@/services/teamEventService';
import type { Result } from '@/services/eventService';
import { useToast } from '@/hooks/useToast';

/** Team tie: assign eligible players, score each individual match, tie winner comes from match wins. */
export function TieEditor({ event, match, names, disabled, onChange }: {
  event: SportEvent; match: Match; names: Map<string, string>; disabled?: boolean; onChange: (e: SportEvent) => void;
}) {
  const { show } = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const tie = event.ties[match.id] ?? buildTie(event, match.id, match.entry1Id!, match.entry2Id!);
  const playerName = (id: string) => event.players.find((p) => p.id === id)?.name ?? '';

  const run = (r: Result) => {
    if (r.error) show(r.error, 'error');
    else if (r.event) onChange(r.event);
    return !r.error;
  };

  const statusBadge = tie.status === 'completed' ? <Badge tone="success">Tie decided</Badge>
    : tie.status === 'needs_decider' ? <Badge tone="warning">Level — decider needed</Badge>
    : tie.status === 'in_progress' ? <Badge tone="accent">In progress</Badge> : <Badge>Not started</Badge>;

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-card border border-border bg-canvas p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="font-display font-semibold text-sm text-ink truncate flex-1 text-right">{names.get(tie.team1Id)}</p>
          <p className="font-display text-2xl font-semibold tabular text-ink px-2">{tie.team1Wins} – {tie.team2Wins}</p>
          <p className="font-display font-semibold text-sm text-ink truncate flex-1">{names.get(tie.team2Id)}</p>
        </div>
        <div className="flex items-center justify-center gap-2 mt-2">
          {statusBadge}
          <span className="text-xs text-muted">{tie.requiredWins} match wins needed · {tie.fixtures.length} matches</span>
        </div>
      </div>

      {tie.fixtures.map((f) => (
        <Fixture key={f.id} f={f} tie={tie} event={event} disabled={disabled} playerName={playerName}
          isOpen={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)}
          onLineup={(side, ids) => run(setLineup(event, match.id, f.id, side, ids))}
          onScore={(games) => { if (run(recordFixture(event, match.id, f.id, games))) setOpen(null); }}
          onClear={() => run(clearFixture(event, match.id, f.id))}
          names={names} />
      ))}

      {tie.status === 'needs_decider' && !disabled && (
        <Button variant="secondary" onClick={() => run(addDecider(event, match.id))}>Add deciding match</Button>
      )}
    </div>
  );
}

function Fixture({ f, tie, event, disabled, playerName, isOpen, onToggle, onLineup, onScore, onClear, names }: {
  f: TieFixture; tie: import('@/types/team').TeamTie; event: SportEvent; disabled?: boolean; playerName: (id: string) => string;
  isOpen: boolean; onToggle: () => void; onLineup: (side: 'a' | 'b', ids: string[]) => void;
  onScore: (g: import('@/types/score').GameScore[]) => void; onClear: () => void; names: Map<string, string>;
}) {
  const locked = disabled || f.status !== 'pending';
  const complete = isLineupComplete(f);
  const sides: { side: 'a' | 'b'; teamId: string; ids: string[] }[] = [
    { side: 'a', teamId: tie.team1Id, ids: f.team1PlayerIds },
    { side: 'b', teamId: tie.team2Id, ids: f.team2PlayerIds },
  ];
  const label = (ids: string[]) => ids.map(playerName).filter(Boolean).join(' + ') || '—';

  return (
    <div className={`rounded-card border bg-surface ${f.status === 'cancelled' ? 'opacity-50' : ''} border-border`}>
      <div className="flex items-center justify-between px-3 py-2.5 gap-2">
        <div className="min-w-0">
          <p className="text-[11px] text-muted tabular">Match {f.order}</p>
          <p className="text-sm font-medium text-ink">{f.label}</p>
        </div>
        {f.status === 'completed' ? (
          <div className="text-right">
            <p className="text-xs tabular text-ink">{f.games.map((g) => `${g.a}-${g.b}`).join(', ')}</p>
            <p className="text-[11px] text-success font-medium">{f.winnerSide === 'a' ? names.get(tie.team1Id) : names.get(tie.team2Id)} won</p>
          </div>
        ) : f.status === 'cancelled' ? <Badge>Cancelled</Badge> : <Badge tone={complete ? 'accent' : 'default'}>{complete ? 'Ready' : 'Line-up needed'}</Badge>}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-3 pb-3">
        {sides.map(({ side, teamId, ids }) => {
          const pool = eligiblePlayers(event, teamId, f.category);
          return (
            <div key={side} className="flex flex-col gap-1.5">
              <p className="text-[11px] text-muted truncate">{names.get(teamId)}</p>
              {locked ? <p className="text-sm text-ink/80">{label(ids)}</p> :
                ids.map((sel, i) => {
                  const others = ids.filter((_, k) => k !== i);
                  const first = pool.find((p) => p.id === others[0]);
                  const options = pool.filter((p) => !others.includes(p.id) &&
                    !(f.category === 'mixed_doubles' && first && p.gender === first.gender));
                  return (
                    <Select key={i} aria-label={`${names.get(teamId)} player ${i + 1} for match ${f.order}`} className="h-9" value={sel}
                      onChange={(e) => { const next = [...ids]; next[i] = e.target.value; onLineup(side, next); }}>
                      <option value="">{f.playersPerSide === 2 ? `Player ${i + 1}` : 'Select player'}</option>
                      {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  );
                })}
              {!locked && pool.length === 0 && <p className="text-[11px] text-danger">No eligible players registered.</p>}
            </div>
          );
        })}
      </div>

      {f.status === 'pending' && !disabled && (
        <div className="px-3 pb-3">
          {isOpen ? (
            <div className="border-t border-border pt-3">
              <ScoreEntry scoring={event.scoring} nameA={label(f.team1PlayerIds)} nameB={label(f.team2PlayerIds)} onSubmit={(s) => onScore(s.games)} />
            </div>
          ) : (
            <Button size="sm" variant="secondary" disabled={!complete} onClick={onToggle}>Enter score</Button>
          )}
        </div>
      )}
      {f.status === 'completed' && !disabled && (
        <div className="px-3 pb-3"><button onClick={onClear} className="text-xs text-danger font-medium hover:underline">Clear result</button></div>
      )}
    </div>
  );
}
