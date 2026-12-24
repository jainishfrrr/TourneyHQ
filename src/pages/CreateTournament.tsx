import { useMemo, useRef, useState } from 'react';
import { uuidv4 } from '@/utils/id';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Play, Trash2 } from 'lucide-react';
import type { SportEvent } from '@/types/event';
import type { SportId } from '@/types/sport';
import { getSport, SPORT_LIST } from '@/data/sports';
import { createEvent, eventLabel, getParticipants, participantNoun, validateEvent } from '@/services/eventService';
import { generateDraw, startEvent } from '@/services/drawService';
import { validateDraw } from '@/services/byeService';
import { tournamentService } from '@/services/tournamentService';
import { validateTournamentDetails } from '@/utils/validators';
import { EventPicker } from '@/components/event/EventCard';
import { RosterEditor } from '@/components/event/RosterEditor';
import { FormatPanel } from '@/components/event/FormatPanel';
import { DrawPanel } from '@/components/event/DrawPanel';
import { Badge, Card, Field, Input, PageHeader, SectionHeader, SportChip, Textarea } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';
import { supabaseEnabled } from '@/services/supabaseClient';

const STEPS = ['Details', 'Sports', 'Events', 'Participants', 'Format', 'Draw', 'Review'] as const;
const DRAFT_TID = 'draft';

