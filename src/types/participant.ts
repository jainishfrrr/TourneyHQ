export type Gender = 'male' | 'female' | 'unspecified';
export type ParticipantType = 'individual' | 'pair' | 'team';

/** Sentinel used in draw slots / match entries for an empty (BYE) position. */
export const BYE_ID = 'BYE';
export const isBye = (id?: string | null): boolean => id === BYE_ID;

export interface Player {
  id: string;
  name: string;
  gender: Gender;
  suspended?: boolean;
  teamId?: string;
}

export interface Pair {
  id: string;
  player1Id: string;
  player2Id: string;
}

export interface Team {
  id: string;
  name: string;
  captainId: string | null;
  playerIds: string[];
  metadata?: Record<string, string>;
}

/** What actually sits in a draw slot: a player, a pair or a team. */
export interface Participant {
  id: string;
  name: string;
  type: ParticipantType;
  seed?: number;
  playerIds: string[];
  metadata?: Record<string, string>;
}
