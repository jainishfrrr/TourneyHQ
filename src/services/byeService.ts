import type { SportEvent } from '@/types/event';
import { isBye } from '@/types/participant';
import { isPowerOfTwo, nextPowerOfTwo } from '@/utils/byeCalculator';
import { getParticipants } from './eventService';

export interface DrawCheck {
  label: string;
  ok: boolean;
  detail?: string;
}

export interface DrawValidation {
  valid: boolean;
  errors: string[];
  checks: DrawCheck[];
}

/**
 * Validates a draw + its bracket structure. Mirrors the checklist required
 * before an event may start (every participant once, correct number of byes,
 * no double-bye matches, byes are not results, correct advancement, …).
 */
export function validateDraw(e: SportEvent): DrawValidation {
  const draw = e.draw;
  if (!draw) return { valid: false, errors: ['Draw has not been generated yet.'], checks: [] };

  const parts = getParticipants(e);
  const ids = new Set(parts.map((p) => p.id));
  const n = parts.length;
  const { slots, size } = draw;
  const checks: DrawCheck[] = [];
  const add = (label: string, ok: boolean, detail?: string) => checks.push({ label, ok, detail });

  add(
    'Bracket size is the smallest power of 2 that fits',
    isPowerOfTwo(size) && size === nextPowerOfTwo(Math.max(n, 2)) && slots.length === size,
    `${n} participants → ${size}-slot draw`
  );

  const counts = new Map<string, number>();
  for (const s of slots) if (!isBye(s)) counts.set(s, (counts.get(s) ?? 0) + 1);
  const missing = parts.filter((p) => !counts.has(p.id)).map((p) => p.name);
  const unknown = [...counts.keys()].filter((id) => !ids.has(id));
  add('Every participant appears exactly once', missing.length === 0 && unknown.length === 0, missing.length ? `Missing: ${missing.join(', ')}` : undefined);
  const dupes = [...counts.entries()].filter(([, c]) => c > 1).map(([id]) => parts.find((p) => p.id === id)?.name ?? id);
  add('No participant is placed twice', dupes.length === 0, dupes.length ? `Duplicated: ${dupes.join(', ')}` : undefined);

  const byeSlots = slots.filter(isBye).length;
  add('Number of BYEs is correct', byeSlots === size - n, `${byeSlots} BYEs (expected ${size - n})`);

  let doubleBye = false;
  for (let i = 0; i < slots.length; i += 2) if (isBye(slots[i]) && isBye(slots[i + 1])) doubleBye = true;
  add('No match has two BYEs', !doubleBye);

  add('Bracket structure is complete', e.matches.length === size - 1, `${e.matches.length} nodes (expected ${size - 1})`);

  const byeMatches = e.matches.filter((m) => m.status === 'bye');
  add(
    'BYEs carry no score, winner or played match',
    byeMatches.every((m) => m.score === null && m.winnerId === null && m.resultType === 'bye' && m.matchNumber === 0)
  );

  const byId = new Map(e.matches.map((m) => [m.id, m]));
  add(
    'Every BYE advances its participant automatically',
    byeMatches.every((m) => {
      if (!m.advancerId || !m.nextMatchId) return false;
      const next = byId.get(m.nextMatchId);
      return !!next && (m.nextSlot === 'a' ? next.entry1Id : next.entry2Id) === m.advancerId;
    })
  );

  const round0 = e.matches.filter((m) => m.round === 0);
  const inRound0 = new Set(round0.flatMap((m) => [m.entry1Id, m.entry2Id]).filter((x): x is string => !!x && !isBye(x)));
  add('Every participant enters the bracket in the right round', parts.every((p) => inRound0.has(p.id)));

  const targets = e.matches.filter((m) => m.nextMatchId).map((m) => `${m.nextMatchId}:${m.nextSlot}`);
  add('No duplicate next-round placement', new Set(targets).size === targets.length);

  const errors = checks.filter((c) => !c.ok).map((c) => (c.detail ? `${c.label} (${c.detail})` : c.label));
  return { valid: errors.length === 0, errors, checks };
}
