import type { GameScore } from '@/types/score';
import type { SportEvent } from '@/types/event';
import type { Tournament } from '@/types/tournament';
import type { SportId } from '@/types/sport';
import { SCHEMA_VERSION } from '@/types/tournament';
import { uid } from '@/utils/id';
import { isReady } from '@/utils/bracketGenerator';
import * as events from '@/services/eventService';
import { generateDraw, startEvent } from '@/services/drawService';
import { submitResult } from '@/services/matchService';
import { eligiblePlayers, recordFixture, setLineup } from '@/services/teamEventService';
import { computeStatus } from '@/services/tournamentService';

function begin(e: SportEvent): SportEvent {
  const r = startEvent(e);
  if (!r.event) throw new Error((r.errors ?? ['cannot start']).join('; '));
  return r.event;
}

function must(r: { event?: SportEvent; error?: string }): SportEvent {
  if (!r.event) throw new Error(r.error ?? 'engine error');
  return r.event;
}

/** Plausible badminton-style scores for a winner side. */
export function fakeGames(event: SportEvent, winner: 'a' | 'b'): GameScore[] {
  const cfg = event.scoring;
  if (cfg.type === 'total') return [winner === 'a' ? { a: 3, b: 1 } : { a: 1, b: 3 }];
  const p = cfg.pointsToWin;
  const win = (): GameScore => (winner === 'a' ? { a: p, b: p - 4 } : { a: p - 4, b: p });
  const lose = (): GameScore => (winner === 'a' ? { a: p - 6, b: p } : { a: p, b: p - 6 });
  const needed = Math.ceil(cfg.bestOf / 2);
  const games: GameScore[] = [];
  for (let i = 0; i < needed; i++) games.push(win());
  if (needed > 1) games.splice(1, 0, lose()); // make it a 3-gamer for variety
  if (cfg.type === 'sets') return games.map(() => (winner === 'a' ? { a: 6, b: 3 } : { a: 3, b: 6 })).slice(0, needed);
  return games.slice(0, needed + (needed > 1 ? 1 : 0));
}

/** Plays every ready match of a round (or just `limit` of them). Side "a" wins unless `pick` says otherwise. */
export function playRound(event: SportEvent, round: number, limit = 99, pick: (i: number) => 'a' | 'b' = () => 'a'): SportEvent {
  let e = event;
  let played = 0;
  for (const m of event.matches.filter((x) => x.round === round)) {
    if (played >= limit) break;
    const live = e.matches.find((x) => x.id === m.id)!;
    if (!isReady(live) || live.status === 'completed') continue;
    const side = pick(played);
    e = must(submitResult(e, live.id, { games: fakeGames(e, side) }));
    played++;
  }
  return e;
}

/** Fills the line-ups of a tie automatically and records each fixture (used by demo + tests). */
export function playTie(event: SportEvent, matchId: string, winnerSideOfFixtures: ('a' | 'b')[]): SportEvent {
  let e = event;
  const tieMatch = e.matches.find((m) => m.id === matchId)!;
  const fixtureDefs = e.tieFormat!.fixtures;
  for (let i = 0; i < fixtureDefs.length && i < winnerSideOfFixtures.length; i++) {
    const cat = fixtureDefs[i].category;
    const fid = fixtureDefs[i].id;
    const pick = (teamId: string, n: number, taken: number) => {
      const pool = eligiblePlayers(e, teamId, cat);
      const chosen: string[] = [];
      // mixed doubles: one of each gender
      if (cat === 'mixed_doubles') {
        const m = pool.find((p) => p.gender === 'male');
        const f = pool.find((p) => p.gender === 'female');
        return [m!.id, f!.id];
      }
      for (let k = 0; k < n; k++) chosen.push(pool[(taken + k) % pool.length].id);
      return chosen;
    };
    const n = cat.includes('doubles') ? 2 : 1;
    e = must(setLineup(e, matchId, fid, 'a', pick(tieMatch.entry1Id!, n, i)));
    e = must(setLineup(e, matchId, fid, 'b', pick(tieMatch.entry2Id!, n, i)));
    const side = winnerSideOfFixtures[i];
    const tie = e.ties[matchId];
    if (tie.fixtures.find((f) => f.id === fid)!.status === 'cancelled') continue;
    e = must(recordFixture(e, matchId, fid, fakeGames(e, side)));
  }
  return e;
}

