import type { GameScore, MatchScore, ScoringConfig } from '@/types/score';

export interface Evaluation {
  winner: 'a' | 'b' | null;
  complete: boolean;
  errors: string[];
}

const isScore = (n: number) => Number.isInteger(n) && n >= 0;

/** Rule hint shown to organizers when a game score is rejected. */
export function gameRuleHint(cfg: ScoringConfig, index = 0): string {
  const pts = target(cfg, index);
  if (cfg.type === 'sets') return `a set is won at ${pts} games by ${cfg.winBy} (7-5 or 7-6 after 6-6)`;
  const cap = cfg.cap ? `, max ${cfg.cap}` : '';
  return `reach ${pts} and lead by ${cfg.winBy}${cap}`;
}

const target = (cfg: ScoringConfig, index: number) =>
  cfg.finalGamePoints && index === cfg.bestOf - 1 ? cfg.finalGamePoints : cfg.pointsToWin;

/** Is a completed game/set score legal under the scoring rules? */
export function isValidGame(cfg: ScoringConfig, g: GameScore, index = 0): boolean {
  if (!isScore(g.a) || !isScore(g.b) || g.a === g.b) return false;
  const hi = Math.max(g.a, g.b);
  const lo = Math.min(g.a, g.b);
  const pts = target(cfg, index);
  if (cfg.cap !== undefined) {
    if (hi > cfg.cap) return false;
    if (hi === cfg.cap) {
      return cfg.type === 'sets' ? lo === cfg.cap - 1 || lo === cfg.cap - 2 : lo === cfg.cap - 1;
    }
  }
  if (hi < pts) return false;
  if (hi === pts) return lo <= pts - cfg.winBy;
  return lo === hi - cfg.winBy;
}

/** Game → match winner. Validates every game and that nothing is played after the match is decided. */
export function evaluateMatch(cfg: ScoringConfig, games: GameScore[]): Evaluation {
  const errors: string[] = [];

  if (cfg.type === 'freeform') {
    return { winner: null, complete: false, errors: ['Select the winner.'] };
  }

  if (cfg.type === 'total') {
    if (games.length !== 1) return { winner: null, complete: false, errors: ['Enter the score for both sides.'] };
    const g = games[0];
    if (!isScore(g.a) || !isScore(g.b)) errors.push('Scores must be whole numbers (0 or more).');
    else if (g.a === g.b) errors.push('Scores are tied — a knockout match needs a winner.');
    if (errors.length) return { winner: null, complete: false, errors };
    return { winner: g.a > g.b ? 'a' : 'b', complete: true, errors };
  }

  const needed = Math.ceil(cfg.bestOf / 2);
  const unit = cfg.unitLabel;
  let a = 0;
  let b = 0;
  if (games.length > cfg.bestOf) errors.push(`At most ${cfg.bestOf} ${unit.toLowerCase()}s can be played.`);

  for (let i = 0; i < Math.min(games.length, cfg.bestOf); i++) {
    if (a === needed || b === needed) {
      errors.push(`The match was already decided before ${unit} ${i + 1}.`);
      break;
    }
    const g = games[i];
    if (!isValidGame(cfg, g, i)) {
      errors.push(`${unit} ${i + 1} (${g.a}-${g.b}) is not valid: ${gameRuleHint(cfg, i)}.`);
      continue;
    }
    if (g.a > g.b) a++;
    else b++;
  }

  const complete = a === needed || b === needed;
  if (!complete && errors.length === 0) {
    errors.push(games.length === 0 ? `Enter ${unit.toLowerCase()} scores.` : `A side needs ${needed} ${unit.toLowerCase()} wins.`);
  }
  return { winner: errors.length === 0 && complete ? (a > b ? 'a' : 'b') : null, complete, errors };
}

export function formatScore(score: MatchScore | null, cfg: ScoringConfig): string {
  if (!score) return '';
  if (score.summary && score.games.length === 0) return score.summary;
  if (score.games.length === 0) return '';
  if (cfg.type === 'total') return `${score.games[0].a} – ${score.games[0].b}`;
  return score.games.map((g) => `${g.a}-${g.b}`).join(', ');
}
