import type { MatchScore, ResultType } from './score';

/** 'bye' = automatic advancement, no match is played. */
export type MatchStatus = 'upcoming' | 'live' | 'completed' | 'cancelled' | 'bye';

/**
 * A node of the event bracket. entry ids refer to Participants of the event
 * (player / pair / team). The BYE_ID sentinel marks an empty position.
 */
export interface Match {
  id: string;
  eventId: string;
  round: number;
  roundName: string;
  matchNumber: number; // 0 for bye nodes
  slotInRound: number;
  entry1Id: string | null; // null = not decided yet
  entry2Id: string | null;
  status: MatchStatus;
  resultType: ResultType | null;
  score: MatchScore | null;
  winnerId: string | null; // only set for played results (normal/walkover/...)
  advancerId: string | null; // who moves on (also set for byes, where winnerId stays null)
  nextMatchId: string | null;
  nextSlot: 'a' | 'b' | null;
  scheduledAt?: string;
  scheduledTime?: string;
  estimatedDurationMinutes?: number;
  venue?: string;
  court?: string;
  note?: string;
}
