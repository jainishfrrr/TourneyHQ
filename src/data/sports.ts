import type {
  EventTypeDef, MatchCategory, SportDefinition, SportId, TeamSizeConfig,
} from '@/types/sport';
import type { ScoringConfig } from '@/types/score';
import type { TieFormat } from '@/types/team';

/* ------------------------------------------------------------------ */
/* Central catalog of event types. Edit here to change what any sport  */
/* offers — nothing else in the engine needs to change.                */
/* ------------------------------------------------------------------ */

const et = (
  key: string, label: string,
  participantType: EventTypeDef['participantType'], gender: EventTypeDef['gender']
): EventTypeDef => ({ key, label, participantType, gender });

export const EVENT_TYPES: Record<string, EventTypeDef> = {
  mens_singles: et('mens_singles', "Men's Singles", 'individual', 'male'),
  womens_singles: et('womens_singles', "Women's Singles", 'individual', 'female'),
  mens_doubles: et('mens_doubles', "Men's Doubles", 'pair', 'male'),
  womens_doubles: et('womens_doubles', "Women's Doubles", 'pair', 'female'),
  mixed_doubles: et('mixed_doubles', 'Mixed Doubles', 'pair', 'mixed'),
  team_event: et('team_event', 'Team Event', 'team', 'open'),
  individual: et('individual', 'Individual', 'individual', 'open'),
  team_relay: et('team_relay', 'Team Relay', 'team', 'open'),
};

const RACKET_EVENTS = ['mens_singles', 'womens_singles', 'mens_doubles', 'womens_doubles', 'mixed_doubles'];
const pick = (keys: string[]) => keys.map((k) => EVENT_TYPES[k]);

/** Categories an individual match inside a team tie can be played in. */
export const MATCH_CATEGORIES: Record<string, MatchCategory> = {
  mens_singles: { label: "Men's Singles", playersPerSide: 1, gender: 'male' },
  womens_singles: { label: "Women's Singles", playersPerSide: 1, gender: 'female' },
  mens_doubles: { label: "Men's Doubles", playersPerSide: 2, gender: 'male' },
  womens_doubles: { label: "Women's Doubles", playersPerSide: 2, gender: 'female' },
  mixed_doubles: { label: 'Mixed Doubles', playersPerSide: 2, gender: 'mixed' },
  open_singles: { label: 'Open Singles', playersPerSide: 1, gender: 'open' },
  open_doubles: { label: 'Open Doubles', playersPerSide: 2, gender: 'open' },
};

/* Scoring presets ---------------------------------------------------- */
const BADMINTON: ScoringConfig = { type: 'games', bestOf: 3, pointsToWin: 21, winBy: 2, cap: 30, unitLabel: 'Game' };
const TABLE_TENNIS: ScoringConfig = { type: 'games', bestOf: 5, pointsToWin: 11, winBy: 2, unitLabel: 'Game' };
const TENNIS: ScoringConfig = { type: 'sets', bestOf: 3, pointsToWin: 6, winBy: 2, cap: 7, unitLabel: 'Set' };
const VOLLEYBALL: ScoringConfig = { type: 'games', bestOf: 5, pointsToWin: 25, winBy: 2, finalGamePoints: 15, unitLabel: 'Set' };
const total = (totalLabel: string): ScoringConfig => ({
  type: 'total', bestOf: 1, pointsToWin: 0, winBy: 1, unitLabel: 'Match', totalLabel,
});
const FREEFORM: ScoringConfig = { type: 'freeform', bestOf: 1, pointsToWin: 0, winBy: 1, unitLabel: 'Race' };

const size = (min: number, max: number, recommended: number): TeamSizeConfig => ({ min, max, recommended });

const def = (d: SportDefinition): SportDefinition => d;

