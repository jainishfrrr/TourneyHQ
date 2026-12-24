import type { SportId } from '@/types/sport';

/**
 * Presentation-only colour identity per sport. Kept out of the sport
 * *definitions* (src/data/sports.ts) on purpose: the engine and the sport
 * catalog stay untouched, and an unknown/future sport simply falls back to
 * the neutral theme below.
 */
export interface SportTheme { from: string; to: string; tint: string; ink: string }

const THEMES: Partial<Record<SportId, SportTheme>> = {
  badminton:  { from: '#10B981', to: '#0D9488', tint: '#E8F8F2', ink: '#047857' },
  tennis:     { from: '#A3C614', to: '#65A30D', tint: '#F3F8DF', ink: '#4D7C0F' },
  tableTennis:{ from: '#F97316', to: '#EA580C', tint: '#FEF0E3', ink: '#C2410C' },
  cricket:    { from: '#0EA5E9', to: '#2563EB', tint: '#E6F4FD', ink: '#0369A1' },
  football:   { from: '#22C55E', to: '#15803D', tint: '#E8F8EE', ink: '#15803D' },
  basketball: { from: '#F59E0B', to: '#D97706', tint: '#FDF3DC', ink: '#B45309' },
  volleyball: { from: '#EAB308', to: '#CA8A04', tint: '#FBF5D9', ink: '#A16207' },
  kabaddi:    { from: '#EF4444', to: '#B91C1C', tint: '#FDEBEB', ink: '#B91C1C' },
  chess:      { from: '#64748B', to: '#334155', tint: '#EEF1F5', ink: '#334155' },
  running:    { from: '#8B5CF6', to: '#6D28D9', tint: '#F1EBFD', ink: '#6D28D9' },
};

const NEUTRAL: SportTheme = { from: '#3B82F6', to: '#4338CA', tint: '#EAF1FF', ink: '#1E3A8A' };

export const sportTheme = (id: SportId | string): SportTheme => THEMES[id as SportId] ?? NEUTRAL;

/** A multi-sport gradient strip, e.g. for a tournament card header. */
export function sportsGradient(ids: (SportId | string)[]): string {
  const list = ids.length ? ids : ['custom'];
  const stops = list.slice(0, 4).map((id, i, a) => `${sportTheme(id).from} ${Math.round((i / Math.max(a.length - 1, 1)) * 100)}%`);
  return list.length === 1 ? `linear-gradient(135deg, ${sportTheme(list[0]).from}, ${sportTheme(list[0]).to})` : `linear-gradient(90deg, ${stops.join(', ')})`;
}
