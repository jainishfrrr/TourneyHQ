import type { SportEvent } from '@/types/event';
import type { Player } from '@/types/participant';
import type { GameScore } from '@/types/score';
import type { TeamTie, TieFixture } from '@/types/team';
import { MATCH_CATEGORIES } from '@/data/sports';
import { clearResult, isReady, recordResult } from '@/utils/bracketGenerator';
import { uid } from '@/utils/id';
import { evaluateMatch } from './scoringService';
import { refreshEventStatus } from './eventService';
import type { Result } from './eventService';

/* Team tie = a set of individual matches between two teams. The bracket
   only ever sees the tie's winner; rally scores never decide the tie. */

export function buildTie(event: SportEvent, matchId: string, team1Id: string, team2Id: string): TeamTie {
  const fmt = event.tieFormat!;
  const fixtures: TieFixture[] = fmt.fixtures.map((f, i) => {
    const cat = MATCH_CATEGORIES[f.category] ?? MATCH_CATEGORIES.open_singles;
    return {
      id: f.id,
      order: i + 1,
      category: f.category,
      label: f.label || cat.label,
      playersPerSide: cat.playersPerSide,
      team1PlayerIds: new Array(cat.playersPerSide).fill(''),
      team2PlayerIds: new Array(cat.playersPerSide).fill(''),
      games: [],
      winnerSide: null,
      status: 'pending',
    };
  });
  return recomputeTie({
    id: `tie_${matchId}`,
    matchId,
    team1Id,
    team2Id,
    fixtures,
    team1Wins: 0,
    team2Wins: 0,
    requiredWins: fmt.requiredWins,
    endEarly: fmt.endEarly,
    playAllMatches: fmt.playAllMatches,
    winnerId: null,
    status: 'pending',
  });
}

/** Match wins → tie winner. Never looks at points. */
export function recomputeTie(input: TeamTie): TeamTie {
  const fixtures = input.fixtures.map((f) => ({ ...f }));
  const wins1 = fixtures.filter((f) => f.status === 'completed' && f.winnerSide === 'a').length;
  const wins2 = fixtures.filter((f) => f.status === 'completed' && f.winnerSide === 'b').length;
  const req = input.requiredWins;
  const reached: 'a' | 'b' | null = wins1 >= req && wins1 > wins2 ? 'a' : wins2 >= req && wins2 > wins1 ? 'b' : null;

  let winner: 'a' | 'b' | null = null;
  if (input.endEarly && reached) {
    winner = reached;
    if (!input.playAllMatches) {
      for (const f of fixtures) if (f.status === 'pending') f.status = 'cancelled';
    }
  } else {
    // nobody has clinched (or the tie must be played out): reopen anything an earlier state cancelled
    for (const f of fixtures) if (f.status === 'cancelled' && !(input.endEarly && reached)) f.status = 'pending';
    if (fixtures.every((f) => f.status !== 'pending')) winner = reached;
  }

  const allDone = fixtures.every((f) => f.status !== 'pending');
  let status: TeamTie['status'] = 'pending';
  if (winner) status = 'completed';
  else if (allDone && fixtures.length > 0) status = 'needs_decider';
  else if (wins1 + wins2 > 0) status = 'in_progress';

  return {
    ...input,
    fixtures,
    team1Wins: wins1,
    team2Wins: wins2,
    winnerId: winner === 'a' ? input.team1Id : winner === 'b' ? input.team2Id : null,
    status,
  };
}

/* ---------------------------- eligibility ----------------------------- */

export function playerEligible(player: Player, category: string): boolean {
  if (player.suspended) return false;
  const rule = (MATCH_CATEGORIES[category] ?? MATCH_CATEGORIES.open_singles).gender;
  if (rule === 'male') return player.gender === 'male';
  if (rule === 'female') return player.gender === 'female';
  if (rule === 'mixed') return player.gender === 'male' || player.gender === 'female';
  return true;
}

/** Only registered, non-suspended players of that team who fit the match category. */
export function eligiblePlayers(event: SportEvent, teamId: string, category: string): Player[] {
  const team = event.teams.find((t) => t.id === teamId);
  if (!team) return [];
  return event.players.filter((p) => team.playerIds.includes(p.id) && playerEligible(p, category));
}

export function validateLineup(event: SportEvent, teamId: string, fixture: TieFixture, ids: string[]): string | null {
  const chosen = ids.filter(Boolean);
  if (new Set(chosen).size !== chosen.length) return 'The same player cannot fill two positions in one match.';
  const allowed = new Map(eligiblePlayers(event, teamId, fixture.category).map((p) => [p.id, p]));
  for (const id of chosen) {
    if (!allowed.has(id)) return 'That player is not registered for this team or not eligible for this match.';
  }
  const cat = MATCH_CATEGORIES[fixture.category];
  if (cat?.gender === 'mixed' && chosen.length === 2) {
    if (new Set(chosen.map((id) => allowed.get(id)!.gender)).size !== 2) return 'Mixed doubles needs one man and one woman.';
  }
  return null;
}

