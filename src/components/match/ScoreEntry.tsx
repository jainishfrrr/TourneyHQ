import { useMemo, useState } from 'react';
import type { GameScore, ScoringConfig } from '@/types/score';
import { evaluateMatch } from '@/services/scoringService';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/primitives';
import { Minus, Plus } from 'lucide-react';

type Row = { a: string; b: string };

function toGames(rows: Row[]): GameScore[] {
  return rows
    .filter((r) => r.a !== '' || r.b !== '')
    .map((r) => ({ a: r.a === '' ? NaN : Number(r.a), b: r.b === '' ? NaN : Number(r.b) }));
}

/** Display-only tally of decided games/sets (never used to decide a winner — evaluateMatch does that). */
function tally(rows: GameScore[]): { a: number; b: number } {
  let a = 0, b = 0;
  for (const g of rows) {
    if (!Number.isFinite(g.a) || !Number.isFinite(g.b) || g.a === g.b) continue;
    if (g.a > g.b) a++; else b++;
  }
  return { a, b };
}

function Cell({ value, label, step, disabled, leading, onChange }: { value: string; label: string; step: string; disabled?: boolean; leading?: boolean; onChange: (v: string) => void }) {
  const n = value === '' ? 0 : Number(value);
  const bump = (d: number) => onChange(String(Math.max(0, n + d)));
  return (
    <div className="flex items-center gap-1">
      <button type="button" disabled={disabled || n <= 0} onClick={() => bump(-1)} aria-label={`Remove one point, ${step}`}
        className="h-14 w-11 shrink-0 rounded-xl border border-border text-muted hover:bg-canvas active:scale-95 transition disabled:opacity-30 flex items-center justify-center"><Minus size={16} /></button>
      <Input inputMode="numeric" aria-label={label} className={`h-14 text-center font-display text-2xl font-semibold tabular rounded-xl ${leading ? 'bg-success-dim/70 border-success/40' : ''}`} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      <button type="button" disabled={disabled} onClick={() => bump(1)} aria-label={`Add one point, ${step}`}
        className="h-14 w-12 shrink-0 rounded-xl bg-accent text-white hover:bg-accent-ink active:scale-95 transition disabled:opacity-30 flex items-center justify-center shadow-card"><Plus size={18} /></button>
    </div>
  );
}

export interface ScoreSubmit {
  games: GameScore[];
  winnerSide?: 'a' | 'b';
  summary?: string;
}

