/* Engine verification: run with `npx tsx scripts/verify.ts` */
import * as events from '../src/services/eventService';
import { generateDraw, startEvent, swapSlots, resetEvent } from '../src/services/drawService';
import { validateDraw } from '../src/services/byeService';
import { submitResult, submitWalkover, clearMatch } from '../src/services/matchService';
import { addDecider, recordFixture, setLineup, eligiblePlayers } from '../src/services/teamEventService';
import { evaluateMatch } from '../src/services/scoringService';
import { getSport } from '../src/data/sports';
import { buildDemoTournament, fakeGames, playRound, playTie } from '../src/data/demoData';
import { migrateV1Tournament } from '../src/services/migrationService';
import { tournamentStats } from '../src/services/tournamentService';
import { getChampion, eventStats } from '../src/services/eventService';
import type { SportEvent } from '../src/types/event';

let pass = 0, failed = 0;
const ok = (cond: boolean, label: string, extra = '') => {
  if (cond) { pass++; console.log('  ✓', label); } else { failed++; console.log('  ✗ FAIL:', label, extra); }
};
const must = (r: { event?: SportEvent; error?: string }): SportEvent => { if (!r.event) throw new Error(r.error); return r.event; };
const start = (e: SportEvent) => { const r = startEvent(e); if (!r.event) throw new Error((r.errors ?? []).join('; ')); return r.event; };
const names = (n: number, p = 'P') => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);

function singles(n: number, type = 'mens_singles', sport: any = 'badminton') {
  let e = events.createEvent('t1', sport, type);
  e = must(events.addPlayers(e, names(n)));
  return e;
}

console.log('\nTest 1 — 8-player badminton singles, full run to champion');
{
  let e = must(generateDraw(singles(8), 'seeded'));
  ok(e.draw!.size === 8 && e.matches.length === 7, 'bracket = 8 slots, 7 matches');
  ok(validateDraw(e).valid, 'draw validates');
  e = start(e);
  ok(e.draw!.status === 'locked' && e.status === 'active', 'draw locked + event active');
  e = playRound(e, 0);
  ok(e.matches.filter((m) => m.round === 1).every((m) => m.entry1Id && m.entry2Id), 'quarter winners appear in semis');
  e = playRound(e, 1);
  ok(e.matches.filter((m) => m.round === 2).every((m) => m.entry1Id && m.entry2Id), 'semi winners appear in final');
  e = playRound(e, 2);
  ok(e.status === 'completed' && !!getChampion(e), 'champion declared', String(getChampion(e)?.name));
  ok(eventStats(e).completed === 7 && eventStats(e).progress === 100, '7/7 matches, 100%');
}

console.log('\nTest 2 — independent draws per event');
{
  const a = must(generateDraw(singles(8, 'mens_singles'), 'random'));
  const b = must(generateDraw(singles(8, 'womens_singles'), 'random'));
  ok(a.id !== b.id && a.matches[0].id !== b.matches[0].id && a.matches.every((m) => m.eventId === a.id), 'events have separate ids/matches');
}

console.log('\nTest 3 — one tournament, multiple sports (demo)');
const demo = buildDemoTournament();
{
  const sports = new Set(demo.events.map((e) => e.sportId));
  ok(sports.size === 3 && demo.sportIds.length === 3, 'demo has 3 sports in ONE tournament', [...sports].join());
  const s = tournamentStats(demo);
  ok(s.events === 5 && s.teams === 4 && s.matches > 0 && s.completedEvents === 1, 'stats derived from data', JSON.stringify(s));
}

console.log('\nTest 4 — doubles: pairs are single bracket entries');
{
  let e = events.createEvent('t1', 'badminton', 'mens_doubles');
  e = must(events.addPairs(e, Array.from({ length: 8 }, (_, i) => [`A${i}`, `B${i}`] as [string, string])));
  ok(e.players.length === 16 && e.pairs.length === 8, '16 players stored, 8 pairs');
  e = must(generateDraw(e, 'random'));
  const parts = events.getParticipants(e);
  ok(parts.length === 8 && parts.every((p) => p.playerIds.length === 2), 'each entry has 2 players');
  ok(e.matches.filter((m) => m.round === 0).length === 4 && validateDraw(e).valid, '4 first-round matches, valid');
  ok(events.addPairs(e, [['A0', 'Zed']]).error?.includes('Duplicate') === true, 'duplicate player rejected');
  ok(!!events.addPairs(events.createEvent('t', 'badminton', 'mens_doubles'), [['Same', 'same']]).error, 'player cannot partner themselves');
  const mixed = events.createEvent('t1', 'badminton', 'mixed_doubles');
  const mm = must(events.addPairs(mixed, [['Man', 'Woman']]));
  ok(mm.players[0].gender === 'male' && mm.players[1].gender === 'female', 'mixed pair = man + woman');
}

