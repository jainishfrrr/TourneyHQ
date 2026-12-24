import { useMemo } from 'react';
import type { SportEvent } from '@/types/event';
import type { SportId } from '@/types/sport';
import { getSport } from '@/data/sports';
import { Select } from '@/components/ui/primitives';

export interface EventFilterState { sport: SportId | 'all'; eventKey: string }

/** Sport filter + (within a sport) event filter. */
export function EventFilters({ events, value, onChange }: { events: SportEvent[]; value: EventFilterState; onChange: (v: EventFilterState) => void }) {
  const sports = useMemo(() => [...new Set(events.map((e) => e.sportId))], [events]);
  const types = useMemo(() => {
    const seen = new Map<string, string>();
    events.filter((e) => value.sport === 'all' || e.sportId === value.sport).forEach((e) => seen.set(e.eventTypeKey, e.name));
    return [...seen.entries()];
  }, [events, value.sport]);
  return (
    <div className="flex flex-wrap gap-2">
      <Select aria-label="Filter by sport" className="w-auto min-w-[10rem]" value={value.sport} onChange={(e) => onChange({ sport: e.target.value as SportId | 'all', eventKey: 'all' })}>
        <option value="all">All sports</option>{sports.map((s) => <option key={s} value={s}>{getSport(s).icon} {getSport(s).name}</option>)}
      </Select>
      <Select aria-label="Filter by event" className="w-auto min-w-[10.5rem]" value={value.eventKey} onChange={(e) => onChange({ ...value, eventKey: e.target.value })}>
        <option value="all">All events</option>{types.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
      </Select>
    </div>
  );
}

export const matchesFilter = (e: SportEvent, f: EventFilterState): boolean =>
  (f.sport === 'all' || e.sportId === f.sport) && (f.eventKey === 'all' || e.eventTypeKey === f.eventKey);
