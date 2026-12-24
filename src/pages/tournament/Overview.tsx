import { useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import type { ReactNode } from 'react';
import { CalendarClock, CheckCircle2, Layers, Radio, Swords, Trophy, Users } from 'lucide-react';
import type { TournamentContext } from './TournamentLayout';
import { getSport } from '@/data/sports';
import { eventStats, entryNameMap, getChampion } from '@/services/eventService';
import { tournamentStats } from '@/services/tournamentService';
import { liveNextToday } from '@/utils/scheduling';
import { useRole } from '@/hooks/useRole';
import { Card, ProgressBar, SectionHeader, SportChip, StatCard } from '@/components/ui/primitives';
import { sportTheme } from '@/data/sportTheme';
import { Button } from '@/components/ui/Button';
import { MatchCard } from '@/components/match/MatchCard';
import { MatchModal } from '@/components/match/MatchModal';

export function Overview() {
  const { tournament, updateEvent } = useOutletContext<TournamentContext>();
  const navigate = useNavigate();
  const role = useRole(tournament.id);
  const [open, setOpen] = useState<{ eventId: string; matchId: string } | null>(null);
  const s = tournamentStats(tournament);
  const sports = [...new Set(tournament.events.map((e) => e.sportId))];
  const champions = tournament.events.map((e) => ({ e, c: getChampion(e) })).filter((x) => x.c);
  const todayStr = new Date().toISOString().slice(0, 10);
  const { live, today, next } = liveNextToday(tournament, todayStr);

  const openEvent = open ? tournament.events.find((e) => e.id === open.eventId) : undefined;

  const tiles: { label: string; value: number; icon: ReactNode; tone?: 'live' | 'success' }[] = [
    { label: 'Sports', value: s.sports, icon: <Layers size={15} /> },
    { label: 'Events', value: s.events, icon: <Swords size={15} /> },
    { label: 'Participants', value: s.participants, icon: <Users size={15} /> },
    { label: 'Matches completed', value: s.completedMatches, icon: <CheckCircle2 size={15} />, tone: 'success' },
    { label: 'Live now', value: s.liveMatches, icon: <Radio size={15} />, tone: s.liveMatches > 0 ? 'live' : undefined },
    { label: 'Upcoming', value: s.upcomingMatches, icon: <CalendarClock size={15} /> },
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {tiles.map((t) => <StatCard key={t.label} icon={t.icon} label={t.label} value={t.value} tone={t.tone} />)}
      </div>

      {tournament.description && <p className="text-sm text-muted max-w-2xl -mt-3">{tournament.description}</p>}

      {live.length > 0 && (
        <Card className="p-5 border-live/30 bg-gradient-to-b from-live/[0.04] to-transparent">
          <p className="text-sm font-semibold text-live mb-3.5 flex items-center gap-1.5">
            <Radio size={15} className="animate-pulse" /> Live now
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {live.map(({ event, match, label }) => (
              <div key={match.id}>
                <p className="text-xs font-medium text-muted mb-1.5">{label}</p>
                <MatchCard match={match} event={event} names={entryNameMap(event)} onClick={() => setOpen({ eventId: event.id, matchId: match.id })} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {today.length > 0 && (
        <Card className="p-5">
          <SectionHeader title="Today&rsquo;s schedule" count={today.length} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {today.map(({ event, match, label }) => (
              <div key={match.id}>
                <p className="text-xs font-medium text-muted mb-1.5">{label}</p>
                <MatchCard match={match} event={event} names={entryNameMap(event)} onClick={() => setOpen({ eventId: event.id, matchId: match.id })} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {next.length > 0 && (
        <Card className="p-5">
          <SectionHeader title="Next up" count={next.length} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {next.slice(0, 6).map(({ event, match, label }) => (
              <div key={match.id}>
                <p className="text-xs font-medium text-muted mb-1.5">{label}</p>
                <MatchCard match={match} event={event} names={entryNameMap(event)} onClick={() => setOpen({ eventId: event.id, matchId: match.id })} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {tournament.events.length === 0 ? (
        <Card className="p-6 text-center"><p className="text-sm text-muted mb-3">This tournament has no events yet.</p><Button onClick={() => navigate('events')}>Add an event</Button></Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {sports.map((sid) => {
            const sport = getSport(sid);
            const evs = tournament.events.filter((e) => e.sportId === sid);
            const done = evs.reduce((n, e) => n + eventStats(e).completed, 0);
            const total = evs.reduce((n, e) => n + eventStats(e).total, 0);
            const th = sportTheme(sid);
            return (
              <Card key={sid} interactive className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <SportChip sportId={sid} size="lg" />
                    <div className="min-w-0"><h3 className="font-display font-semibold text-ink">{sport.name}</h3><p className="text-xs text-muted mt-0.5">{evs.length} {evs.length === 1 ? 'event' : 'events'}: {evs.map((e) => e.name).join(', ')}</p></div>
                  </div>
                  <Link to={`/tournaments/${tournament.id}/events?sport=${sid}`} className="text-sm font-medium hover:underline shrink-0" style={{ color: th.ink }}>View</Link>
                </div>
                <div className="mt-4"><p className="text-xs text-muted mb-1.5">{done} / {total} matches completed</p><ProgressBar value={done} max={Math.max(total, 1)} /></div>
              </Card>
            );
          })}
        </div>
      )}

      {champions.length > 0 && (
        <Card className="p-5">
          <SectionHeader title="Champions" count={champions.length} />
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {champions.map(({ e, c }) => (
              <li key={e.id} className="flex items-center gap-2.5 text-sm rounded-lg bg-warning-dim/60 px-3 py-2"><Trophy size={15} className="text-warning shrink-0" /><span className="font-medium text-ink truncate">{c!.name}</span><span className="text-xs text-muted truncate">{getSport(e.sportId).name} · {e.name}</span></li>
            ))}
          </ul>
        </Card>
      )}

      {openEvent && (
        <MatchModal
          open={!!open}
          onClose={() => setOpen(null)}
          event={openEvent}
          matchId={open?.matchId ?? null}
          tournamentName={tournament.name}
          tournament={tournament}
          onChange={updateEvent}
          readOnly={!role.canOperate}
          isOwner={role.isOwner}
        />
      )}
    </div>
  );
}
