import { useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { useRole } from '@/hooks/useRole';
import { Plus } from 'lucide-react';
import type { TournamentContext } from './TournamentLayout';
import type { SportId } from '@/types/sport';
import { getSport, SPORT_LIST, SPORTS } from '@/data/sports';
import { createEvent } from '@/services/eventService';
import { EventCard } from '@/components/event/EventCard';
import { EventFilters, matchesFilter } from '@/components/tournament/EventFilters';
import type { EventFilterState } from '@/components/tournament/EventFilters';
import { Field, Select, EmptyState, Card, SectionHeader } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';

export function EventsPage() {
  const { tournament, update } = useOutletContext<TournamentContext>();
  const role = useRole(tournament.id);
  const [params] = useSearchParams();
  const { show } = useToast();
  const initial = params.get('sport');
  const [filter, setFilter] = useState<EventFilterState>({ sport: initial && initial in SPORTS ? (initial as SportId) : 'all', eventKey: 'all' });
  const [adding, setAdding] = useState(false);
  const [sportId, setSportId] = useState<SportId>('badminton');
  const [typeKey, setTypeKey] = useState('mens_singles');

  const events = tournament.events.filter((e) => matchesFilter(e, filter));
  const sports = [...new Set(events.map((e) => e.sportId))];
  const sport = getSport(sportId);
  const available = sport.eventTypes.filter((t) => !tournament.events.some((e) => e.sportId === sportId && e.eventTypeKey === t.key));

  const add = () => {
    if (!available.some((t) => t.key === typeKey)) return show('That event already exists in this tournament.', 'error');
    update({ ...tournament, events: [...tournament.events, createEvent(tournament.id, sportId, typeKey)] });
    setAdding(false);
    show(`${sport.name} · ${sport.eventTypes.find((t) => t.key === typeKey)?.label} added`, 'success');
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3 -mb-3">
        <EventFilters events={tournament.events} value={filter} onChange={setFilter} />
        {role.isOwner && <Button onClick={() => { const first = SPORT_LIST[0]; setSportId(first.id); setTypeKey(first.eventTypes[0].key); setAdding(true); }}><Plus size={16} /> Add event</Button>}
      </div>

      {events.length === 0 ? <Card><EmptyState title="No events here" description="Add an event to a sport to start building its draw." /></Card> :
        sports.map((sid) => (
          <section key={sid}>
            <SectionHeader title={getSport(sid).name} count={events.filter((e) => e.sportId === sid).length} />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {events.filter((e) => e.sportId === sid).map((e) => <EventCard key={e.id} event={e} tournamentId={tournament.id} />)}
            </div>
          </section>
        ))}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add event">
        <div className="flex flex-col gap-4">
          <Field label="Sport">
            <Select value={sportId} onChange={(e) => { const id = e.target.value as SportId; setSportId(id); const t = getSport(id).eventTypes.find((x) => !tournament.events.some((ev) => ev.sportId === id && ev.eventTypeKey === x.key)); setTypeKey(t?.key ?? ''); }}>
              {SPORT_LIST.map((s) => <option key={s.id} value={s.id}>{s.icon} {s.name}</option>)}
            </Select>
          </Field>
          <Field label="Event">
            {available.length ? <Select value={typeKey} onChange={(e) => setTypeKey(e.target.value)}>{available.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</Select>
              : <p className="text-sm text-muted">Every {sport.name} event already exists in this tournament.</p>}
          </Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button disabled={!available.length} onClick={add}>Add event</Button></div>
        </div>
      </Modal>
    </div>
  );
}
