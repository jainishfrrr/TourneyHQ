import type { SportEvent } from '@/types/event';
import type { Match } from '@/types/match';
import type { SportId } from '@/types/sport';
import type { Tournament } from '@/types/tournament';
import { SCHEMA_VERSION } from '@/types/tournament';
import { BYE_ID } from '@/types/participant';
import { getSport } from '@/data/sports';
import { createEvent } from './eventService';

/* Migration from the v1 (single-sport, single-bracket) document shape.
   A v1 tournament becomes a v2 tournament with one sport and one event. */

type V1 = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function migrateV1Tournament(t: V1): Tournament {
  const sportId: SportId = (getSport(t.sport as SportId).id) ?? 'custom';
  const sport = getSport(sportId);
  const type = sport.eventTypes.find((e) => e.participantType === 'individual') ?? sport.eventTypes[0];

  const event: SportEvent = { ...createEvent(t.id, sportId, type.key), id: `ev_${t.id}` };
  const participants: V1[] = t.participants ?? [];

  if (event.participantType === 'team') {
    event.teams = participants.map((p) => ({ id: p.id, name: p.name, captainId: null, playerIds: [] }));
    event.tieFormat = undefined; // v1 team scores were plain totals
  } else {
    event.players = participants.map((p) => ({ id: p.id, name: p.name, gender: 'unspecified' as const }));
  }
  event.seeds = Object.fromEntries(participants.filter((p) => p.seed).map((p) => [p.id, p.seed]));

  const v1Matches: V1[] = (t.matches ?? []).slice().sort((a: V1, b: V1) => a.roundIndex - b.roundIndex || a.slotInRound - b.slotInRound);
  let n = 1;
  const matches: Match[] = v1Matches.map((m) => {
    const isByeMatch = m.participantAId === BYE_ID || m.participantBId === BYE_ID;
    const done = m.status === 'completed';
    const score = m.score && !isByeMatch
      ? { games: m.score.units ?? [], winner: m.score.winner, summary: m.score.summary }
      : null;
    return {
      id: m.id,
      eventId: event.id,
      round: m.roundIndex,
      roundName: m.roundName,
      matchNumber: isByeMatch ? 0 : n++,
      slotInRound: m.slotInRound,
      entry1Id: m.participantAId ?? null,
      entry2Id: m.participantBId ?? null,
      status: isByeMatch ? 'bye' : m.status,
      resultType: isByeMatch ? 'bye' : done ? 'normal' : null,
      score,
      winnerId: isByeMatch ? null : m.winnerId ?? null,
      advancerId: m.winnerId ?? null,
      nextMatchId: m.nextMatchId ?? null,
      nextSlot: m.nextMatchSlot ?? null,
      scheduledAt: m.scheduledAt,
      scheduledTime: m.scheduledTime,
      venue: m.venue,
      court: m.court,
    } as Match;
  });

  if (matches.length) {
    const round0 = matches.filter((m) => m.round === 0);
    const slots = round0.flatMap((m) => [m.entry1Id ?? BYE_ID, m.entry2Id ?? BYE_ID]);
    event.matches = matches;
    event.draw = { method: 'manual', size: slots.length, slots, status: 'locked', generatedAt: t.createdAt };
    event.status = 'active';
  }
  const last = matches.length ? Math.max(...matches.map((m) => m.round)) : -1;
  const final = matches.find((m) => m.round === last);
  event.status = !event.draw ? 'setup' : final && final.status === 'completed' ? 'completed' : 'active';

  return {
    id: t.id,
    schemaVersion: SCHEMA_VERSION,
    name: t.name,
    description: t.description ?? '',
    location: t.location ?? '',
    startDate: t.startDate ?? '',
    endDate: t.endDate ?? '',
    sportIds: [sportId],
    events: [event],
    status: event.status === 'completed' ? 'completed' : event.status === 'active' ? 'active' : 'draft',
    createdAt: t.createdAt ?? new Date().toISOString(),
    updatedAt: t.updatedAt ?? new Date().toISOString(),
  };
}
