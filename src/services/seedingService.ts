import { seedOrder } from '@/utils/byeCalculator';
import { BYE_ID } from '@/types/participant';
import type { DrawMethod } from '@/types/event';

/* Seeding algorithm — deliberately separate from the bracket generator so
   other draw methods (e.g. group-based, ranking-based) can plug in later. */

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Orders participants by rank (index 0 = rank 1).
 * seeded/manual: seed N sits at rank N exactly, unseeded participants fill the
 * remaining ranks randomly. random: everyone is shuffled.
 */
export function rankEntries(ids: string[], seeds: Record<string, number>, method: DrawMethod): string[] {
  if (method === 'random') return shuffle(ids);
  const ranked: (string | null)[] = new Array(ids.length).fill(null);
  const unseeded: string[] = [];
  for (const id of ids) {
    const s = seeds[id];
    if (s && s >= 1 && s <= ids.length && ranked[s - 1] === null) ranked[s - 1] = id;
    else unseeded.push(id);
  }
  const rest = shuffle(unseeded);
  return ranked.map((r) => r ?? (rest.shift() as string));
}

/** Standard bracket placement: rank 1 and 2 land in opposite halves, byes go to the top ranks' opponents. */
export function placeRanks(ranked: string[], size: number): string[] {
  return seedOrder(size).map((rank) => (rank <= ranked.length ? ranked[rank - 1] : BYE_ID));
}

export function validateSeeds(ids: string[], seeds: Record<string, number>): string[] {
  const errors: string[] = [];
  const used = new Map<number, number>();
  for (const id of ids) {
    const s = seeds[id];
    if (s === undefined) continue;
    if (!Number.isInteger(s) || s < 1 || s > ids.length) errors.push(`Seed ${s} is outside 1–${ids.length}.`);
    used.set(s, (used.get(s) ?? 0) + 1);
  }
  for (const [s, count] of used) if (count > 1) errors.push(`Seed ${s} is assigned more than once.`);
  return errors;
}