const MEN = ['Aarav Shah', 'Vivaan Patel', 'Aditya Mehta', 'Krish Shah', 'Ishaan Joshi', 'Reyansh Desai', 'Arjun Trivedi', 'Kabir Solanki'];
const WOMEN = ['Anaya Shah', 'Diya Patel', 'Myra Mehta', 'Kiara Joshi', 'Saanvi Desai', 'Aadhya Trivedi', 'Ira Solanki', 'Navya Rana'];

export function buildDemoTournament(): Tournament {
  const tid = uid('t');
  const make = (sport: SportId, type: string) => events.createEvent(tid, sport, type);
  const now = new Date();
  const day = (d: number) => new Date(now.getTime() + d * 86400000).toISOString().slice(0, 10);

  // Badminton — Men's Singles: 8 players, seeded, quarter-finals played
  let ms = make('badminton', 'mens_singles');
  ms = must(events.addPlayers(ms, MEN));
  const msParts = events.getParticipants(ms);
  ms = must(events.setSeed(ms, msParts[0].id, 1));
  ms = must(events.setSeed(ms, msParts[1].id, 2));
  ms = must(generateDraw(ms, 'seeded'));
  ms = begin(ms);
  ms = playRound(ms, 0);
  ms = playRound(ms, 1, 1);

  // Badminton — Men's Doubles: 8 pairs, draft draw
  let md = make('badminton', 'mens_doubles');
  md = must(events.addPairs(md, MEN.map((n, i) => [`${n} (D${i + 1})`, `${MEN[(i + 3) % 8].split(' ')[0]} ${['Rana', 'Modi', 'Vyas', 'Jani', 'Dave', 'Amin', 'Gohil', 'Zala'][i]}`] as [string, string])));
  md = must(generateDraw(md, 'random'));

  // Badminton — Team Event: 4 teams × 6 players, first semi-final tie played 3–1
  let te = make('badminton', 'team_event');
  const teamNames = ['Ahmedabad Warriors', 'Rajkot Strikers', 'Gujarat Titans', 'Surat Smashers'];
  te = must(events.addTeams(te, teamNames));
  te.teams.forEach((t, ti) => {
    for (let k = 0; k < 6; k++) {
      te = must(events.addTeamPlayer(te, te.teams[ti].id, `${t.name.split(' ')[0]} ${k < 3 ? MEN[(k + ti) % 8].split(' ')[0] : WOMEN[(k + ti) % 8].split(' ')[0]} ${ti}${k}`, k < 3 ? 'male' : 'female'));
    }
  });
  te = must(generateDraw(te, 'random'));
  te = begin(te);
  const firstTie = te.matches.find((m) => m.round === 0 && isReady(m))!;
  te = playTie(te, firstTie.id, ['a', 'b', 'a', 'a']);

  // Tennis — Men's Singles: 6 players, draft draw with byes
  let tn = make('tennis', 'mens_singles');
  tn = must(events.addPlayers(tn, MEN.slice(0, 6).map((n) => `${n} `.trim() + ' T')));
  tn = must(generateDraw(tn, 'random'));

  // Table Tennis — Men's Singles: 4 players, finished
  let tt = make('tableTennis', 'mens_singles');
  tt = must(events.addPlayers(tt, MEN.slice(4)));
  tt = must(generateDraw(tt, 'seeded'));
  tt = begin(tt);
  tt = playRound(tt, 0);
  tt = playRound(tt, 1);

  const evs = [ms, md, te, tn, tt];
  return {
    id: tid,
    schemaVersion: SCHEMA_VERSION,
    name: 'Ahmedabad Sports Championship 2026',
    description: 'Multi-sport championship across badminton, tennis and table tennis.',
    location: 'Ahmedabad, Gujarat',
    startDate: day(-2),
    endDate: day(4),
    sportIds: [...new Set(evs.map((e) => e.sportId))],
    events: evs,
    status: computeStatus(evs),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}