export const isLineupComplete = (f: TieFixture): boolean =>
  f.team1PlayerIds.length === f.playersPerSide && f.team2PlayerIds.length === f.playersPerSide &&
  [...f.team1PlayerIds, ...f.team2PlayerIds].every(Boolean);

/* ------------------------------- actions ------------------------------ */

/** Runs a mutation on a tie, recomputes it from match wins and keeps the bracket in sync. */
function applyTie(event: SportEvent, matchId: string, mutate: (tie: TeamTie) => TeamTie | string): Result {
  if (event.status === 'setup') return { error: 'Start the event before recording results.' };
  const match = event.matches.find((m) => m.id === matchId);
  if (!match || !isReady(match) || !event.tieFormat) return { error: 'This tie is not ready yet.' };
  if (match.status === 'cancelled') return { error: 'This match is cancelled.' };
  if (match.status === 'completed' && match.resultType !== 'normal') {
    return { error: 'This tie ended by walkover. Clear the walkover first.' };
  }

  const old = event.ties[matchId] ?? buildTie(event, matchId, match.entry1Id!, match.entry2Id!);
  const mutated = mutate(structuredClone(old));
  if (typeof mutated === 'string') return { error: mutated };
  const tie = recomputeTie(mutated);

  let matches = event.matches;
  const summary = `${tie.team1Wins}–${tie.team2Wins}`;
  if (tie.winnerId !== old.winnerId) {
    if (old.winnerId) {
      const r = clearResult(matches, matchId);
      if (r.error) return { error: 'The winner already played the next round. Clear that result before changing this tie.' };
      matches = r.matches;
    }
    if (tie.winnerId) {
      const r = recordResult(matches, matchId, {
        winnerId: tie.winnerId,
        resultType: 'normal',
        score: { games: [], summary, winner: tie.winnerId === tie.team1Id ? 'a' : 'b' },
      });
      if (r.error) return { error: r.error };
      matches = r.matches;
    }
  } else if (tie.winnerId) {
    matches = matches.map((m) => (m.id === matchId && m.score ? { ...m, score: { ...m.score, summary } } : m));
  }
  return { event: refreshEventStatus({ ...event, matches, ties: { ...event.ties, [matchId]: tie } }) };
}

export function setLineup(event: SportEvent, matchId: string, fixtureId: string, side: 'a' | 'b', ids: string[]): Result {
  return applyTie(event, matchId, (tie) => {
    const f = tie.fixtures.find((x) => x.id === fixtureId);
    if (!f) return 'Match not found in this tie.';
    if (f.status !== 'pending') return 'Clear the result before changing the line-up.';
    const teamId = side === 'a' ? tie.team1Id : tie.team2Id;
    const problem = validateLineup(event, teamId, f, ids);
    if (problem) return problem;
    if (side === 'a') f.team1PlayerIds = ids;
    else f.team2PlayerIds = ids;
    return tie;
  });
}

export function recordFixture(event: SportEvent, matchId: string, fixtureId: string, games: GameScore[]): Result {
  return applyTie(event, matchId, (tie) => {
    const f = tie.fixtures.find((x) => x.id === fixtureId);
    if (!f) return 'Match not found in this tie.';
    if (f.status === 'cancelled') return 'This match was cancelled because the tie is already decided.';
    if (!isLineupComplete(f)) return 'Assign all players for both sides first.';
    for (const [side, teamId] of [['a', tie.team1Id], ['b', tie.team2Id]] as const) {
      const problem = validateLineup(event, teamId, f, side === 'a' ? f.team1PlayerIds : f.team2PlayerIds);
      if (problem) return problem;
    }
    const ev = evaluateMatch(event.scoring, games);
    if (!ev.winner) return ev.errors[0] ?? 'Invalid score.';
    f.games = games;
    f.winnerSide = ev.winner;
    f.status = 'completed';
    return tie;
  });
}

export function clearFixture(event: SportEvent, matchId: string, fixtureId: string): Result {
  return applyTie(event, matchId, (tie) => {
    const f = tie.fixtures.find((x) => x.id === fixtureId);
    if (!f) return 'Match not found in this tie.';
    f.games = [];
    f.winnerSide = null;
    f.status = 'pending';
    return tie;
  });
}

/** When every match is played and nobody reached the required wins, append a deciding match. */
export function addDecider(event: SportEvent, matchId: string): Result {
  return applyTie(event, matchId, (tie) => {
    if (tie.status !== 'needs_decider') return 'A deciding match is only needed when the tie is level.';
    const last = tie.fixtures[tie.fixtures.length - 1];
    const cat = MATCH_CATEGORIES[last.category] ?? MATCH_CATEGORIES.open_singles;
    tie.fixtures.push({
      ...last,
      id: uid('fx'),
      order: tie.fixtures.length + 1,
      label: `Decider · ${cat.label}`,
      team1PlayerIds: new Array(cat.playersPerSide).fill(''),
      team2PlayerIds: new Array(cat.playersPerSide).fill(''),
      games: [],
      winnerSide: null,
      status: 'pending',
    });
    tie.requiredWins = Math.max(tie.requiredWins, Math.floor(tie.fixtures.length / 2) + 1);
    return tie;
  });
}
