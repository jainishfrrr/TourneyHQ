import type { GameScore } from './score';

export interface TieFixtureDef {
  id: string;
  category: string; // key of MATCH_CATEGORIES
  label?: string;
}

export interface TieFormat {
  fixtures: TieFixtureDef[];
  requiredWins: number;
  /** Tie is decided the moment a team reaches requiredWins. */
  endEarly: boolean;
  /** With endEarly, keep the remaining matches open (dead rubbers) instead of cancelling them. */
  playAllMatches: boolean;
}

export type FixtureStatus = 'pending' | 'completed' | 'cancelled';

/** One individual match (singles/doubles) inside a team tie. */
export interface TieFixture {
  id: string;
  order: number;
  category: string;
  label: string;
  playersPerSide: 1 | 2;
  team1PlayerIds: string[]; // '' = not assigned yet
  team2PlayerIds: string[];
  games: GameScore[];
  winnerSide: 'a' | 'b' | null;
  status: FixtureStatus;
}

export type TieStatus = 'pending' | 'in_progress' | 'completed' | 'needs_decider';

export interface TeamTie {
  id: string;
  matchId: string;
  team1Id: string;
  team2Id: string;
  fixtures: TieFixture[];
  team1Wins: number;
  team2Wins: number;
  requiredWins: number;
  endEarly: boolean;
  playAllMatches: boolean;
  winnerId: string | null;
  status: TieStatus;
}
