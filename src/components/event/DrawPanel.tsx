import { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Play, RotateCcw, Shuffle, Sparkles, XCircle } from 'lucide-react';
import type { DrawMethod, SportEvent } from '@/types/event';
import { getParticipants, setSeed, validateEvent } from '@/services/eventService';
import type { Result } from '@/services/eventService';
import { generateDraw, startEvent, swapSlots } from '@/services/drawService';
import { validateDraw } from '@/services/byeService';
import { Badge, Card, Select } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Modal';
import { DrawEditor } from './DrawEditor';
import { useToast } from '@/hooks/useToast';

const METHODS: { key: DrawMethod; label: string; desc: string }[] = [
  { key: 'seeded', label: 'Seeded', desc: 'Seeds are spread across the bracket; unseeded players are placed randomly.' },
  { key: 'random', label: 'Random', desc: 'Everyone is placed randomly (BYEs included).' },
  { key: 'manual', label: 'Manual', desc: 'Start from a draw and arrange positions yourself.' },
];

/** Draw setup: method, seeds, generate / randomize / apply seeding / manual editor, validation and lock. */
export function DrawPanel({ event, onChange, mode, onStarted }: {
  event: SportEvent; onChange: (e: SportEvent) => void; mode: 'wizard' | 'event'; onStarted?: () => void;
}) {
  const { show } = useToast();
  const [method, setMethod] = useState<DrawMethod>(event.draw?.method ?? 'seeded');
  const [confirmStart, setConfirmStart] = useState(false);
  const locked = event.status !== 'setup';
  const parts = useMemo(() => getParticipants(event), [event]);
  const validation = useMemo(() => validateDraw(event), [event]);
  const problems = useMemo(() => validateEvent(event), [event]);

  const run = (r: Result, msg?: string) => {
    if (r.error) return show(r.error, 'error');
    if (r.event) { onChange(r.event); if (msg) show(msg, 'success'); }
  };
  const gen = (m: DrawMethod, msg: string) => { setMethod(m); run(generateDraw(event, m), msg); };
  const start = () => {
    const r = startEvent(event);
    if (r.errors) return show(r.errors[0], 'error');
    onChange(r.event!);
    show('Event started — draw locked', 'success');
    onStarted?.();
  };

  const used = new Set(Object.values(event.seeds));
  return (
    <div className="flex flex-col gap-5">
      {locked && (
        <div className="flex items-center gap-2 rounded-lg bg-ink text-white px-4 py-3 text-sm"><Lock size={15} /> Draw Locked — reset the event to change the draw.</div>
      )}

      {!locked && (
        <>
          <Card className="p-4">
            <p className="text-sm font-medium text-ink mb-3">Draw method</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Draw method">
              {METHODS.map((m) => (
                <button key={m.key} role="radio" aria-checked={method === m.key} onClick={() => setMethod(m.key)}
                  className={`text-left rounded-lg border p-3 transition-colors ${method === m.key ? 'border-accent bg-accent-dim' : 'border-border hover:border-ink/25'}`}>
                  <span className="text-sm font-medium text-ink">{m.label}</span>
                  <span className="block text-xs text-muted mt-0.5">{m.desc}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              <Button disabled={problems.some((p) => p.includes('at least 2'))} onClick={() => gen(method, event.draw ? 'Draw regenerated' : 'Draw generated')}>
                {event.draw ? <RotateCcw size={15} /> : <Sparkles size={15} />} {event.draw ? 'Regenerate draw' : 'Generate draw'}
              </Button>
              <Button variant="secondary" disabled={parts.length < 2} onClick={() => gen('random', 'Draw randomized')}><Shuffle size={15} /> Randomize</Button>
              <Button variant="secondary" disabled={parts.length < 2} onClick={() => gen('seeded', 'Seeding applied')}>Apply seeding</Button>
            </div>
            {parts.length < 2 && <p className="text-xs text-muted mt-2">Add at least 2 participants to generate a draw.</p>}
          </Card>

          {parts.length >= 2 && (
            <Card className="p-4">
              <p className="text-sm font-medium text-ink mb-1">Seeds <span className="text-muted font-normal">(optional)</span></p>
              <p className="text-xs text-muted mb-3">Seed 1 is placed at the top of the draw, seed 2 in the opposite half. Use "Apply seeding" afterwards.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {parts.map((p) => (
                  <div key={p.id} className="flex items-center gap-2">
                    <Select aria-label={`Seed for ${p.name}`} className="w-20 h-9" value={event.seeds[p.id] ?? ''}
                      onChange={(e) => run(setSeed(event, p.id, e.target.value ? Number(e.target.value) : null))}>
                      <option value="">—</option>
                      {Array.from({ length: parts.length }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n} disabled={used.has(n) && event.seeds[p.id] !== n}>{n}</option>
                      ))}
                    </Select>
                    <span className="text-sm text-ink truncate">{p.name}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      {event.draw && (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-sm font-medium text-ink">{locked ? 'Draw' : 'Draft draw'} <span className="text-muted font-normal">· {event.draw.size} slots · {event.draw.slots.filter((s) => s === 'BYE').length} BYEs</span></p>
              <Badge tone={locked ? 'success' : 'warning'}>{locked ? '🔒 Locked' : event.draw.method === 'manual' ? 'Draft · manual' : `Draft · ${event.draw.method}`}</Badge>
            </div>
            <DrawEditor event={event} disabled={locked} onSwap={(i, j) => run(swapSlots(event, i, j))} />
          </Card>

          <Card className="p-4">
            <details open={!(locked && validation.valid)} className="group">
              <summary className="flex items-center justify-between cursor-pointer list-none text-sm font-medium text-ink">
                <span>Draw validation {validation.valid && <span className="text-success font-normal">· all {validation.checks.length} checks passed</span>}</span>
                <span className="text-xs text-muted font-normal group-open:hidden">Show</span>
                <span className="text-xs text-muted font-normal hidden group-open:inline">Hide</span>
              </summary>
              <ul className="flex flex-col gap-1.5 mt-3">
                {validation.checks.map((c) => (
                  <li key={c.label} className="flex items-start gap-2 text-sm">
                    {c.ok ? <CheckCircle2 size={16} className="text-success mt-0.5 shrink-0" /> : <XCircle size={16} className="text-danger mt-0.5 shrink-0" />}
                    <span className={c.ok ? 'text-ink/80' : 'text-danger'}>{c.label}{c.detail && !c.ok ? ` — ${c.detail}` : ''}</span>
                  </li>
                ))}
              </ul>
            </details>
            {!locked && problems.length > 0 && (
              <ul className="mt-3 pt-3 border-t border-border flex flex-col gap-1">
                {problems.map((p) => <li key={p} className="text-sm text-danger">{p}</li>)}
              </ul>
            )}
          </Card>

          {mode === 'event' && !locked && (
            <div className="flex justify-end">
              <Button size="lg" disabled={!validation.valid || problems.length > 0} onClick={() => setConfirmStart(true)}><Play size={16} /> Start event</Button>
            </div>
          )}
        </>
      )}
      <ConfirmDialog open={confirmStart} onClose={() => setConfirmStart(false)} onConfirm={start} confirmLabel="Lock draw & start"
        title="Start this event?" description="The draw becomes locked and matches can be scored. To change it later you'll need to reset the event, which clears all results." />
    </div>
  );
}
