import type { ParticipantType } from './participant';
import type { ScoringConfig } from './score';

export type SportId =
  | 'badminton' | 'tennis' | 'cricket' | 'tableTennis' | 'running'
  | 'football' | 'basketball' | 'volleyball' | 'kabaddi' | 'chess' | 'custom';

export type TournamentFormat = 'single-elimination';
// Future: 'double-elimination' | 'round-robin' | 'league' | 'group-knockout' | 'swiss'

export type GenderRule = 'male' | 'female' | 'mixed' | 'open';

export interface EventTypeDef {
  key: string;
  label: string;
  participantType: ParticipantType;
  gender: GenderRule;
}

/** A category a single match inside a team tie can be played in. */
export interface MatchCategory {
  label: string;
  playersPerSide: 1 | 2;
  gender: GenderRule;
}

export interface TeamSizeConfig {
  min: number;
  max: number;
  recommended: number;
}

export interface SportDefinition {
  id: SportId;
  name: string;
  icon: string;
  description: string;
  participantType: 'individual' | 'pair' | 'team' | 'mixed';
  eventTypes: EventTypeDef[];
  scoring: ScoringConfig;
  supportedFormats: TournamentFormat[];
  supportsTeamTie: boolean;
  defaultTeamSize: TeamSizeConfig;
}
