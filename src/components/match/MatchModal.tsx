import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { SportEvent } from '@/types/event';
import type { Match } from '@/types/match';
import type { Tournament } from '@/types/tournament';
import { getSport } from '@/data/sports';
import { entryNameMap } from '@/services/eventService';
import { clearMatch, submitResult, submitWalkover, updateMatchMeta } from '@/services/matchService';
import type { Result } from '@/services/eventService';
import { formatScore } from '@/services/scoringService';
import { conflictsForMatch } from '@/utils/scheduling';
import { Modal, ConfirmDialog } from '@/components/ui/Modal';
import { Badge, Field, Input, LiveDot, Select, Monogram } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { ScoreEntry } from './ScoreEntry';
import { TieEditor } from '@/components/team/TieEditor';
import { useToast } from '@/hooks/useToast';
import type { PersistOptions } from '@/services/cloudStore';
import { MAX_REASON_LENGTH, normalizeReason } from '@/utils/validators';
import { supabaseEnabled } from '@/services/supabaseClient';

export function MatchModal({ open, onClose, event, matchId, tournamentName, tournament, onChange, readOnly = false, isOwner = true }: {
  open: boolean; onClose: () => void; event: SportEvent; matchId: string | null; tournamentName: string;
  /** Optional: enables the scheduling-conflict warning (same court/time as another match). */
  tournament?: Tournament;
  onChange: (e: SportEvent, opts?: PersistOptions) => void;
  /** True for viewers (read-only access): hides every scoring/walkover/schedule control. */
  readOnly?: boolean;
  /** Owner vs operator (defaults to true for offline mode, where the single local user is always the owner).
   *  Only the owner may reopen/correct/clear an already-completed match's result — the database enforces the
   *  same rule independently inside save_event(), this just keeps an operator from seeing a control they'd
   *  be rejected for using. */
  isOwner?: boolean;
}) {
  const match = event.matches.find((m) => m.id === matchId) ?? null;
  const sport = getSport(event.sportId);
  return (
    <Modal open={open && !!match} onClose={onClose} width="max-w-xl"
      title={match ? `${match.roundName} · Match #${match.matchNumber}` : ''}
      subtitle={match ? `${tournamentName} / ${sport.name} / ${event.name} / ${match.roundName}` : undefined}>
      {match && <Body key={match.id} event={event} match={match} tournamentName={tournamentName} tournament={tournament} onChange={onChange} onClose={onClose} readOnly={readOnly} isOwner={isOwner} />}
    </Modal>
  );
}

