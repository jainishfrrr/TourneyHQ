import type { SportEvent } from '@/types/event';
import type { Gender, Pair, Participant, Player, Team } from '@/types/participant';
import type { SportId, TeamSizeConfig } from '@/types/sport';
import type { ScoringConfig } from '@/types/score';
import type { TieFormat } from '@/types/team';
import { BYE_ID } from '@/types/participant';
import { defaultTieFormat, getEventType, getSport } from '@/data/sports';
import { uid } from '@/utils/id';
import { norm } from '@/utils/validators';
import { finalMatch, isReady } from '@/utils/bracketGenerator';
import { validateSeeds } from './seedingService';

export interface Result {
  event?: SportEvent;
  error?: string;
}
const fail = (error: string): Result => ({ error });

/* ------------------------------ creation ------------------------------ */

export function createEvent(tournamentId: string, sportId: SportId, eventTypeKey: string): SportEvent {
  const sport = getSport(sportId);
  const type = getEventType(sportId, eventTypeKey);
  return {
    id: uid('ev'),
    tournamentId,
    sportId,
    eventTypeKey: type.key,
    name: type.label,
    participantType: type.participantType,
    format: 'single-elimination',
    scoring: { ...sport.scoring },
    teamSize: type.participantType === 'team' ? { ...sport.defaultTeamSize } : undefined,
    tieFormat: type.participantType === 'team' && sport.supportsTeamTie ? defaultTieFormat() : undefined,
    players: [],
    pairs: [],
    teams: [],
    seeds: {},
    draw: null,
    matches: [],
    ties: {},
    status: 'setup',
    createdAt: new Date().toISOString(),
  };
}

/* ------------------------------- queries ------------------------------ */

export const eventLabel = (e: SportEvent): string => `${getSport(e.sportId).name} · ${e.name}`;

export function participantNoun(e: SportEvent, plural = true): string {
  const n = e.participantType === 'pair' ? 'pair' : e.participantType === 'team' ? 'team' : 'player';
  return plural ? `${n}s` : n;
}

/** The entries that actually sit in the draw: players, pairs or teams depending on the event. */
export function getParticipants(e: SportEvent): Participant[] {
  const pname = new Map(e.players.map((p) => [p.id, p.name]));
  if (e.participantType === 'individual') {
    return e.players.map((p) => ({ id: p.id, name: p.name, type: 'individual', seed: e.seeds[p.id], playerIds: [p.id] }));
  }
  if (e.participantType === 'pair') {
    return e.pairs.map((pr) => ({
      id: pr.id,
      name: `${pname.get(pr.player1Id) ?? '?'} / ${pname.get(pr.player2Id) ?? '?'}`,
      type: 'pair',
      seed: e.seeds[pr.id],
      playerIds: [pr.player1Id, pr.player2Id],
    }));
  }
  return e.teams.map((t) => ({ id: t.id, name: t.name, type: 'team', seed: e.seeds[t.id], playerIds: t.playerIds }));
}

export function entryNameMap(e: SportEvent): Map<string, string> {
  const m = new Map(getParticipants(e).map((p) => [p.id, p.name]));
  m.set(BYE_ID, 'BYE');
  return m;
}

export function eventStats(e: SportEvent) {
  const playable = e.matches.filter((m) => m.status !== 'bye');
  const completed = playable.filter((m) => m.status === 'completed').length;
  const live = playable.filter((m) => m.status === 'live').length;
  const upcoming = playable.filter((m) => m.status === 'upcoming' && isReady(m)).length;
  return {
    total: playable.length,
    completed,
    live,
    upcoming,
    progress: playable.length ? Math.round((completed / playable.length) * 100) : 0,
  };
}

export function getChampion(e: SportEvent): Participant | null {
  const f = finalMatch(e.matches);
  if (!f || f.status !== 'completed' || !f.winnerId) return null;
  return getParticipants(e).find((p) => p.id === f.winnerId) ?? null;
}

/** Keeps event.status in sync with its bracket. */
export function refreshEventStatus(e: SportEvent): SportEvent {
  if (!e.draw || e.draw.status !== 'locked') return { ...e, status: 'setup' };
  const f = finalMatch(e.matches);
  return { ...e, status: f && f.status === 'completed' ? 'completed' : 'active' };
}

/* ------------------------------ validation ---------------------------- */

export function validateTieFormat(f: TieFormat): string[] {
  const errors: string[] = [];
  if (f.fixtures.length < 1) errors.push('A team tie needs at least one match.');
  if (f.requiredWins < 1 || f.requiredWins > f.fixtures.length) {
    errors.push(`Required wins must be between 1 and ${f.fixtures.length}.`);
  }
  return errors;
}

export function validateTeamSize(s: TeamSizeConfig): string[] {
  const errors: string[] = [];
  if (s.min < 1) errors.push('Minimum team size must be at least 1.');
  if (s.max < s.min) errors.push('Maximum team size cannot be below the minimum.');
  if (s.recommended < s.min || s.recommended > s.max) errors.push('Recommended size must be between minimum and maximum.');
  return errors;
}

