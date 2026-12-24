import { Link } from 'react-router-dom';
import { CalendarDays, MapPin } from 'lucide-react';
import type { Tournament } from '@/types/tournament';
import { getSport } from '@/data/sports';
import { sportsGradient } from '@/data/sportTheme';
import { tournamentStats } from '@/services/tournamentService';
import { relativeTime } from '@/services/activityService';
import { Card, LiveDot, ProgressBar, SportChip, StatusBadge } from '@/components/ui/primitives';

/** Gradient identity strip + sport chips: every tournament is recognisable at a glance. */
export function TournamentCard({ tournament }: { tournament: Tournament }) {
  const s = tournamentStats(tournament);
  const pct = s.matches ? Math.round((s.completedMatches / s.matches) * 100) : 0;
  return (
    <Link to={`/tournaments/${tournament.id}`} className="block h-full group focus-visible:outline-none">
      <Card interactive className="h-full flex flex-col overflow-hidden">
        <div className="h-1.5" style={{ background: sportsGradient(tournament.sportIds) }} aria-hidden />
        <div className="p-5 flex-1 flex flex-col">
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-display font-semibold text-[16px] text-ink leading-snug group-hover:text-accent-ink transition-colors">{tournament.name}</h3>
            <div className="shrink-0 flex flex-col items-end gap-1.5">
              <StatusBadge status={tournament.status} />
              {s.liveMatches > 0 && <LiveDot label={`${s.liveMatches} live`} />}
            </div>
          </div>
          {(tournament.location || tournament.startDate) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2.5 text-xs text-muted">
              {tournament.location && <span className="flex items-center gap-1"><MapPin size={12} /> {tournament.location}</span>}
              {tournament.startDate && <span className="flex items-center gap-1"><CalendarDays size={12} /> {tournament.startDate}{tournament.endDate ? ` – ${tournament.endDate}` : ''}</span>}
            </div>
          )}
          <div className="flex items-center gap-1.5 mt-3.5" aria-label="Sports">
            {tournament.sportIds.slice(0, 6).map((id) => <span key={id} title={getSport(id).name}><SportChip sportId={id} /></span>)}
          </div>
          <p className="text-xs text-muted mt-3">
            {s.sports} {s.sports === 1 ? 'sport' : 'sports'} · {s.events} {s.events === 1 ? 'event' : 'events'} · {s.participants} participants
          </p>
          <div className="flex-1 min-h-4" />
          <div className="flex items-center justify-between text-xs text-muted mb-1.5 mt-3">
            <span>{s.completedMatches} / {s.matches} matches completed</span>
            <span className="tabular font-medium text-ink/70">{pct}%</span>
          </div>
          <ProgressBar value={s.completedMatches} max={Math.max(s.matches, 1)} />
          {tournament.updatedAt && <p className="text-[11px] text-muted mt-3">Updated {relativeTime(tournament.updatedAt)}</p>}
        </div>
      </Card>
    </Link>
  );
}
