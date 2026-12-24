import { useState } from 'react';
import { Crown, Plus, Trash2, X } from 'lucide-react';
import type { SportEvent } from '@/types/event';
import type { Gender } from '@/types/participant';
import { getEventType } from '@/data/sports';
import * as svc from '@/services/eventService';
import type { Result } from '@/services/eventService';
import { parseLines, parsePairLines } from '@/utils/validators';
import { Badge, Card, Input, Select } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/hooks/useToast';

const GENDER_LABEL: Record<Gender, string> = { male: 'M', female: 'F', unspecified: '—' };

/** Adds players / pairs / teams depending on the event's participant type. */
export function RosterEditor({ event, onChange, forceLocked }: { event: SportEvent; onChange: (e: SportEvent) => void; forceLocked?: boolean }) {
  const { show } = useToast();
  const locked = event.status !== 'setup' || !!forceLocked;
  const run = (r: Result): boolean => {
    if (r.error) { show(r.error, 'error'); return false; }
    if (r.event) onChange(r.event);
    return true;
  };
  const rule = getEventType(event.sportId, event.eventTypeKey).gender;

  return (
    <div className="flex flex-col gap-4">
      {locked && (
        <p className="text-sm bg-warning-dim text-warning rounded-lg px-3 py-2">
          🔒 {forceLocked && event.status === 'setup' ? 'Only the tournament owner can edit participants.' : "The draw is locked, so the roster can't change. Reset the event from its Overview tab to edit participants."}
        </p>
      )}
      {event.participantType === 'individual' && <Individuals event={event} rule={rule} locked={locked} run={run} />}
      {event.participantType === 'pair' && <Pairs event={event} rule={rule} locked={locked} run={run} />}
      {event.participantType === 'team' && <Teams event={event} locked={locked} run={run} />}
    </div>
  );
}

type P = { event: SportEvent; rule: string; locked: boolean; run: (r: Result) => boolean };

function Individuals({ event, rule, locked, run }: P) {
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>('unspecified');
  const [bulk, setBulk] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const add = () => { if (run(svc.addPlayers(event, [name], gender))) setName(''); };
  return (
    <>
      <div className="flex gap-2">
        <Input aria-label="Player name" placeholder="Player name" value={name} disabled={locked} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        {rule === 'open' && (
          <Select aria-label="Gender" className="w-28" value={gender} disabled={locked} onChange={(e) => setGender(e.target.value as Gender)}>
            <option value="unspecified">Any</option><option value="male">Male</option><option value="female">Female</option>
          </Select>
        )}
        <Button variant="secondary" disabled={locked} onClick={add}><Plus size={16} /> Add</Button>
      </div>
      <BulkBox show={showBulk} setShow={setShowBulk} value={bulk} setValue={setBulk} disabled={locked}
        placeholder={'Aarav Shah\nVivaan Patel\nAditya Mehta'} hint="One player per line" onAdd={() => { if (run(svc.addPlayers(event, parseLines(bulk), gender))) { setBulk(''); setShowBulk(false); } }} />
      <List title={`${event.players.length} players`} empty="No players yet. Add at least 2.">
        {event.players.map((p, i) => (
          <Row key={p.id} index={i + 1} label={p.name} badge={rule === 'open' && p.gender !== 'unspecified' ? GENDER_LABEL[p.gender] : undefined} disabled={locked} onRemove={() => run(svc.removePlayer(event, p.id))} />
        ))}
      </List>
    </>
  );
}