/** Everything that must be true before a draw can be generated / the event can start. */
export function validateEvent(e: SportEvent): string[] {
  const errs: string[] = [];
  const label = eventLabel(e);
  const parts = getParticipants(e);
  if (parts.length < 2) errs.push(`${label}: add at least 2 ${participantNoun(e)}.`);

  const type = getEventType(e.sportId, e.eventTypeKey);
  const byId = new Map(e.players.map((p) => [p.id, p]));
  for (const pr of e.pairs) {
    const a = byId.get(pr.player1Id);
    const b = byId.get(pr.player2Id);
    if (!a || !b) { errs.push(`${label}: a pair references a missing player.`); continue; }
    if (a.id === b.id) errs.push(`${label}: ${a.name} cannot partner themselves.`);
    if (type.gender === 'male' && (a.gender !== 'male' || b.gender !== 'male')) errs.push(`${label}: ${a.name} / ${b.name} must both be men.`);
    if (type.gender === 'female' && (a.gender !== 'female' || b.gender !== 'female')) errs.push(`${label}: ${a.name} / ${b.name} must both be women.`);
    if (type.gender === 'mixed' && new Set([a.gender, b.gender]).size !== 2) errs.push(`${label}: ${a.name} / ${b.name} must be one man and one woman.`);
  }
  if (e.participantType === 'team' && e.teamSize) {
    for (const t of e.teams) {
      const n = t.playerIds.length;
      if (n < e.teamSize.min) errs.push(`${label}: ${t.name} needs at least ${e.teamSize.min} players (has ${n}).`);
      if (n > e.teamSize.max) errs.push(`${label}: ${t.name} has more than ${e.teamSize.max} players.`);
    }
  }
  if (e.tieFormat) errs.push(...validateTieFormat(e.tieFormat).map((m) => `${label}: ${m}`));
  errs.push(...validateSeeds(parts.map((p) => p.id), e.seeds).map((m) => `${label}: ${m}`));
  return errs;
}

/* ------------------------------ roster edits -------------------------- */

const guard = (e: SportEvent): string | null =>
  e.status === 'setup' ? null : 'The roster is locked. Reset the event to change participants.';

/** Any roster change makes the previous draw stale. */
const invalidateDraw = (e: SportEvent): SportEvent => ({ ...e, draw: null, matches: [], ties: {} });

function genderFor(rule: string, chosen?: Gender): Gender {
  if (rule === 'male') return 'male';
  if (rule === 'female') return 'female';
  return chosen ?? 'unspecified';
}

function duplicates(e: SportEvent, names: string[]): string[] {
  const seen = new Set(e.players.map((p) => norm(p.name)));
  const dup: string[] = [];
  for (const n of names) {
    const k = norm(n);
    if (seen.has(k)) dup.push(n);
    seen.add(k);
  }
  return dup;
}

export function addPlayers(e: SportEvent, names: string[], gender?: Gender): Result {
  const g = guard(e);
  if (g) return fail(g);
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (!clean.length) return fail('Enter a name.');
  const dup = duplicates(e, clean);
  if (dup.length) return fail(`Duplicate participant: ${dup.join(', ')}.`);
  const rule = getEventType(e.sportId, e.eventTypeKey).gender;
  const players: Player[] = clean.map((name) => ({ id: uid('pl'), name, gender: genderFor(rule, gender) }));
  return { event: invalidateDraw({ ...e, players: [...e.players, ...players] }) };
}

export function removePlayer(e: SportEvent, playerId: string): Result {
  const g = guard(e);
  if (g) return fail(g);
  const seeds = { ...e.seeds };
  delete seeds[playerId];
  return { event: invalidateDraw({ ...e, players: e.players.filter((p) => p.id !== playerId), seeds }) };
}

export function addPairs(e: SportEvent, pairsNames: [string, string][]): Result {
  const g = guard(e);
  if (g) return fail(g);
  if (!pairsNames.length) return fail('Enter both player names.');
  const flat = pairsNames.flatMap(([a, b]) => [a.trim(), b.trim()]);
  if (flat.some((n) => !n)) return fail('A doubles pair needs exactly two players.');
  for (const [a, b] of pairsNames) {
    if (norm(a) === norm(b)) return fail(`${a.trim()} cannot be paired with themselves.`);
  }
  const dup = duplicates(e, flat);
  if (dup.length) return fail(`Duplicate participant: ${dup.join(', ')}.`);
  const rule = getEventType(e.sportId, e.eventTypeKey).gender;
  const players: Player[] = [];
  const pairs: Pair[] = [];
  for (const [a, b] of pairsNames) {
    const p1: Player = { id: uid('pl'), name: a.trim(), gender: rule === 'mixed' ? 'male' : genderFor(rule) };
    const p2: Player = { id: uid('pl'), name: b.trim(), gender: rule === 'mixed' ? 'female' : genderFor(rule) };
    players.push(p1, p2);
    pairs.push({ id: uid('pr'), player1Id: p1.id, player2Id: p2.id });
  }
  return { event: invalidateDraw({ ...e, players: [...e.players, ...players], pairs: [...e.pairs, ...pairs] }) };
}