function Body({ event, match, tournament, onChange, readOnly, isOwner }: {
  event: SportEvent; match: Match; tournamentName: string; tournament?: Tournament; onChange: (e: SportEvent, opts?: PersistOptions) => void; onClose: () => void; readOnly: boolean; isOwner: boolean;
}) {
  const { show } = useToast();
  const names = useMemo(() => entryNameMap(event), [event]);
  const nameA = match.entry1Id ? names.get(match.entry1Id) ?? 'TBD' : 'TBD';
  const nameB = match.entry2Id ? names.get(match.entry2Id) ?? 'TBD' : 'TBD';
  const [venue, setVenue] = useState(match.venue ?? '');
  const [court, setCourt] = useState(match.court ?? '');
  const [date, setDate] = useState(match.scheduledAt ?? '');
  const [time, setTime] = useState(match.scheduledTime ?? '');
  const [duration, setDuration] = useState(match.estimatedDurationMinutes ? String(match.estimatedDurationMinutes) : '');
  const [status, setStatus] = useState(match.status);
  const [confirm, setConfirm] = useState<null | 'clear' | 'wo-a' | 'wo-b'>(null);
  const [reason, setReason] = useState('');
  const [woKind, setWoKind] = useState<'walkover' | 'retirement' | 'disqualification'>('walkover');
  const conflict = useMemo(() => (tournament ? conflictsForMatch(tournament, match.id) : null), [tournament, match.id]);

  const setup = event.status === 'setup';
  const done = match.status === 'completed';
  const ready = !!match.entry1Id && !!match.entry2Id;
  const isTie = !!event.tieFormat;
  const editable = !setup && ready && !done && match.status !== 'cancelled' && !readOnly;

  const run = (r: Result, msg?: string, opts?: PersistOptions) => {
    if (r.error) return show(r.error, 'error');
    if (r.event) { onChange(r.event, opts); if (msg) show(msg, 'success'); }
  };

  /** Owner reopening a finalized match: the optional reason travels with the save to
   *  save_event(p_reason) and lands in the audit log. Empty → no reason; too long → blocked here
   *  AND re-checked by the database. */
  const clearWithReason = () => {
    const check = normalizeReason(reason);
    if (check.error) return show(check.error, 'error');
    run(clearMatch(event, match.id), 'Result cleared', { reason: check.value ?? undefined });
    setReason('');
  };

  const saveMeta = () => run(updateMatchMeta(event, match.id, {
    venue, court, scheduledAt: date, scheduledTime: time,
    estimatedDurationMinutes: duration ? Math.max(0, Number(duration) || 0) : undefined,
    status: status === match.status ? undefined : status,
  }), 'Match details saved');
  const winnerName = match.winnerId ? names.get(match.winnerId) : null;
  const resultLabel = match.resultType === 'walkover' ? 'Walkover' : match.resultType === 'retirement' ? 'Retirement' : match.resultType === 'disqualification' ? 'Disqualification' : 'Completed';

  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: getSport(event.sportId).name }, { label: event.name }, { label: match.roundName }]} />
      <div className="rounded-2xl border border-border bg-gradient-to-b from-surface-2 to-surface p-4 sm:p-5" aria-label="Match">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-5">
          <ScoreboardSide name={nameA} won={!!match.winnerId && match.winnerId === match.entry1Id} />
          <div className="flex flex-col items-center gap-1.5">
            <span className="text-[11px] font-semibold tracking-[0.18em] text-muted">VS</span>
            {match.status === 'live' ? <LiveDot label="LIVE" /> : null}
          </div>
          <ScoreboardSide name={nameB} won={!!match.winnerId && match.winnerId === match.entry2Id} />
        </div>
        {(match.scheduledAt || match.venue || match.court) && (
          <p className="mt-3 pt-3 border-t border-border-soft text-center text-xs text-muted">
            {[match.scheduledAt && `${match.scheduledAt}${match.scheduledTime ? ' · ' + match.scheduledTime : ''}`, match.venue, match.court].filter(Boolean).join('  ·  ')}
          </p>
        )}
      </div>

      {editable && (match.status === 'upcoming' || match.status === 'live') && (
        <div className="flex items-center justify-between gap-3 rounded-card border border-border px-3 py-2">
          <span className="text-sm text-ink/80 flex items-center gap-2">
            Status: {match.status === 'live' ? <LiveDot label="LIVE" /> : <Badge>Upcoming</Badge>}
          </span>
          {match.status === 'upcoming'
            ? <Button size="sm" variant="secondary" onClick={() => run(updateMatchMeta(event, match.id, { status: 'live' }), 'Match marked live')}>Mark live</Button>
            : <Button size="sm" variant="ghost" onClick={() => run(updateMatchMeta(event, match.id, { status: 'upcoming' }), 'Match set back to upcoming')}>Back to upcoming</Button>}
        </div>
      )}

      {match.status === 'bye' && (
        <div className="rounded-card bg-canvas border border-dashed border-border p-4 text-center">
          <p className="font-display font-semibold text-ink">BYE</p>
          <p className="text-sm text-muted mt-1">{names.get(match.advancerId ?? '')} advances automatically. No match, score or win is recorded.</p>
        </div>
      )}

      {setup && ready && <p className="text-sm text-warning bg-warning-dim rounded-lg px-3 py-2">Start the event (lock the draw) to record results. You can still schedule this match.</p>}
      {!ready && match.status !== 'bye' && <p className="text-sm text-muted text-center">Waiting for both participants to be decided.</p>}

      {done && (
        <div className="rounded-2xl border border-success/25 bg-success-dim/50 p-5 text-center">
          <Badge tone={match.resultType === 'normal' ? 'success' : 'warning'}>{resultLabel}</Badge>
          <p className="font-display font-semibold text-ink text-lg mt-2">{winnerName} advances</p>
          {match.resultType === 'normal' && !isTie && <p className="text-sm text-muted mt-1 tabular">{formatScore(match.score, event.scoring)}</p>}
          {match.resultType !== 'normal' && match.score?.summary && <p className="text-sm text-muted mt-1">{match.score.summary}</p>}
          {isTie && match.resultType === 'normal' && <p className="text-sm text-muted mt-1 tabular">Tie won {match.score?.summary}</p>}
          {!(isTie && match.resultType === 'normal') && !setup && !readOnly && isOwner && (
            <button onClick={() => setConfirm('clear')} className="text-xs text-danger font-medium mt-3 hover:underline">Clear result &amp; re-enter</button>
          )}
          {!(isTie && match.resultType === 'normal') && !setup && !readOnly && !isOwner && (
            <p className="text-xs text-muted mt-3">Only the tournament owner can correct a finalized result.</p>
          )}
        </div>
      )}

      {isTie && ready && !setup && match.status !== 'cancelled' && (match.resultType === 'normal' || !done) && (
        <TieEditor event={event} match={match} names={names} onChange={onChange} disabled={readOnly} />
      )}

      {editable && !isTie && (
        <ScoreEntry scoring={event.scoring} nameA={nameA} nameB={nameB} onSubmit={(s) =>
          run(submitResult(event, match.id, { games: s.games, winnerSide: s.winnerSide, summary: s.summary }), 'Result saved — winner advances')} />
      )}

      {editable && (
        <div className="rounded-card border border-border p-3">
          <p className="text-xs font-medium text-ink/70 mb-2">Did one side not play on?</p>
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Result type" className="h-8 w-auto text-xs" value={woKind} onChange={(e) => setWoKind(e.target.value as typeof woKind)}>
              <option value="walkover">Walkover</option>
              <option value="retirement">Retirement</option>
              <option value="disqualification">Disqualification</option>
            </Select>
            <Button size="sm" variant="secondary" onClick={() => setConfirm('wo-a')}>{nameA} advances</Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirm('wo-b')}>{nameB} advances</Button>
          </div>
        </div>
      )}

      {match.status !== 'bye' && conflict && (
        <div className="flex items-start gap-2 rounded-card bg-warning-dim border border-warning/30 px-3 py-2.5 text-sm text-warning">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>
            Scheduling conflict: {conflict.matches.filter((r) => r.match.id !== match.id).length} other match
            {conflict.matches.filter((r) => r.match.id !== match.id).length !== 1 ? 'es' : ''} share this time and place
            ({conflict.date} {conflict.time} · {conflict.place}).
          </span>
        </div>
      )}

      {match.status !== 'bye' && (
        <div className="border-t border-border pt-4 grid grid-cols-2 gap-3">
          <Field label="Date"><Input type="date" value={date} disabled={readOnly} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Time"><Input type="time" value={time} disabled={readOnly} onChange={(e) => setTime(e.target.value)} /></Field>
          <Field label="Venue"><Input value={venue} disabled={readOnly} onChange={(e) => setVenue(e.target.value)} placeholder="Hall / ground" /></Field>
          <Field label="Court / field / table"><Input value={court} disabled={readOnly} onChange={(e) => setCourt(e.target.value)} placeholder="e.g. Court 2" /></Field>
          <Field label="Estimated duration (minutes)"><Input type="number" min={0} value={duration} disabled={readOnly} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. 45" /></Field>
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <Field label="Status">
                <Select value={status} disabled={done || readOnly} onChange={(e) => setStatus(e.target.value as Match['status'])}>
                  {done && <option value="completed">Completed</option>}
                  <option value="upcoming">Upcoming</option>
                  <option value="live">Live</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </Field>
            </div>
            {!readOnly && <Button variant="secondary" onClick={saveMeta}>Save details</Button>}
          </div>
        </div>
      )}

      <ConfirmDialog open={confirm === 'clear'} onClose={() => setConfirm(null)} title="Correct finalized result" danger confirmLabel="Clear result"
        description="This match has already been finalized. Clearing it removes the winner from the next round — blocked if the winner has already played there — and lets you re-enter the score. Changing it may affect tournament progression."
        onConfirm={clearWithReason}>
        {supabaseEnabled && (
          <Field label="Reason for correction (optional)">
            <textarea rows={2} value={reason} maxLength={MAX_REASON_LENGTH} onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Wrong score entered by scorer."
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent" />
            <span className="text-[11px] text-muted tabular">{reason.length}/{MAX_REASON_LENGTH}</span>
          </Field>
        )}
      </ConfirmDialog>
      <ConfirmDialog open={confirm === 'wo-a' || confirm === 'wo-b'} onClose={() => setConfirm(null)} title={`Record ${woKind}?`} confirmLabel="Record"
        description={`${confirm === 'wo-a' ? nameA : nameB} advances. This is stored as a ${woKind}, not a BYE, and counts as a completed match.`}
        onConfirm={() => run(submitWalkover(event, match.id, confirm === 'wo-a' ? 'a' : 'b', woKind), `${woKind[0].toUpperCase()}${woKind.slice(1)} recorded`)} />
    </div>
  );
}

/** One competitor on the scoreboard header: identity mark, large name, winner flag. */
function ScoreboardSide({ name, won }: { name: string; won: boolean }) {
  return (
    <div className="min-w-0 flex flex-col items-center gap-2 text-center">
      <Monogram name={name} size={44} />
      <p className={`font-display font-semibold leading-tight break-words text-[15px] sm:text-lg ${won ? 'text-success' : 'text-ink'}`}>{name}</p>
      {won && <span className="text-[10px] font-semibold uppercase tracking-wider text-success bg-success-dim rounded-full px-2 py-0.5">Winner</span>}
    </div>
  );
}
