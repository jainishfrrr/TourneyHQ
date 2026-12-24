import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, MapPin } from 'lucide-react';
import type { Tournament } from '@/types/tournament';
import { getSport } from '@/data/sports';
import { sportsGradient } from '@/data/sportTheme';
import { tournamentStats } from '@/services/tournamentService';
import { cloudStore } from '@/services/cloudStore';
import { Card, LiveDot, SportChip, StatusBadge } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';

/** A public-discovery card. "View tournament" opens the existing public
 *  tournament page at /tournament/:code — there is no second public
 *  tournament UI. The tournament's share code (not its internal id) comes
 *  from cloudStore, the same place AccessPanel/SharingPanel read it from. */
export function DiscoverTournamentCard({ tournament }: { tournament: Tournament }) {
  const s = tournamentStats(tournament);
  const code = cloudStore.getCode(tournament.id);

  return (
    <Card interactive className="h-full flex flex-col overflow-hidden">
      <div className="h-1.5" style={{ background: sportsGradient(tournament.sportIds) }} aria-hidden />
      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display font-semibold text-[16px] text-ink leading-snug">{tournament.name}</h3>
          <div className="shrink-0 flex flex-col items-end gap-1.5">
            <StatusBadge status={tournament.status} />
            {s.liveMatches > 0 && <LiveDot label={`${s.liveMatches} live`} />}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2.5 text-xs text-muted">
          {tournament.location && <span className="flex items-center gap-1"><MapPin size={12} /> {tournament.location}</span>}
          {tournament.startDate && <span className="flex items-center gap-1"><CalendarDays size={12} /> {tournament.startDate}{tournament.endDate ? ` – ${tournament.endDate}` : ''}</span>}
        </div>
        <div className="flex items-center gap-1.5 mt-3.5" aria-label="Sports">
          {tournament.sportIds.slice(0, 6).map((id) => <span key={id} title={getSport(id).name}><SportChip sportId={id} /></span>)}
        </div>
        <p className="text-xs text-muted mt-3">
          {s.sports} {s.sports === 1 ? 'sport' : 'sports'} · {s.events} {s.events === 1 ? 'event' : 'events'} · {s.participants} participants
        </p>
        <div className="flex-1 min-h-4" />
        <div className="mt-4">
          {code ? (
            <Link to={`/tournament/${code}`}><Button variant="secondary" className="w-full">View tournament <ArrowRight size={15} /></Button></Link>
          ) : (
            <Button variant="secondary" className="w-full" disabled>View tournament</Button>
          )}
        </div>
      </div>
    </Card>
  );
}
