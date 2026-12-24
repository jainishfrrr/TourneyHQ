import type { Match } from '@/types/match';
import type { MatchScore, ResultType } from '@/types/score';
import { BYE_ID, isBye } from '@/types/participant';
import { roundName } from './byeCalculator';
import { uid } from './id';

/**
 * Builds the node structure of a single-elimination bracket from an ordered
 * list of draw slots (participant ids or BYE_ID). Round 0 pairs are
 * (slots[0],slots[1]), (slots[2],slots[3]) …
 *
 * A pair containing a BYE is NOT a played match: the node gets status 'bye',
 * resultType 'bye', no score and no winner — the real participant simply
 * advances (advancerId) into the next round.
 */
export function buildBracket(eventId: string, slots: string[]): Match[] {
  const size = slots.length;
  const roundCount = Math.log2(size);
  const rounds: Match[][] = [];

  for (let r = 0; r < roundCount; r++) {
    const count = size / Math.pow(2, r + 1);
    const round: Match[] = [];
    for (let i = 0; i < count; i++) {
      round.push({
        id: uid('m'),
        eventId,
        round: r,
        roundName: roundName(r, roundCount),
        matchNumber: 0,
        slotInRound: i,
        entry1Id: r === 0 ? slots[i * 2] : null,
        entry2Id: r === 0 ? slots[i * 2 + 1] : null,
        status: 'upcoming',
        resultType: null,
        score: null,
        winnerId: null,
        advancerId: null,
        nextMatchId: null,
        nextSlot: null,
      });
    }
    rounds.push(round);
  }

  for (let r = 0; r < roundCount - 1; r++) {
    rounds[r].forEach((m, i) => {
      m.nextMatchId = rounds[r + 1][Math.floor(i / 2)].id;
      m.nextSlot = i % 2 === 0 ? 'a' : 'b';
    });
  }

  const all = rounds.flat();
  const byId = new Map(all.map((m) => [m.id, m]));
  rounds[0].forEach((m) => autoResolve(m, byId));

  let n = 1;
  for (const m of all) m.matchNumber = m.status === 'bye' ? 0 : n++;
  return all;
}

function autoResolve(m: Match, byId: Map<string, Match>) {
  const a = m.entry1Id;
  const b = m.entry2Id;
  if (!a || !b) return;
  if (isBye(a) || isBye(b)) {
    m.status = 'bye';
    m.resultType = 'bye';
    m.winnerId = null;
    m.score = null;
    m.advancerId = isBye(a) ? b : a; // BYE vs BYE propagates BYE (flagged by validation)
    place(m, m.advancerId, byId);
  }
}

function place(m: Match, id: string, byId: Map<string, Match>) {
  if (!m.nextMatchId) return;
  const next = byId.get(m.nextMatchId);
  if (!next) return;
  if (m.nextSlot === 'a') next.entry1Id = id;
  else next.entry2Id = id;
  autoResolve(next, byId);
}

export const isReady = (m: Match): boolean =>
  !!m.entry1Id && !!m.entry2Id && !isBye(m.entry1Id) && !isBye(m.entry2Id) && m.status !== 'bye';

export const isPlayable = (m: Match): boolean => m.status !== 'bye';

export interface ResultInput {
  winnerId: string;
  resultType: Exclude<ResultType, 'bye'>;
  score: MatchScore | null;
}

export interface BracketOp {
  matches: Match[];
  error?: string;
}

/** Records a played result (normal / walkover / retirement / disqualification) and advances the winner. */
export function recordResult(matches: Match[], matchId: string, input: ResultInput): BracketOp {
  const clone = matches.map((m) => ({ ...m }));
  const target = clone.find((m) => m.id === matchId);
  if (!target) return { matches, error: 'Match not found.' };
  if (target.status === 'bye') return { matches, error: 'A BYE is not a match — nothing to score.' };
  if (target.status === 'completed') return { matches, error: 'This match already has a result. Clear it first.' };
  if (target.status === 'cancelled') return { matches, error: 'This match is cancelled.' };
  if (!isReady(target)) return { matches, error: 'Both participants must be decided first.' };
  if (input.winnerId !== target.entry1Id && input.winnerId !== target.entry2Id) {
    return { matches, error: 'Winner must be one of the two participants.' };
  }

  target.status = 'completed';
  target.resultType = input.resultType;
  target.winnerId = input.winnerId;
  target.advancerId = input.winnerId;
  target.score = input.score;

  const next = target.nextMatchId ? clone.find((m) => m.id === target.nextMatchId) : undefined;
  if (next) {
    if (target.nextSlot === 'a') next.entry1Id = input.winnerId;
    else next.entry2Id = input.winnerId;
  }
  return { matches: clone };
}

/** Clears a played result. Blocked when the winner has already played in the next round. */
export function clearResult(matches: Match[], matchId: string): BracketOp {
  const clone = matches.map((m) => ({ ...m }));
  const target = clone.find((m) => m.id === matchId);
  if (!target) return { matches, error: 'Match not found.' };
  if (target.status !== 'completed') return { matches, error: 'This match has no result to clear.' };

  const next = target.nextMatchId ? clone.find((m) => m.id === target.nextMatchId) : undefined;
  if (next) {
    if (next.status === 'completed') {
      return { matches, error: 'The winner has already played the next round. Clear that result first.' };
    }
    if (target.nextSlot === 'a') next.entry1Id = null;
    else next.entry2Id = null;
    if (next.status === 'live') next.status = 'upcoming';
  }
  target.status = 'upcoming';
  target.resultType = null;
  target.winnerId = null;
  target.advancerId = null;
  target.score = null;
  return { matches: clone };
}

export function finalMatch(matches: Match[]): Match | undefined {
  if (matches.length === 0) return undefined;
  const last = Math.max(...matches.map((m) => m.round));
  return matches.find((m) => m.round === last);
}

export { BYE_ID };
