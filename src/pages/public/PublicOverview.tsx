import { Link, useOutletContext } from 'react-router-dom';
import type { ReactNode } from 'react';
import { ArrowRight, CalendarClock, CheckCircle2, Layers, Radio, Trophy, Users } from 'lucide-react';
import type { PublicContext } from './PublicTournamentLayout';
import { getSport } from '@/data/sports';
import { sportTheme } from '@/data/sportTheme';
import { eventStats, getChampion } from '@/services/eventService';
import { tournamentStats } from '@/services/tournamentService';
import { Card, ProgressBar, SectionHeader, SportChip, StatCard } from '@/components/ui/primitives';

export function PublicOverview() {
  const { tournament, code } = useOutletContext<PublicContext>();
  const s = tournamentStats(tournament);
  const sports = [...new Set(tournament.events.map((e) => e.sportId))];
  const champions = tournament.events.map((e) => ({ e, c: getChampion(e) })).filter((x) => x.c);
  const tiles: { label: string; value: number; icon: ReactNode; tone?: 'success' }[] = [
    { label: 'Sports', value: s.sports, icon: <Layers size={15} /> },
    { label: 'Events', value: s.events, icon: <CalendarClock size={15} /> },
    { label: 'Participants', value: s.participants, icon: <Users size={15} /> },
    { label: 'Matches completed', value: s.completedMatches, icon: <CheckCircle2 size={15} />, tone: 'success' },
  ];

  return (
    <div className="flex flex-col gap-8">
      {s.liveMatches > 0 && (
        <Link to={`/tournament/${code}/live`} className="group flex items-center justify-between gap-3 rounded-card border border-live/30 bg-gradient-to-r from-live/[0.08] to-transparent px-5 py-4 hover:border-live/50 transition-colors">
          <span className="flex items-center gap-3 text-sm font-semibold text-live"><Radio size={18} className="animate-pulse" /> {s.liveMatches} {s.liveMatches === 1 ? 'match is' : 'matches are'} live right now</span>
          <span className="flex items-center gap-1 text-sm font-medium text-ink group-hover:translate-x-0.5 transition-transform">Watch live <ArrowRight size={15} /></span>
        </Link>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {tiles.map((t) => <StatCard key={t.label} icon={t.icon} label={t.label} value={t.value} tone={t.tone} />)}
      </div>

      {tournament.description && <p className="text-[15px] leading-relaxed text-ink/75 max-w-2xl -mt-2">{tournament.description}</p>}

      <section>
        <SectionHeader title="Sports" count={sports.length} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {sports.map((sid) => {
            const sport = getSport(sid);
            const evs = tournament.events.filter((e) => e.sportId === sid);
            const done = evs.reduce((n, e) => n + eventStats(e).completed, 0);
            const total = evs.reduce((n, e) => n + eventStats(e).total, 0);
            return (
              <Card key={sid} interactive className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <SportChip sportId={sid} size="lg" />
                    <div className="min-w-0"><h3 className="font-display font-semibold text-ink">{sport.name}</h3><p className="text-xs text-muted mt-0.5">{evs.length} {evs.length === 1 ? 'event' : 'events'}: {evs.map((e) => e.name).join(', ')}</p></div>
                  </div>
                  <Link to={`/tournament/${code}/draws`} className="text-sm font-medium hover:underline shrink-0" style={{ color: sportTheme(sid).ink }}>Draws</Link>
                </div>
                <div className="mt-4"><p className="text-xs text-muted mb-1.5">{done} / {total} matches completed</p><ProgressBar value={done} max={Math.max(total, 1)} /></div>
              </Card>
            );
          })}
        </div>
      </section>

      {champions.length > 0 && (
        <section>
          <SectionHeader title="Champions" count={champions.length} />
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {champions.map(({ e, c }) => (
              <li key={e.id} className="flex items-center gap-3 rounded-card border border-warning/25 bg-gradient-to-br from-warning-dim to-surface px-4 py-3.5">
                <span className="h-9 w-9 rounded-full bg-warning/15 text-warning flex items-center justify-center shrink-0"><Trophy size={17} /></span>
                <span className="min-w-0"><span className="block font-display font-semibold text-ink truncate">{c!.name}</span><span className="block text-xs text-muted truncate">{getSport(e.sportId).name} · {e.name}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