console.log('\nTest 5 — badminton team event, 5-match tie, 3 wins required');
{
  let e = events.createEvent('t1', 'badminton', 'team_event');
  e = must(events.addTeams(e, ['T1', 'T2', 'T3', 'T4']));
  const size = e.teamSize!;
  ok(size.min === 5 && size.max === 10, 'team size configurable (defaults 5–10)');
  e.teams.forEach((t, ti) => { for (let k = 0; k < 6; k++) e = must(events.addTeamPlayer(e, e.teams[ti].id, `t${ti}p${k}`, k < 3 ? 'male' : 'female')); });
  ok(events.addTeamPlayer(e, e.teams[0].id, 'x', 'male').event !== undefined, 'can add up to max');
  e = must(generateDraw(e, 'seeded'));
  ok(e.matches.length === 3 && validateDraw(e).valid, '4-team draw valid');
  ok(startEvent(events.setTeamSize(events.createEvent('t', 'badminton', 'team_event'), { min: 7, max: 15, recommended: 7 }).event!).errors !== undefined, 'invalid team cannot start');
  e = start(e);
  const semi = e.matches.find((m) => m.round === 0 && m.status === 'upcoming')!;
  // eligibility: only registered team players, gender-correct
  const wSingles = eligiblePlayers(e, semi.entry1Id!, 'womens_singles');
  ok(wSingles.length === 3 && wSingles.every((p) => p.gender === 'female'), "women's singles offers only that team's women");
  const otherTeamPlayer = e.teams.find((t) => t.id === semi.entry2Id)!.playerIds[0];
  ok(!!setLineup(e, semi.id, e.tieFormat!.fixtures[0].id, 'a', [otherTeamPlayer]).error, 'player from the other team rejected');
  const mixedFx = e.tieFormat!.fixtures[4].id;
  const t1 = e.teams.find((t) => t.id === semi.entry1Id)!;
  const men = t1.playerIds.slice(0, 3);
  ok(!!setLineup(e, semi.id, e.tieFormat!.fixtures[2].id, 'a', [men[0], men[0]]).error, 'same player twice in a doubles rejected');
  ok(!!setLineup(e, semi.id, mixedFx, 'a', [men[0], men[1]]).error, 'mixed doubles needs man + woman');
  ok(!!recordFixture(e, semi.id, e.tieFormat!.fixtures[0].id, [{ a: 21, b: 10 }, { a: 21, b: 10 }]).error, 'cannot score before line-up assigned');

  e = playTie(e, semi.id, ['a', 'b', 'a', 'a']);
  const tie = e.ties[semi.id];
  ok(tie.team1Wins === 3 && tie.team2Wins === 1 && tie.status === 'completed', 'tie 3–1 decided by MATCH WINS');
  ok(tie.fixtures[4].status === 'cancelled', 'remaining fixture closed (endEarly, play-all off)');
  const adv = e.matches.find((m) => m.id === semi.nextMatchId)!;
  ok((semi.nextSlot === 'a' ? adv.entry1Id : adv.entry2Id) === semi.entry1Id, 'winning team advanced to the final');
  ok(e.matches.find((m) => m.id === semi.id)!.score!.games.length === 0, 'rally points never decide the tie');

  const other = e.matches.find((m) => m.round === 0 && m.id !== semi.id)!;
  e = playTie(e, other.id, ['b', 'b', 'b']);
  const finalM = e.matches.find((m) => m.round === 1)!;
  e = playTie(e, finalM.id, ['a', 'a', 'a']);
  ok(e.status === 'completed' && !!getChampion(e), 'team champion declared', String(getChampion(e)?.name));
}

