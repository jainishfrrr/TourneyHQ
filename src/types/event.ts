import type { SportId, TeamSizeConfig, TournamentFormat } from './sport';
import type { ParticipantType, Pair, Player, Team } from './participant';
import type { ScoringConfig } from './score';
import type { Match } from './match';
import type { TeamTie, TieFormat } from './team';

export type EventStatus = 'setup' | 'active' | 'completed';
export type DrawMethod = 'seeded' | 'random' | 'manual';

export interface Draw {
  method: DrawMethod;
  size: number; // smallest power of two >= participants
  slots: string[]; // participant ids in bracket order; BYE_ID for empty positions
  status: 'draft' | 'locked';
  generatedAt: string;
}

/** An event/category inside a sport, e.g. Badminton → Men's Doubles. Owns its own draw. */
export interface SportEvent {
  id: string;
  tournamentId: string;
  sportId: SportId;
  eventTypeKey: string;
  name: string;
  participantType: ParticipantType;
  format: TournamentFormat;
  scoring: ScoringConfig;
  teamSize?: TeamSizeConfig;
  tieFormat?: TieFormat;
  players: Player[];
  pairs: Pair[];
  teams: Team[];
  seeds: Record<string, number>; // participant id -> seed
  draw: Draw | null;
  matches: Match[];
  ties: Record<string, TeamTie>; // keyed by bracket match id
  status: EventStatus;
  createdAt: string;
}
