import type { SportEvent } from '@/types/event';
import * as svc from '@/services/eventService';
import type { Result } from '@/services/eventService';
import { Card, Field, Input, Select } from '@/components/ui/primitives';
import { TieFormatBuilder } from '@/components/team/TieFormatBuilder';
import { useToast } from '@/hooks/useToast';

/** Format, scoring rules, team size and team-tie format for one event. */
export function FormatPanel({ event, onChange }: { event: SportEvent; onChange: (e: SportEvent) => void }) {
  const { show } = useToast();
  const locked = event.status !== 'setup';
  const run = (r: Result) => (r.error ? show(r.error, 'error') : r.event && onChange(r.event));
  const sc = event.scoring;
  const multi = sc.type === 'games' || sc.type === 'sets';
  const ts = event.teamSize;

  return (
    <div className="flex flex-col gap-4">
      {locked && <p className="text-sm bg-warning-dim text-warning rounded-lg px-3 py-2">🔒 Format is locked because the event has started.</p>}
      <Card className="p-4">
        <p className="text-sm font-medium text-ink mb-2">Tournament format</p>
        <div className="rounded-lg border-2 border-accent bg-accent-dim p-3">
          <p className="text-sm font-medium text-ink">Single elimination (knockout)</p>
          <p className="text-xs text-muted mt-0.5">Lose once and you're out. Round robin, double elimination and Swiss are planned — the draw engine is format-agnostic.</p>
        </div>
      </Card>

      <Card className="p-4">
        <p className="text-sm font-medium text-ink mb-3">Scoring</p>
        {multi ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Best of (${sc.unitLabel.toLowerCase()}s)`}>
              <Select disabled={locked} value={sc.bestOf} onChange={(e) => run(svc.setScoring(event, { ...sc, bestOf: Number(e.target.value) }))}>
                {[1, 3, 5, 7].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Field>
            <Field label={sc.type === 'sets' ? 'Games to win a set' : 'Points to win a game'}>
              <Input type="number" min={1} disabled={locked} value={sc.pointsToWin}
                onChange={(e) => { const p = Math.max(1, Number(e.target.value) || 1); run(svc.setScoring(event, { ...sc, pointsToWin: p, cap: sc.cap ? Math.max(sc.cap, p + 1) : undefined })); }} />
            </Field>
          </div>
        ) : (
          <p className="text-sm text-muted">{sc.type === 'freeform' ? 'Head-to-head races: record times and pick the winner.' : `One ${sc.totalLabel?.toLowerCase() ?? 'score'} total per match — the higher total wins (ties are not allowed in a knockout).`}</p>
        )}
        {multi && <p className="text-xs text-muted mt-2">Win by {sc.winBy}{sc.cap ? `, capped at ${sc.cap}` : ''}. Each {sc.unitLabel.toLowerCase()} is validated against these rules.</p>}
      </Card>

      {ts && (
        <Card className="p-4">
          <p className="text-sm font-medium text-ink mb-3">Team size</p>
          <div className="grid grid-cols-3 gap-3">
            {(['min', 'max', 'recommended'] as const).map((k) => (
              <Field key={k} label={k === 'min' ? 'Minimum' : k === 'max' ? 'Maximum' : 'Recommended'}>
                <Input type="number" min={1} disabled={locked} value={ts[k]}
                  onChange={(e) => {
                    const next = { ...ts, [k]: Math.max(1, Number(e.target.value) || 1) };
                    const errs = svc.validateTeamSize(next);
                    if (errs.length && k !== 'recommended') { if (k === 'min') next.max = Math.max(next.max, next.min); else next.min = Math.min(next.min, next.max); }
                    next.recommended = Math.min(Math.max(next.recommended, next.min), next.max);
                    run(svc.setTeamSize(event, next));
                  }} />
              </Field>
            ))}
          </div>
        </Card>
      )}

      {event.tieFormat && (
        <Card className="p-4">
          <p className="text-sm font-medium text-ink mb-1">Team tie format</p>
          <p className="text-xs text-muted mb-3">Each match won counts as one point for the team. The tie winner is decided by match wins — never by rally points.</p>
          <TieFormatBuilder value={event.tieFormat} disabled={locked} onChange={(f) => run(svc.setTieFormat(event, f))} />
        </Card>
      )}
    </div>
  );
}