/** Score entry driven entirely by the event's ScoringConfig (games / sets / total / freeform). */
export function ScoreEntry({
  scoring, nameA, nameB, initial, disabled, submitLabel = 'Save result', onSubmit,
}: {
  scoring: ScoringConfig;
  nameA: string;
  nameB: string;
  initial?: GameScore[];
  disabled?: boolean;
  submitLabel?: string;
  onSubmit: (s: ScoreSubmit) => void;
}) {
  const multi = scoring.type === 'games' || scoring.type === 'sets';
  const [rows, setRows] = useState<Row[]>(
    initial && initial.length ? initial.map((g) => ({ a: String(g.a), b: String(g.b) })) : [{ a: '', b: '' }]
  );
  const [side, setSide] = useState<'a' | 'b' | null>(null);
  const [textA, setTextA] = useState('');
  const [textB, setTextB] = useState('');

  const games = useMemo(() => toGames(rows), [rows]);
  const evaluation = useMemo(() => evaluateMatch(scoring, games), [scoring, games]);
  const unit = scoring.unitLabel;
  const counts = useMemo(() => tally(games), [games]);

  const setCell = (i: number, k: 'a' | 'b', v: string) => {
    if (!/^\d{0,3}$/.test(v)) return;
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));
  };

  if (scoring.type === 'freeform') {
    return (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs text-muted mb-1 truncate">{nameA} — time / result</p>
            <Input value={textA} onChange={(e) => setTextA(e.target.value)} placeholder="e.g. 11.42s" disabled={disabled} />
          </div>
          <div>
            <p className="text-xs text-muted mb-1 truncate">{nameB} — time / result</p>
            <Input value={textB} onChange={(e) => setTextB(e.target.value)} placeholder="e.g. 11.58s" disabled={disabled} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Winner">
          {([['a', nameA], ['b', nameB]] as const).map(([k, n]) => (
            <button key={k} role="radio" aria-checked={side === k} disabled={disabled} onClick={() => setSide(k)}
              className={`h-10 rounded-lg border text-sm font-medium truncate px-2 ${side === k ? 'border-accent bg-accent-dim text-accent-ink' : 'border-border hover:bg-canvas'}`}>
              {n} wins
            </button>
          ))}
        </div>
        <Button disabled={disabled || !side} onClick={() => onSubmit({ games: [], winnerSide: side!, summary: `${nameA}: ${textA || '—'} · ${nameB}: ${textB || '—'}` })}>
          {submitLabel}
        </Button>
      </div>
    );
  }

  const shown = multi ? rows : rows.slice(0, 1);
  return (
    <div className="flex flex-col gap-3">
      {multi && (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl bg-ink text-white px-4 py-4 shadow-raised" aria-label="Scoreboard">
          <div className="min-w-0 text-center">
            <p className={`text-xs truncate ${evaluation.winner === 'a' ? 'text-emerald-300 font-semibold' : 'text-white/60'}`}>{nameA}</p>
            <p className={`font-display text-5xl font-semibold tabular leading-tight ${evaluation.winner === 'a' ? 'text-emerald-300' : 'text-white'}`}>{counts.a}</p>
          </div>
          <span className="text-[11px] font-medium text-white/50 uppercase tracking-wider">{unit}s won</span>
          <div className="min-w-0 text-center">
            <p className={`text-xs truncate ${evaluation.winner === 'b' ? 'text-emerald-300 font-semibold' : 'text-white/60'}`}>{nameB}</p>
            <p className={`font-display text-5xl font-semibold tabular leading-tight ${evaluation.winner === 'b' ? 'text-emerald-300' : 'text-white'}`}>{counts.b}</p>
          </div>
        </div>
      )}
      <div className="grid grid-cols-[52px_1fr_1fr] gap-x-2 gap-y-2.5 items-center">
        <span />
        <span className="text-xs font-medium text-ink/70 truncate text-center">{nameA}</span>
        <span className="text-xs font-medium text-ink/70 truncate text-center">{nameB}</span>
        {shown.map((r, i) => (
          <div key={i} className="contents">
            <span className="text-xs font-medium text-muted">{multi ? `${unit} ${i + 1}` : scoring.totalLabel ?? 'Score'}</span>
            <Cell leading={Number(r.a) > Number(r.b) && r.a !== '' && r.b !== ''} value={r.a} label={`${nameA} ${unit} ${i + 1}`} step={`${unit.toLowerCase()} ${i + 1}, first side`} disabled={disabled} onChange={(v) => setCell(i, 'a', v)} />
            <Cell leading={Number(r.b) > Number(r.a) && r.a !== '' && r.b !== ''} value={r.b} label={`${nameB} ${unit} ${i + 1}`} step={`${unit.toLowerCase()} ${i + 1}, second side`} disabled={disabled} onChange={(v) => setCell(i, 'b', v)} />
          </div>
        ))}
      </div>
      {multi && (
        <div className="flex gap-3">
          {rows.length < scoring.bestOf && (
            <button disabled={disabled} onClick={() => setRows((p) => [...p, { a: '', b: '' }])} className="text-xs text-accent font-medium hover:underline">
              + Add {unit.toLowerCase()}
            </button>
          )}
          {rows.length > 1 && (
            <button disabled={disabled} onClick={() => setRows((p) => p.slice(0, -1))} className="text-xs text-muted hover:text-danger">
              Remove last
            </button>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
        <p className={`text-xs ${evaluation.winner ? 'text-success font-medium' : games.length ? 'text-danger' : 'text-muted'}`} aria-live="polite">
          {evaluation.winner ? `Winner: ${evaluation.winner === 'a' ? nameA : nameB}` : games.length ? evaluation.errors[0] : (multi ? `Best of ${scoring.bestOf} · first to ${scoring.pointsToWin}` : `Enter ${scoring.totalLabel ?? 'score'} for both sides`)}
        </p>
        <Button disabled={disabled || !evaluation.winner} onClick={() => onSubmit({ games })}>{submitLabel}</Button>
      </div>
    </div>
  );
}
