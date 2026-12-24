import { describe, expect, it } from 'vitest';
import { buildDemoTournament } from '../src/data/demoData';
import { localDateString, matchesAcross, relativeTime } from '../src/services/activityService';

describe('relativeTime', () => {
  const now = Date.parse('2026-06-10T12:00:00Z');
  it.each([
    ['2026-06-10T11:59:50Z', 'just now'],
    ['2026-06-10T11:30:00Z', '30m ago'],
    ['2026-06-10T07:00:00Z', '5h ago'],
    ['2026-06-07T12:00:00Z', '3d ago'],
  ])('%s → %s', (iso, label) => expect(relativeTime(iso, now)).toBe(label));
  it('never goes negative for future timestamps and tolerates bad input', () => {
    expect(relativeTime('2026-06-10T12:05:00Z', now)).toBe('just now');
    expect(relativeTime('not-a-date', now)).toBe('');
  });
});

describe('matchesAcross (real data only)', () => {
  it('returns only matches that are actually live, with real participant names', () => {
    const t = buildDemoTournament();
    const expectedLive = t.events.flatMap((e) => e.matches).filter((m) => m.status === 'live').length;
    const { live } = matchesAcross([t], localDateString());
    expect(live.length).toBe(expectedLive);
    for (const m of live) {
      expect(m.tournamentId).toBe(t.id);
      expect(m.side1).not.toBe('');
      expect(m.side2).not.toBe('');
    }
  });
  it('is empty for no tournaments and for a date nothing is scheduled', () => {
    expect(matchesAcross([], '2026-01-01')).toEqual({ live: [], today: [] });
    expect(matchesAcross([buildDemoTournament()], '1999-01-01').today).toEqual([]);
  });
  it('localDateString formats as YYYY-MM-DD', () => {
    expect(localDateString(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