console.log('\nTest 5b — tie format edge cases');
{
  let e = events.createEvent('t1', 'badminton', 'team_event');
  e = must(events.setTieFormat(e, { ...e.tieFormat!, fixtures: e.tieFormat!.fixtures.slice(0, 4), requiredWins: 3, endEarly: false, playAllMatches: true }));
  e = must(events.addTeams(e, ['A', 'B']));
  e.teams.forEach((t, ti) => { for (let k = 0; k < 6; k++) e = must(events.addTeamPlayer(e, e.teams[ti].id, `x${ti}${k}`, k < 3 ? 'male' : 'female')); });
  e = start(must(generateDraw(e, 'seeded')));
  const m = e.matches[0];
  e = playTie(e, m.id, ['a', 'b', 'a', 'b']);
  ok(e.ties[m.id].status === 'needs_decider', '2–2 with 3 required → decider needed');
  e = must(addDecider(e, m.id));
  ok(e.ties[m.id].fixtures.length === 5, 'decider appended');
}

console.log('\nTest 6 — 6 players: bracket 8, byes 2');
{
  const e = must(generateDraw(singles(6), 'random'));
  const byes = e.matches.filter((m) => m.status === 'bye');
  ok(e.draw!.size === 8 && e.draw!.slots.filter((s) => s === 'BYE').length === 2, 'bracket 8, 2 BYEs');
  ok(byes.length === 2 && byes.every((m) => m.score === null && m.winnerId === null && m.resultType === 'bye'), 'BYE nodes: no score, no winner');
  ok(byes.every((m) => { const n = e.matches.find((x) => x.id === m.nextMatchId)!; return (m.nextSlot === 'a' ? n.entry1Id : n.entry2Id) === m.advancerId; }), 'bye recipients advance automatically');
  ok(eventStats(e).total === 5, 'only 5 playable matches (byes are not matches)');
  ok(validateDraw(e).valid, 'draw validates');
}

console.log('\nTest 7 — 10 players: bracket 16, byes 6');
{
  const e = must(generateDraw(singles(10), 'random'));
  ok(e.draw!.size === 16 && e.draw!.slots.filter((s) => s === 'BYE').length === 6, 'bracket 16, 6 BYEs');
  ok(validateDraw(e).valid, 'draw valid', validateDraw(e).errors.join());
  ok(eventStats(e).total === 9, '9 playable matches');
  for (const n of [3, 5, 6, 7, 10, 12, 20, 33, 100]) {
    const x = must(generateDraw(singles(n), 'random'));
    const v = validateDraw(x);
    const ids = x.draw!.slots.filter((s) => s !== 'BYE');
    if (!v.valid || new Set(ids).size !== n) ok(false, `n=${n} valid`, v.errors.join());
  }
  ok(true, 'n = 3,5,6,7,10,12,20,33,100 all valid, every participant once');
  let full = must(generateDraw(singles(10), 'random'));
  full = start(full);
  for (let r = 0; r < 4; r++) full = playRound(full, r);
  ok(full.status === 'completed' && !!getChampion(full), '10-player draw plays through to a champion');
}

console.log('\nTest 8 — walkover is not a bye');
{
  let e = start(must(generateDraw(singles(8), 'seeded')));
  const m = e.matches.find((x) => x.round === 0)!;
  e = must(submitWalkover(e, m.id, 'a'));
  const after = e.matches.find((x) => x.id === m.id)!;
  ok(after.resultType === 'walkover' && after.status === 'completed' && after.winnerId === m.entry1Id, 'stored as WALKOVER with a winner');
  ok(after.resultType !== 'bye', 'not stored as BYE');
  const nx = e.matches.find((x) => x.id === m.nextMatchId)!;
  ok((m.nextSlot === 'a' ? nx.entry1Id : nx.entry2Id) === m.entry1Id, 'Player A advances');
  ok(eventStats(e).completed === 1, 'walkover counts as a completed match; byes never do');
  ok(!!submitWalkover(e, m.id, 'b').error, 'cannot overwrite a finished match');
  e = must(clearMatch(e, m.id));
  ok(e.matches.find((x) => x.id === m.id)!.status === 'upcoming', 'walkover can be cleared');
}