function Pairs({ event, rule, locked, run }: P) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [bulk, setBulk] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const { show } = useToast();
  const labels = rule === 'mixed' ? ['Man', 'Woman'] : ['Player 1', 'Player 2'];
  const add = () => { if (run(svc.addPairs(event, [[a, b]]))) { setA(''); setB(''); } };
  const byId = new Map(event.players.map((p) => [p.id, p]));
  return (
    <>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
        <Input aria-label={labels[0]} placeholder={labels[0]} value={a} disabled={locked} onChange={(e) => setA(e.target.value)} />
        <Input aria-label={labels[1]} placeholder={labels[1]} value={b} disabled={locked} onChange={(e) => setB(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <Button variant="secondary" disabled={locked} onClick={add}><Plus size={16} /> Add pair</Button>
      </div>
      <BulkBox show={showBulk} setShow={setShowBulk} value={bulk} setValue={setBulk} disabled={locked}
        placeholder={'Aarav Shah + Dev Patel\nKrish Shah + Rahul Mehta'} hint={rule === 'mixed' ? 'One pair per line: Man + Woman' : 'One pair per line: Name + Name'}
        onAdd={() => { const r = parsePairLines(bulk); if (r.error) return show(r.error, 'error'); if (run(svc.addPairs(event, r.pairs))) { setBulk(''); setShowBulk(false); } }} />
      <List title={`${event.pairs.length} pairs`} empty="No pairs yet. Add at least 2.">
        {event.pairs.map((pr, i) => (
          <Row key={pr.id} index={i + 1} label={`${byId.get(pr.player1Id)?.name} + ${byId.get(pr.player2Id)?.name}`} disabled={locked} onRemove={() => run(svc.removePair(event, pr.id))} />
        ))}
      </List>
    </>
  );
}

function Teams({ event, locked, run }: Omit<P, 'rule'>) {
  const [name, setName] = useState('');
  const [bulk, setBulk] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const size = event.teamSize;
  const add = () => { if (run(svc.addTeams(event, [name]))) setName(''); };
  return (
    <>
      <div className="flex gap-2">
        <Input aria-label="Team name" placeholder="Team name" value={name} disabled={locked} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <Button variant="secondary" disabled={locked} onClick={add}><Plus size={16} /> Add team</Button>
      </div>
      <BulkBox show={showBulk} setShow={setShowBulk} value={bulk} setValue={setBulk} disabled={locked}
        placeholder={'Ahmedabad Warriors\nRajkot Strikers\nGujarat Titans'} hint="One team per line — add players to each team afterwards"
        onAdd={() => { if (run(svc.addTeams(event, parseLines(bulk)))) { setBulk(''); setShowBulk(false); } }} />
      {size && <p className="text-xs text-muted">Team size: minimum {size.min}, maximum {size.max}, recommended {size.recommended}.</p>}
      {event.teams.length === 0 && <p className="text-sm text-muted">No teams yet. Add at least 2.</p>}
      <div className="flex flex-col gap-3">
        {event.teams.map((t) => <TeamCard key={t.id} event={event} teamId={t.id} locked={locked} run={run} />)}
      </div>
    </>
  );
}

function TeamCard({ event, teamId, locked, run }: { event: SportEvent; teamId: string; locked: boolean; run: (r: Result) => boolean }) {
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>('male');
  const team = event.teams.find((t) => t.id === teamId)!;
  const size = event.teamSize;
  const n = team.playerIds.length;
  const ok = !size || (n >= size.min && n <= size.max);
  const add = () => { if (run(svc.addTeamPlayer(event, teamId, name, gender))) setName(''); };
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="font-display font-semibold text-sm text-ink truncate">{team.name}</p>
        <div className="flex items-center gap-2">
          <Badge tone={ok ? 'success' : 'warning'}>{n}{size ? ` / ${size.min}–${size.max}` : ''} players</Badge>
          <button disabled={locked} onClick={() => run(svc.removeTeam(event, teamId))} aria-label={`Remove ${team.name}`} className="p-1.5 rounded-md text-muted hover:text-danger hover:bg-danger-dim disabled:opacity-30"><Trash2 size={14} /></button>
        </div>
      </div>
      <div className="flex gap-2">
        <Input aria-label={`Add player to ${team.name}`} className="h-9" placeholder="Player name" value={name} disabled={locked} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <Select aria-label="Gender" className="w-24 h-9" value={gender} disabled={locked} onChange={(e) => setGender(e.target.value as Gender)}>
          <option value="male">Male</option><option value="female">Female</option><option value="unspecified">Any</option>
        </Select>
        <Button size="sm" variant="secondary" disabled={locked} onClick={add}><Plus size={14} /></Button>
      </div>
      {n > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {team.playerIds.map((pid) => {
            const p = event.players.find((x) => x.id === pid)!;
            const captain = team.captainId === pid;
            return (
              <li key={pid} className="flex items-center gap-1 rounded-full border border-border bg-canvas pl-2 pr-1 py-0.5 text-xs">
                <button disabled={locked} onClick={() => run(svc.setCaptain(event, teamId, pid))} aria-label={captain ? `${p.name} is captain` : `Make ${p.name} captain`} className={captain ? 'text-warning' : 'text-ink/25 hover:text-warning'}><Crown size={12} /></button>
                <span className="text-ink">{p.name}</span>
                <span className="text-muted">{GENDER_LABEL[p.gender]}</span>
                <button disabled={locked} onClick={() => run(svc.removeTeamPlayer(event, teamId, pid))} aria-label={`Remove ${p.name}`} className="p-0.5 text-muted hover:text-danger disabled:opacity-30"><X size={12} /></button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function BulkBox({ show, setShow, value, setValue, placeholder, hint, onAdd, disabled }: {
  show: boolean; setShow: (b: boolean) => void; value: string; setValue: (s: string) => void; placeholder: string; hint: string; onAdd: () => void; disabled: boolean;
}) {
  return (
    <div>
      <button disabled={disabled} onClick={() => setShow(!show)} className="text-xs text-accent font-medium hover:underline disabled:opacity-40">{show ? 'Hide bulk add' : 'Bulk add'}</button>
      {show && (
        <div className="mt-2 flex flex-col gap-2">
          <textarea aria-label="Bulk add" rows={4} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder}
            className="w-full px-3 py-2 rounded-lg border border-border bg-white text-sm outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent resize-none" />
          <div className="flex items-center gap-3"><Button size="sm" variant="secondary" onClick={onAdd}>Add all</Button><span className="text-xs text-muted">{hint}</span></div>
        </div>
      )}
    </div>
  );
}

function List({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted mb-2">{title}</p>
      {children.length === 0 ? <p className="text-sm text-muted">{empty}</p> : <div className="flex flex-col gap-1.5 max-h-96 overflow-y-auto pr-1">{children}</div>}
    </div>
  );
}

function Row({ index, label, badge, disabled, onRemove }: { index: number; label: string; badge?: string; disabled: boolean; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-2 bg-surface border border-border rounded-lg px-3 py-2">
      <span className="text-xs text-muted w-6 tabular">{index}.</span>
      <span className="flex-1 text-sm text-ink truncate">{label}</span>
      {badge && <span className="text-xs text-muted">{badge}</span>}
      <button disabled={disabled} onClick={onRemove} aria-label={`Remove ${label}`} className="p-1 rounded-md text-muted hover:text-danger hover:bg-danger-dim disabled:opacity-30"><X size={15} /></button>
    </div>
  );
}
