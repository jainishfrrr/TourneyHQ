import { describe, expect, it } from 'vitest';
import type { Tournament } from '@/types/tournament';
import type { SportEvent } from '@/types/event';
import type { Match } from '@/types/match';
import { conflictsForMatch, findSchedulingConflicts, liveNextToday } from '@/utils/scheduling';

function match(partial: Partial<Match> & { id: string }): Match {
  return {
    eventId: 'ev1',
    round: 0,
    roundName: 'Final',
    matchNumber: 1,
    slotInRound: 0,
    entry1Id: 'p1',
    entry2Id: 'p2',
    status: 'upcoming',
    resultType: null,
    score: null,
    winnerId: null,
    advancerId: null,
    nextMatchId: null,
    nextSlot: null,
    ...partial,
  };
}

function event(id: string, matches: Match[]): SportEvent {
  return {
    id,
    tournamentId: 't1',
    sportId: 'badminton',
    eventTypeKey: 'mens_singles',
    name: "Men's Singles",
    participantType: 'individual',
    format: 'single-elimination',
    scoring: { type: 'games', bestOf: 3, pointsToWin: 21, winBy: 2 } as any,
    players: [{ id: 'p1', name: 'A', gender: 'unspecified' }, { id: 'p2', name: 'B', gender: 'unspecified' }],
    pairs: [],
    teams: [],
    seeds: {},
    draw: { method: 'seeded', size: 2, slots: ['p1', 'p2'], status: 'locked', generatedAt: 'now' },
    matches,
    ties: {},
    status: 'active',
    createdAt: 'now',
  };
}

function tournament(events: SportEvent[]): Tournament {
  return {
    id: 't1', schemaVersion: 2, name: 'Test Cup', description: '', location: '', startDate: '', endDate: '',
    sportIds: ['badminton'], events, status: 'active', createdAt: 'now', updatedAt: 'now',
  };
}

describe('findSchedulingConflicts', () => {
  it('flags two matches sharing the same date, time and court', () => {
    const m1 = match({ id: 'm1', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const m2 = match({ id: 'm2', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1', entry1Id: 'p3', entry2Id: 'p4' });
    const t = tournament([event('ev1', [m1, m2])]);
    const conflicts = findSchedulingConflicts(t);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].matches.map((r) => r.match.id).sort()).toEqual(['m1', 'm2']);
  });

  it('is case- and whitespace-insensitive on the court/venue name', () => {
    const m1 = match({ id: 'm1', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const m2 = match({ id: 'm2', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: '  court 1  ' });
    const t = tournament([event('ev1', [m1, m2])]);
    expect(findSchedulingConflicts(t)).toHaveLength(1);
  });

  it('does not flag matches at different times', () => {
    const m1 = match({ id: 'm1', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const m2 = match({ id: 'm2', scheduledAt: '2026-10-05', scheduledTime: '11:00', court: 'Court 1' });
    const t = tournament([event('ev1', [m1, m2])]);
    expect(findSchedulingConflicts(t)).toHaveLength(0);
  });

  it('does not flag matches on different courts', () => {
    const m1 = match({ id: 'm1', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const m2 = match({ id: 'm2', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 2' });
    const t = tournament([event('ev1', [m1, m2])]);
    expect(findSchedulingConflicts(t)).toHaveLength(0);
  });

  it('ignores matches with no place set and cancelled matches', () => {
    const m1 = match({ id: 'm1', scheduledAt: '2026-10-05', scheduledTime: '10:00' });
    const m2 = match({ id: 'm2', scheduledAt: '2026-10-05', scheduledTime: '10:00' });
    const m3 = match({ id: 'm3', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1', status: 'cancelled' });
    const m4 = match({ id: 'm4', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const t = tournament([event('ev1', [m1, m2, m3, m4])]);
    expect(findSchedulingConflicts(t)).toHaveLength(0);
  });

  it('groups a 3-way conflict into a single entry', () => {
    const mk = (id: string) => match({ id, scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const t = tournament([event('ev1', [mk('m1'), mk('m2'), mk('m3')])]);
    const conflicts = findSchedulingConflicts(t);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].matches).toHaveLength(3);
  });
});

describe('conflictsForMatch', () => {
  it('finds the conflict containing a given match id', () => {
    const m1 = match({ id: 'm1', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const m2 = match({ id: 'm2', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const t = tournament([event('ev1', [m1, m2])]);
    expect(conflictsForMatch(t, 'm1')?.matches.length).toBe(2);
    expect(conflictsForMatch(t, 'm1')).not.toBeNull();
  });

  it('returns null for a match with no conflict', () => {
    const m1 = match({ id: 'm1', scheduledAt: '2026-10-05', scheduledTime: '10:00', court: 'Court 1' });
    const t = tournament([event('ev1', [m1])]);
    expect(conflictsForMatch(t, 'm1')).toBeNull();
  });
});

describe('liveNextToday', () => {
  it('buckets matches into live, today and next, sorted chronologically', () => {
    const live = match({ id: 'm-live', status: 'live', scheduledAt: '2026-10-05', scheduledTime: '09:00' });
    const today1 = match({ id: 'm-today-2', status: 'upcoming', scheduledAt: '2026-10-05', scheduledTime: '14:00' });
    const today2 = match({ id: 'm-today-1', status: 'upcoming', scheduledAt: '2026-10-05', scheduledTime: '11:00' });
    const nextLater = match({ id: 'm-next', status: 'upcoming', scheduledAt: '2026-10-06', scheduledTime: '09:00' });
    const t = tournament([event('ev1', [live, today1, today2, nextLater])]);
    const { live: l, today, next } = liveNextToday(t, '2026-10-05');
    expect(l.map((r) => r.match.id)).toEqual(['m-live']);
    expect(today.map((r) => r.match.id)).toEqual(['m-today-1', 'm-today-2']);
    expect(next.map((r) => r.match.id)).toEqual(['m-next']);
  });

  it('excludes not-yet-ready matches (missing a participant) from "next"', () => {
    const notReady = match({ id: 'm-not-ready', status: 'upcoming', entry2Id: null, scheduledAt: '2026-10-06', scheduledTime: '09:00' });
    const t = tournament([event('ev1', [notReady])]);
    const { next } = liveNextToday(t, '2026-10-05');
    expect(next).toHaveLength(0);
  });
});