export function CreateTournament() {
  useDocumentTitle('New tournament');
  const navigate = useNavigate();
  const { show } = useToast();
  const [step, setStep] = useState(0);
  const [details, setDetails] = useState({ name: '', description: '', location: '', startDate: '', endDate: '' });
  const [sportIds, setSportIds] = useState<SportId[]>([]);
  const [events, setEvents] = useState<SportEvent[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [accessPassword, setAccessPassword] = useState('');
  const [ownerSecret, setOwnerSecret] = useState('');
  const [creating, setCreating] = useState(false);
  const inFlight = useRef(false);
  const attempt = useRef<{ fingerprint: string; requestId: string; secret: string } | null>(null);
  const [reveal, setReveal] = useState<{ code: string; secret: string; tournamentId: string } | null>(null);

  const current = events.find((e) => e.id === selected) ?? events[0] ?? null;
  const setDetail = (k: keyof typeof details) => (e: { target: { value: string } }) => setDetails({ ...details, [k]: e.target.value });
  const replaceEvent = (e: SportEvent) => setEvents((prev) => prev.map((x) => (x.id === e.id ? e : x)));

  const toggleSport = (id: SportId) => {
    if (sportIds.includes(id)) {
      setSportIds(sportIds.filter((s) => s !== id));
      setEvents(events.filter((e) => e.sportId !== id));
    } else setSportIds([...sportIds, id]);
  };
  const toggleEventType = (sportId: SportId, key: string) => {
    const existing = events.find((e) => e.sportId === sportId && e.eventTypeKey === key);
    if (existing) setEvents(events.filter((e) => e.id !== existing.id));
    else setEvents([...events, createEvent(DRAFT_TID, sportId, key)]);
  };

  const detailErrors = [
    ...validateTournamentDetails(details.name, details.startDate, details.endDate),
    ...(supabaseEnabled && accessPassword.trim().length > 0 && accessPassword.trim().length < 4 ? ['Access password must be at least 4 characters.'] : []),
    ...(supabaseEnabled && accessPassword.trim().length === 0 ? ['Set an access password so you can share this tournament with operators.'] : []),
  ];
  const canAdvance = (s: number): boolean =>
    s === 0 ? detailErrors.length === 0 : s === 1 ? sportIds.length > 0 : s === 2 ? events.length > 0 : true;

  const go = (to: number) => {
    if (to > step && !canAdvance(step)) return show(step === 0 ? detailErrors[0] : step === 1 ? 'Select at least one sport.' : 'Add at least one event.', 'error');
    // moving into Review: make sure every event with a valid roster has a draw
    if (to === 6) {
      setEvents((prev) => prev.map((e) => {
        if (e.draw || validateEvent(e).some((m) => m.includes('at least 2'))) return e;
        const r = generateDraw(e, Object.keys(e.seeds).length ? 'seeded' : 'random');
        return r.event ?? e;
      }));
    }
    setStep(to);
    if (!selected && events[0]) setSelected(events[0].id);
  };

  const issues = useMemo(() => events.map((e) => ({ e, list: [...validateEvent(e), ...(e.draw ? validateDraw(e).errors : ['Draw has not been generated.'])] })), [events]);
  const blocked = issues.some((i) => i.list.length > 0);

  const create = async (startAll: boolean) => {
    if (blocked) return show('Fix the issues (or remove the event) before creating the tournament.', 'error');
    let evs = events;
    if (startAll) {
      evs = [];
      for (const e of events) {
        const r = startEvent(e);
        if (!r.event) return show(r.errors?.[0] ?? 'Could not start an event.', 'error');
        evs.push(r.event);
      }
    }

    if (supabaseEnabled) {
      if (inFlight.current) return; // double-click / double-submit guard
      inFlight.current = true;
      setCreating(true);
      try {
        // Identical inputs => identical request id + owner secret, so a retry after a lost response or a
        // failure is recognised by the server and never creates a second tournament or re-inserts events.
        const trimmed = { ...details, name: details.name.trim() };
        const fingerprint = JSON.stringify([trimmed, accessPassword.trim(), ownerSecret.trim(), evs]);
        if (attempt.current?.fingerprint !== fingerprint) {
          attempt.current = { fingerprint, requestId: uuidv4(), secret: ownerSecret.trim() || Math.random().toString(36).slice(2, 10).toUpperCase() };
        }
        const { requestId, secret } = attempt.current;
        const r = await tournamentService.createOnline(trimmed, evs, accessPassword.trim(), secret, requestId);
        if (r.error || !r.code || !r.tournamentId) return show(r.error ?? 'Could not create the tournament.', 'error');
        show(startAll ? 'Tournament created — all events started' : 'Tournament created', 'success');
        if (r.warning) show(r.warning, 'error');
        setReveal({ code: r.code, secret, tournamentId: r.tournamentId });
      } finally {
        inFlight.current = false;
        setCreating(false);
      }
      return;
    }

    const t = tournamentService.create({ ...details, name: details.name.trim() }, evs);
    show(startAll ? 'Tournament created — all events started' : 'Tournament created', 'success');
    navigate(`/tournaments/${t.id}`);
  };

  return (
    <div className="px-5 md:px-8 py-6 md:py-8 max-w-5xl mx-auto pb-24">
      <PageHeader eyebrow="New" title="Create tournament" description="Sports, events, participants, format and draws — step by step." />

      <ol className="flex items-center mb-6 rounded-card border border-border bg-surface px-4 py-3 shadow-card" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center flex-1 last:flex-none">
            <button onClick={() => i < step && go(i)} disabled={i > step} className="flex items-center gap-2 shrink-0" aria-current={i === step ? 'step' : undefined}>
              <span className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-semibold transition-colors ${i < step ? 'bg-success text-white' : i === step ? 'bg-ink text-white shadow-ring' : 'bg-black/5 text-muted'}`}>{i < step ? <Check size={13} /> : i + 1}</span>
              <span className={`text-xs font-medium hidden lg:inline ${i === step ? 'text-ink' : 'text-muted'}`}>{s}</span>
            </button>
            {i < STEPS.length - 1 && <div className={`flex-1 h-px mx-2 ${i < step ? 'bg-success' : 'bg-border'}`} />}
          </li>
        ))}
      </ol>
      <p className="lg:hidden text-xs font-medium text-ink/70 -mt-3 mb-4">Step {step + 1} of {STEPS.length}: <span className="text-ink">{STEPS[step]}</span></p>

      {step === 0 && (
        <Card className="p-5 sm:p-6 flex flex-col gap-4">
          <SectionHeader title="Tournament details" description="Name and place are what people search for in Discover." />
          <Field label="Tournament name"><Input value={details.name} onChange={setDetail('name')} placeholder="e.g. Ahmedabad Sports Championship 2026" /></Field>
          <Field label="Location"><Input value={details.location} onChange={setDetail('location')} placeholder="City, venue" /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Start date"><Input type="date" value={details.startDate} onChange={setDetail('startDate')} /></Field>
            <Field label="End date"><Input type="date" value={details.endDate} onChange={setDetail('endDate')} /></Field>
          </div>
          <Field label="Description" hint="Optional"><Textarea rows={3} value={details.description} onChange={setDetail('description')} /></Field>
          {supabaseEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-border">
              <Field label="Access password" hint="Share this with anyone who should manage matches and scores">
                <Input type="text" value={accessPassword} onChange={(e) => setAccessPassword(e.target.value)} placeholder="e.g. ABC@12345" />
              </Field>
              <Field label="Owner key" hint="Optional — recovers OWNER access on another device. Auto-generated if left blank.">
                <Input type="text" value={ownerSecret} onChange={(e) => setOwnerSecret(e.target.value)} placeholder="Leave blank to auto-generate" />
              </Field>
            </div>
          )}
        </Card>
      )}

      {step === 1 && (
        <Card className="p-6">
          <SectionHeader title="Select sports" description="Pick every sport in this tournament — they all belong to the same parent tournament." count={sportIds.length} />
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {SPORT_LIST.map((s) => {
              const on = sportIds.includes(s.id);
              return (
                <button key={s.id} onClick={() => toggleSport(s.id)} role="checkbox" aria-checked={on}
                  className={`text-left p-4 rounded-card border transition-all ${on ? 'border-accent bg-accent-dim ring-1 ring-accent' : 'border-border bg-surface hover:border-ink/25 hover:-translate-y-0.5'}`}>
                  <div className="flex items-start justify-between mb-2"><SportChip sportId={s.id} size="lg" />{on && <span className="h-5 w-5 rounded-full bg-accent text-white flex items-center justify-center"><Check size={12} /></span>}</div>
                  <div className="font-display font-medium text-sm text-ink">{s.name}</div>
                  <div className="text-xs text-muted mt-0.5">{s.description}</div>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-4">
          {sportIds.map((sid) => {
            const sport = getSport(sid);
            return (
              <Card key={sid} className="p-5">
                <p className="font-display font-semibold text-ink mb-3 flex items-center gap-2"><SportChip sportId={sid} size="sm" /> {sport.name}</p>
                <div className="flex flex-wrap gap-2">
                  {sport.eventTypes.map((t) => {
                    const on = events.some((e) => e.sportId === sid && e.eventTypeKey === t.key);
                    return (
                      <button key={t.key} role="checkbox" aria-checked={on} onClick={() => toggleEventType(sid, t.key)}
                        className={`rounded-full border px-3.5 h-9 text-sm font-medium flex items-center gap-1.5 transition-colors ${on ? 'border-ink bg-ink text-white' : 'border-border bg-surface text-ink hover:border-ink/40'}`}>
                        {on && <Check size={13} />}{t.label}
                        <span className={`text-[10px] ${on ? 'text-white/60' : 'text-muted'}`}>{t.participantType === 'individual' ? '1' : t.participantType === 'pair' ? '2' : 'team'}</span>
                      </button>
                    );
                  })}
                </div>
              </Card>
            );
          })}
          <p className="text-xs text-muted">Each event gets its own participants, format, draw, matches and results.</p>
        </div>
      )}

      {(step === 3 || step === 4 || step === 5) && current && (
        <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-5">
          <EventPicker events={events} selectedId={current.id} onSelect={setSelected} valid={(e) => validateEvent(e).length === 0} />
          <div>
            <h2 className="font-display font-semibold text-ink mb-4 flex items-center gap-2"><SportChip sportId={current.sportId} size="sm" /> {eventLabel(current)}</h2>
            {step === 3 && <RosterEditor event={current} onChange={replaceEvent} />}
            {step === 4 && <FormatPanel event={current} onChange={replaceEvent} />}
            {step === 5 && <DrawPanel event={current} onChange={replaceEvent} mode="wizard" />}
          </div>
        </div>
      )}

      {step === 6 && (
        <div className="flex flex-col gap-4">
          <Card className="p-5 border-l-4 border-l-accent">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent mb-1">Review</p>
            <p className="font-display text-lg font-semibold text-ink">{details.name}</p>
            <p className="text-xs text-muted mt-1">{sportIds.length} sports · {events.length} events{details.location ? ` · ${details.location}` : ''}</p>
          </Card>
          {issues.map(({ e, list }) => (
            <Card key={e.id} className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-ink flex items-center gap-2"><SportChip sportId={e.sportId} size="sm" /> {eventLabel(e)}</p>
                  <p className="text-xs text-muted mt-0.5">{getParticipants(e).length} {participantNoun(e)}{e.draw ? ` · ${e.draw.size}-slot draw (${e.draw.method}) · ${e.draw.slots.filter((s) => s === 'BYE').length} BYEs` : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  {list.length === 0 ? <Badge tone="success">Ready</Badge> : <Badge tone="danger">{list.length} issue{list.length > 1 ? 's' : ''}</Badge>}
                  <button onClick={() => setEvents(events.filter((x) => x.id !== e.id))} aria-label={`Remove ${eventLabel(e)}`} className="p-1.5 rounded-md text-muted hover:text-danger hover:bg-danger-dim"><Trash2 size={15} /></button>
                </div>
              </div>
              {list.length > 0 && <ul className="mt-3 pt-3 border-t border-border flex flex-col gap-1">{list.map((m) => <li key={m} className="text-sm text-danger">{m}</li>)}</ul>}
            </Card>
          ))}
          {events.length === 0 && <Card className="p-5 text-sm text-muted">All events were removed. Go back to add at least one.</Card>}
        </div>
      )}

      <div className="fixed md:static bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:bottom-auto inset-x-0 z-20 md:z-auto flex items-center justify-between gap-2 px-4 py-3 md:p-0 md:mt-6 bg-surface/95 backdrop-blur border-t border-border md:border-0 md:bg-transparent">
        <Button variant="secondary" onClick={() => go(step - 1)} disabled={step === 0}><ChevronLeft size={16} /> Back</Button>
        {step < STEPS.length - 1 ? (
          <Button onClick={() => go(step + 1)}>Next <ChevronRight size={16} /></Button>
        ) : (
          <div className="flex gap-2 flex-wrap justify-end">
            <Button variant="secondary" onClick={() => create(false)} disabled={events.length === 0 || creating}>Create as draft</Button>
            <Button onClick={() => create(true)} disabled={events.length === 0 || creating}><Play size={15} /> {creating ? 'Creating…' : 'Create & start all'}</Button>
          </div>
        )}
      </div>

      <Modal open={!!reveal} onClose={() => {}} title="Tournament created" width="max-w-md">
        {reveal && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted">Share the code and password with anyone who should manage matches. Save the owner key somewhere safe — it's shown only this once.</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border border-border p-3"><p className="text-[10px] uppercase text-muted mb-1">Code</p><p className="font-display font-semibold tabular">{reveal.code}</p></div>
              <div className="rounded-lg border border-border p-3"><p className="text-[10px] uppercase text-muted mb-1">Password</p><p className="font-display font-semibold tabular">{accessPassword}</p></div>
              <div className="rounded-lg border-2 border-warning bg-warning-dim p-3"><p className="text-[10px] uppercase text-warning mb-1">Owner key</p><p className="font-display font-semibold tabular break-all">{reveal.secret}</p></div>
            </div>
            <p className="text-xs text-warning">The owner key won't be shown again — write it down if you might manage this tournament from another device.</p>
            <Button onClick={() => navigate(`/tournaments/${reveal.tournamentId}`)}>Continue to tournament</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
