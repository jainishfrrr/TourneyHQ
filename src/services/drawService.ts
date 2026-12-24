import type { DrawMethod, SportEvent } from '@/types/event';
import { isBye } from '@/types/participant';
import { nextPowerOfTwo } from '@/utils/byeCalculator';
import { buildBracket } from '@/utils/bracketGenerator';
import { getParticipants, refreshEventStatus, validateEvent } from './eventService';
import type { Result } from './eventService';
import { placeRanks, rankEntries } from './seedingService';
import { validateDraw } from './byeService';

const LOCKED = 'The draw is locked. Reset the event to change it.';

/** Generates a fresh draft draw (and its bracket) using the chosen method. */
export function generateDraw(event: SportEvent, method: DrawMethod): Result {
  if (event.status !== 'setup') return { error: LOCKED };
  const parts = getParticipants(event);
  if (parts.length < 2) return { error: 'Add at least 2 participants before generating a draw.' };
  const ids = parts.map((p) => p.id);
  const size = nextPowerOfTwo(ids.length);
  const slots = placeRanks(rankEntries(ids, event.seeds, method), size);
  return {
    event: {
      ...event,
      draw: { method, size, slots, status: 'draft', generatedAt: new Date().toISOString() },
      matches: buildBracket(event.id, slots),
      ties: {},
    },
  };
}

/** Swaps two draw positions (participants or BYEs). Any manual change turns the draw into a manual draw. */
export function swapSlots(event: SportEvent, i: number, j: number): Result {
  if (!event.draw || event.draw.status === 'locked' || event.status !== 'setup') return { error: LOCKED };
  if (i === j) return { event };
  const slots = [...event.draw.slots];
  if (i < 0 || j < 0 || i >= slots.length || j >= slots.length) return { error: 'Invalid draw position.' };
  [slots[i], slots[j]] = [slots[j], slots[i]];
  for (let p = 0; p < slots.length; p += 2) {
    if (isBye(slots[p]) && isBye(slots[p + 1])) return { error: 'A match cannot have two BYEs.' };
  }
  return {
    event: {
      ...event,
      draw: { ...event.draw, slots, method: 'manual' },
      matches: buildBracket(event.id, slots),
      ties: {},
    },
  };
}

/** Locks the draw and starts the event — only if roster and draw are valid. */
export function startEvent(event: SportEvent): { event?: SportEvent; errors?: string[] } {
  if (event.status !== 'setup') return { errors: ['This event has already started.'] };
  const errors = [...validateEvent(event), ...validateDraw(event).errors];
  if (errors.length) return { errors };
  const started: SportEvent = { ...event, draw: { ...event.draw!, status: 'locked' } };
  return { event: refreshEventStatus(started) };
}

/** Wipes all results and unlocks the draw (arrangement is kept as a draft). */
export function resetEvent(event: SportEvent): SportEvent {
  if (!event.draw) return { ...event, status: 'setup', matches: [], ties: {} };
  return {
    ...event,
    status: 'setup',
    draw: { ...event.draw, status: 'draft' },
    matches: buildBracket(event.id, event.draw.slots),
    ties: {},
  };
}
