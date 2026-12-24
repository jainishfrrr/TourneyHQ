export interface GameScore {
  a: number;
  b: number;
}

export interface MatchScore {
  games: GameScore[]; // games / sets / single total depending on ScoringConfig.type
  winner?: 'a' | 'b';
  summary?: string;
}

export type ScoringType = 'games' | 'sets' | 'total' | 'freeform';

export interface ScoringConfig {
  type: ScoringType;
  bestOf: number; // games/sets only
  pointsToWin: number; // games/sets only
  winBy: number;
  cap?: number; // hard cap (badminton 30, tennis set 7)
  finalGamePoints?: number; // deciding game target (volleyball 15)
  unitLabel: string; // "Game", "Set", "Match"
  totalLabel?: string; // label for total-type scoring ("Runs", "Goals")
  customRules?: Record<string, string>;
}

export type ResultType = 'normal' | 'bye' | 'walkover' | 'retirement' | 'disqualification';