console.log('\nValidation & draw control');
{
  const b = must(generateDraw(singles(6), 'random'));
  const byeIdx = b.draw!.slots.findIndex((s) => s === 'BYE');
  const partner = byeIdx % 2 === 0 ? byeIdx + 1 : byeIdx - 1;
  const otherBye = b.draw!.slots.findIndex((s, i) => s === 'BYE' && i !== byeIdx);
  const target = otherBye % 2 === 0 ? otherBye + 1 : otherBye - 1;
  const bad = swapSlots(b, partner, target);
  ok(bad.error === undefined || bad.event !== undefined, 'swap handled');
  const swapped = must(swapSlots(b, 0, 2));
  ok(swapped.draw!.method === 'manual' && validateDraw(swapped).valid, 'manual swap keeps a valid draw');
  let locked = start(swapped);
  ok(!!swapSlots(locked, 0, 2).error, 'locked draw cannot be edited');
  ok(!!generateDraw(locked, 'random').error, 'locked draw cannot be regenerated');
  ok(!!events.addPlayers(locked, ['New']).error, 'roster locked once started');
  locked = playRound(locked, 0, 1);
  const reset = resetEvent(locked);
  ok(reset.status === 'setup' && reset.draw!.status === 'draft' && reset.matches.every((m) => m.status !== 'completed'), 'reset event clears results, unlocks draw');
  ok(!!startEvent(events.createEvent('t', 'badminton', 'mens_singles')).errors, 'cannot start event without participants');
  ok(!!events.addPlayers(singles(2), ['p1']).error, 'duplicate participant rejected');
  const seeded = must(events.setSeed(singles(4), events.getParticipants(singles(4))[0].id, 1));
  ok(seeded.seeds && !!events.setSeed(seeded, events.getParticipants(seeded)[1].id, 1).error, 'duplicate seed rejected');
  const sp = getSport('badminton').scoring;
  ok(evaluateMatch(sp, [{ a: 21, b: 17 }, { a: 18, b: 21 }, { a: 21, b: 15 }]).winner === 'a', 'badminton 21-17, 18-21, 21-15 → A');
  ok(evaluateMatch(sp, [{ a: 21, b: 20 }]).errors.length > 0, '21-20 rejected (win by 2)');
  ok(evaluateMatch(sp, [{ a: 30, b: 29 }, { a: 22, b: 20 }]).winner === 'a', '30-29 and 22-20 accepted');
  ok(evaluateMatch(sp, [{ a: 21, b: 10 }, { a: 21, b: 10 }, { a: 21, b: 10 }]).errors.length > 0, 'third game after decided match rejected');
  ok(evaluateMatch(sp, [{ a: 21, b: 19 }]).winner === null, 'one game is not a finished match');
}

console.log('\nMigration from v1');
{
  const v1 = {
    id: 't_old', name: 'Old Cup', sport: 'badminton', organizerName: 'x', location: 'Rajkot', startDate: '2026-01-01', endDate: '2026-01-02',
    format: 'single-elimination', status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    participants: [{ id: 'p1', name: 'A', type: 'player', seed: 1 }, { id: 'p2', name: 'B', type: 'player', seed: 2 }, { id: 'p3', name: 'C', type: 'player', seed: 3 }],
    bracket: { size: 4, byeCount: 1, rounds: [] },
    matches: [
      { id: 'm1', roundIndex: 0, roundName: 'Semi Final', matchNumber: 1, slotInRound: 0, participantAId: 'p1', participantBId: 'BYE', status: 'completed', winnerId: 'p1', score: { units: [], summary: 'Bye' }, nextMatchId: 'm3', nextMatchSlot: 'a' },
      { id: 'm2', roundIndex: 0, roundName: 'Semi Final', matchNumber: 2, slotInRound: 1, participantAId: 'p2', participantBId: 'p3', status: 'completed', winnerId: 'p2', score: { units: [{ a: 21, b: 10 }, { a: 21, b: 12 }], winner: 'a' }, nextMatchId: 'm3', nextMatchSlot: 'b' },
      { id: 'm3', roundIndex: 1, roundName: 'Final', matchNumber: 3, slotInRound: 0, participantAId: 'p1', participantBId: 'p2', status: 'upcoming', winnerId: null, score: null, nextMatchId: null, nextMatchSlot: null },
    ],
  };
  const t = migrateV1Tournament(v1);
  const e = t.events[0];
  ok(t.schemaVersion === 2 && t.events.length === 1 && t.sportIds[0] === 'badminton', 'v1 → v2 tournament with one sport / one event');
  ok(e.matches.find((m) => m.id === 'm1')!.status === 'bye' && e.matches.find((m) => m.id === 'm1')!.winnerId === null, 'old bye converted to a real BYE node');
  ok(validateDraw(e).valid, 'migrated draw validates', validateDraw(e).errors.join());
  ok(e.status === 'active' && e.draw!.status === 'locked', 'migrated event active with locked draw');
  const played = submitResult(e, 'm3', { games: [{ a: 21, b: 15 }, { a: 21, b: 18 }] });
  ok(!!played.event && played.event.status === 'completed', 'migrated tournament can still be played to completion');
}

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