export function removePair(e: SportEvent, pairId: string): Result {
  const g = guard(e);
  if (g) return fail(g);
  const pair = e.pairs.find((p) => p.id === pairId);
  if (!pair) return fail('Pair not found.');
  const seeds = { ...e.seeds };
  delete seeds[pairId];
  return {
    event: invalidateDraw({
      ...e,
      pairs: e.pairs.filter((p) => p.id !== pairId),
      players: e.players.filter((p) => p.id !== pair.player1Id && p.id !== pair.player2Id),
      seeds,
    }),
  };
}

export function addTeams(e: SportEvent, names: string[]): Result {
  const g = guard(e);
  if (g) return fail(g);
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (!clean.length) return fail('Enter a team name.');
  const seen = new Set(e.teams.map((t) => norm(t.name)));
  for (const n of clean) {
    if (seen.has(norm(n))) return fail(`Duplicate team: ${n}.`);
    seen.add(norm(n));
  }
  const teams: Team[] = clean.map((name) => ({ id: uid('tm'), name, captainId: null, playerIds: [] }));
  return { event: invalidateDraw({ ...e, teams: [...e.teams, ...teams] }) };
}

export function removeTeam(e: SportEvent, teamId: string): Result {
  const g = guard(e);
  if (g) return fail(g);
  const seeds = { ...e.seeds };
  delete seeds[teamId];
  return {
    event: invalidateDraw({
      ...e,
      teams: e.teams.filter((t) => t.id !== teamId),
      players: e.players.filter((p) => p.teamId !== teamId),
      seeds,
    }),
  };
}

export function addTeamPlayer(e: SportEvent, teamId: string, name: string, gender: Gender): Result {
  const g = guard(e);
  if (g) return fail(g);
  const team = e.teams.find((t) => t.id === teamId);
  if (!team) return fail('Team not found.');
  const clean = name.trim();
  if (!clean) return fail('Enter a player name.');
  if (duplicates(e, [clean]).length) return fail(`Duplicate participant: ${clean}.`);
  if (e.teamSize && team.playerIds.length >= e.teamSize.max) {
    return fail(`${team.name} already has the maximum of ${e.teamSize.max} players.`);
  }
  const player: Player = { id: uid('pl'), name: clean, gender, teamId: teamId };
  const teams = e.teams.map((t) =>
    t.id === teamId ? { ...t, playerIds: [...t.playerIds, player.id], captainId: t.captainId ?? player.id } : t
  );
  return { event: invalidateDraw({ ...e, players: [...e.players, player], teams }) };
}

export function removeTeamPlayer(e: SportEvent, teamId: string, playerId: string): Result {
  const g = guard(e);
  if (g) return fail(g);
  const teams = e.teams.map((t) => {
    if (t.id !== teamId) return t;
    const ids = t.playerIds.filter((id) => id !== playerId);
    return { ...t, playerIds: ids, captainId: t.captainId === playerId ? ids[0] ?? null : t.captainId };
  });
  return { event: invalidateDraw({ ...e, players: e.players.filter((p) => p.id !== playerId), teams }) };
}

export function setCaptain(e: SportEvent, teamId: string, playerId: string): Result {
  const g = guard(e);
  if (g) return fail(g);
  return { event: { ...e, teams: e.teams.map((t) => (t.id === teamId ? { ...t, captainId: playerId } : t)) } };
}

export function setSeed(e: SportEvent, participantId: string, seed: number | null): Result {
  const g = guard(e);
  if (g) return fail(g);
  const seeds = { ...e.seeds };
  if (seed === null) delete seeds[participantId];
  else {
    const n = getParticipants(e).length;
    if (!Number.isInteger(seed) || seed < 1 || seed > n) return fail(`Seed must be between 1 and ${n}.`);
    const holder = Object.entries(seeds).find(([id, s]) => s === seed && id !== participantId);
    if (holder) return fail(`Seed ${seed} is already assigned.`);
    seeds[participantId] = seed;
  }
  return { event: { ...e, seeds } };
}

/* ------------------------------ configuration ------------------------- */

export function setScoring(e: SportEvent, scoring: ScoringConfig): Result {
  const g = guard(e);
  if (g) return fail(g);
  return { event: { ...e, scoring } };
}

export function setTeamSize(e: SportEvent, teamSize: TeamSizeConfig): Result {
  const g = guard(e);
  if (g) return fail(g);
  return { event: invalidateDraw({ ...e, teamSize }) };
}

export function setTieFormat(e: SportEvent, tieFormat: TieFormat): Result {
  const g = guard(e);
  if (g) return fail(g);
  return { event: { ...e, tieFormat } };
}