export const SPORTS: Record<SportId, SportDefinition> = {
  badminton: def({
    id: 'badminton', name: 'Badminton', icon: '🏸',
    description: 'Best-of-3 games to 21, singles, doubles and team ties',
    participantType: 'mixed', eventTypes: pick([...RACKET_EVENTS, 'team_event']),
    scoring: BADMINTON, supportedFormats: ['single-elimination'], supportsTeamTie: true,
    defaultTeamSize: size(5, 10, 7),
  }),
  tennis: def({
    id: 'tennis', name: 'Tennis', icon: '🎾',
    description: 'Best-of-3 sets, singles and doubles',
    participantType: 'mixed', eventTypes: pick(RACKET_EVENTS),
    scoring: TENNIS, supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(2, 6, 4),
  }),
  cricket: def({
    id: 'cricket', name: 'Cricket', icon: '🏏',
    description: 'Team knockout decided on runs',
    participantType: 'team', eventTypes: pick(['team_event']),
    scoring: total('Runs'), supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(11, 15, 11),
  }),
  tableTennis: def({
    id: 'tableTennis', name: 'Table Tennis', icon: '🏓',
    description: 'Best-of-5 games to 11, singles, doubles and teams',
    participantType: 'mixed', eventTypes: pick([...RACKET_EVENTS, 'team_event']),
    scoring: TABLE_TENNIS, supportedFormats: ['single-elimination'], supportsTeamTie: true,
    defaultTeamSize: size(3, 6, 4),
  }),
  running: def({
    id: 'running', name: 'Running', icon: '🏃',
    description: 'Head-to-head races, individual or relay',
    participantType: 'mixed', eventTypes: pick(['individual', 'team_relay']),
    scoring: FREEFORM, supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(4, 6, 4),
  }),
  football: def({
    id: 'football', name: 'Football', icon: '⚽',
    description: 'Team knockout decided on goals',
    participantType: 'team', eventTypes: pick(['team_event']),
    scoring: total('Goals'), supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(11, 18, 11),
  }),
  basketball: def({
    id: 'basketball', name: 'Basketball', icon: '🏀',
    description: 'Team knockout decided on points',
    participantType: 'team', eventTypes: pick(['team_event']),
    scoring: total('Points'), supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(5, 12, 5),
  }),
  volleyball: def({
    id: 'volleyball', name: 'Volleyball', icon: '🏐',
    description: 'Best-of-5 sets, team knockout',
    participantType: 'team', eventTypes: pick(['team_event']),
    scoring: VOLLEYBALL, supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(6, 12, 6),
  }),
  kabaddi: def({
    id: 'kabaddi', name: 'Kabaddi', icon: '🤼',
    description: 'Team knockout decided on points',
    participantType: 'team', eventTypes: pick(['team_event']),
    scoring: total('Points'), supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(7, 12, 7),
  }),
  chess: def({
    id: 'chess', name: 'Chess', icon: '♟',
    description: 'Individual knockout, one decisive game per round',
    participantType: 'individual', eventTypes: pick(['individual']),
    scoring: total('Points'), supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(2, 6, 4),
  }),
  custom: def({
    id: 'custom', name: 'Custom', icon: '➕',
    description: 'Any other sport — score is a simple total',
    participantType: 'mixed', eventTypes: pick(['individual', 'team_event']),
    scoring: total('Score'), supportedFormats: ['single-elimination'], supportsTeamTie: false,
    defaultTeamSize: size(2, 15, 5),
  }),
};

export const SPORT_LIST: SportDefinition[] = Object.values(SPORTS);

export function getSport(id: SportId): SportDefinition {
  return SPORTS[id] ?? SPORTS.custom;
}

export function getEventType(sportId: SportId, key: string): EventTypeDef {
  const sport = getSport(sportId);
  return sport.eventTypes.find((e) => e.key === key) ?? EVENT_TYPES[key] ?? sport.eventTypes[0];
}

export function defaultTieFormat(): TieFormat {
  return {
    fixtures: ['mens_singles', 'womens_singles', 'mens_doubles', 'womens_doubles', 'mixed_doubles'].map(
      (category, i) => ({ id: `fx_default_${i + 1}`, category })
    ),
    requiredWins: 3,
    endEarly: true,
    playAllMatches: false,
  };
}
