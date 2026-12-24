import type { SportEvent } from '@/types/event';
import type { Match } from '@/types/match';
import type { GameScore, ResultType } from '@/types/score';
import { clearResult, isReady, recordResult } from '@/utils/bracketGenerator';
import { evaluateMatch } from './scoringService';
import { refreshEventStatus } from './eventService';
import type { Result } from './eventService';

const started = (e: SportEvent): string | null =>
  e.status === 'setup' ? 'Start the event (lock the draw) before recording results.' : null;

function find(e: SportEvent, matchId: string): Match | undefined {
  return e.matches.find((m) => m.id === matchId);
}

/** Enter a score for a non-tie match: score → winner → advancement. */
export function submitResult(
  event: SportEvent,
  matchId: string,
  input: { games?: GameScore[]; winnerSide?: 'a' | 'b'; summary?: string }
): Result {
  const problem = started(event);
  if (problem) return { error: problem };
  const match = find(event, matchId);
  if (!match) return { error: 'Match not found.' };
  if (event.tieFormat) return { error: 'Team events are decided through the team tie. Use the tie editor.' };
  if (!isReady(match)) return { error: 'Both participants must be decided first.' };

  let side: 'a' | 'b' | null;
  if (event.scoring.type === 'freeform') {
    side = input.winnerSide ?? null;
    if (!side) return { error: 'Select the winner.' };
  } else {
    const ev = evaluateMatch(event.scoring, input.games ?? []);
    if (!ev.winner) return { error: ev.errors[0] ?? 'Invalid score.' };
    side = ev.winner;
  }
  const r = recordResult(event.matches, matchId, {
    winnerId: side === 'a' ? match.entry1Id! : match.entry2Id!,
    resultType: 'normal',
    score: { games: input.games ?? [], winner: side, summary: input.summary },
  });
  return r.error ? { error: r.error } : { event: refreshEventStatus({ ...event, matches: r.matches }) };
}

/** Walkover / retirement / disqualification: a scheduled match where one side does not play on. Not a BYE. */
export function submitWalkover(
  event: SportEvent,
  matchId: string,
  winnerSide: 'a' | 'b',
  resultType: Exclude<ResultType, 'bye' | 'normal'> = 'walkover',
  note?: string
): Result {
  const problem = started(event);
  if (problem) return { error: problem };
  const match = find(event, matchId);
  if (!match) return { error: 'Match not found.' };
  const label = resultType === 'walkover' ? 'Walkover' : resultType === 'retirement' ? 'Retirement' : 'Disqualification';
  const r = recordResult(event.matches, matchId, {
    winnerId: winnerSide === 'a' ? match.entry1Id ?? '' : match.entry2Id ?? '',
    resultType,
    score: { games: [], winner: winnerSide, summary: note ? `${label} — ${note}` : label },
  });
  return r.error ? { error: r.error } : { event: refreshEventStatus({ ...event, matches: r.matches }) };
}

export function clearMatch(event: SportEvent, matchId: string): Result {
  const match = find(event, matchId);
  if (!match) return { error: 'Match not found.' };
  const tie = event.ties[matchId];
  if (tie && match.resultType === 'normal') {
    return { error: 'Change the individual matches inside the tie to change this result.' };
  }
  const r = clearResult(event.matches, matchId);
  return r.error ? { error: r.error } : { event: refreshEventStatus({ ...event, matches: r.matches }) };
}

export type MatchMeta = Partial<
  Pick<Match, 'scheduledAt' | 'scheduledTime' | 'estimatedDurationMinutes' | 'venue' | 'court' | 'note' | 'status'>
>;

export function updateMatchMeta(event: SportEvent, matchId: string, patch: MatchMeta): Result {
  const match = find(event, matchId);
  if (!match) return { error: 'Match not found.' };
  if (patch.status && patch.status !== match.status) {
    if (match.status === 'completed' || match.status === 'bye') return { error: 'A finished match cannot change status.' };
    if (!['upcoming', 'live', 'cancelled'].includes(patch.status)) return { error: 'Invalid status.' };
    if (patch.status === 'live' && !isReady(match)) return { error: 'A match can only go live once both participants are known.' };
  }
  return { event: { ...event, matches: event.matches.map((m) => (m.id === matchId ? { ...m, ...patch } : m)) } };
}
