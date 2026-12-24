import type { PersistOptions } from '@/services/cloudStore';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useTournament } from '@/hooks/useTournaments';
import { getSport } from '@/data/sports';
import type { SportEvent } from '@/types/event';
import type { Tournament } from '@/types/tournament';
import { eventStats, getParticipants, participantNoun } from '@/services/eventService';
import { eventStatusBadge } from '@/components/event/EventCard';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Tabs } from '@/components/ui/Tabs';
import { EmptyState, ProgressBar, SportChip } from '@/components/ui/primitives';
import { sportsGradient } from '@/data/sportTheme';
import { Button } from '@/components/ui/Button';
import { useRole } from '@/hooks/useRole';
import type { RoleInfo } from '@/hooks/useRole';

export interface EventContext {
  tournament: Tournament;
  event: SportEvent;
  updateEvent: (e: SportEvent, opts?: PersistOptions) => void;
  deleteEvent: () => void;
  role: RoleInfo;
}

const TABS = ['', 'draw', 'matches', 'participants', 'results'] as const;
type Tab = (typeof TABS)[number];

export function EventLayout() {
  const { id, eventId } = useParams<{ id: string; eventId: string }>();
  const { tournament, loading, update, updateEvent } = useTournament(id);
  useDocumentTitle(tournament && tournament.events.find((e) => e.id === eventId)?.name);
  const role = useRole(id);
  const navigate = useNavigate();
  const loc = useLocation();

  if (loading) return <div className="px-8 py-10 text-sm text-muted">Loading event…</div>;
  const event = tournament?.events.find((e) => e.id === eventId);
  if (!tournament || !event) {
    return (
      <div className="px-8 py-16">
        <EmptyState title="Event not found" description="It may have been deleted." action={<Link to={id ? `/tournaments/${id}` : '/tournaments'}><Button variant="secondary">Back</Button></Link>} />
      </div>
    );
  }

  const sport = getSport(event.sportId);
  const base = `/tournaments/${tournament.id}/events/${event.id}`;
  const active = (loc.pathname.replace(base, '').split('/')[1] ?? '') as Tab;
  const stats = eventStats(event);
  const count = getParticipants(event).length;

  const deleteEvent = () => {
    update({ ...tournament, events: tournament.events.filter((e) => e.id !== event.id) });
    navigate(`/tournaments/${tournament.id}/events`);
  };

  return (
    <div>
      <div className="bg-surface border-b border-border">
        <div className="h-1" style={{ background: sportsGradient([event.sportId]) }} aria-hidden />
        <div className="px-5 md:px-8 pt-4 max-w-6xl mx-auto">
          <Link to={`/tournaments/${tournament.id}`} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink mb-2 -ml-0.5"><ArrowLeft size={13} /> Back to tournament</Link>
          <Breadcrumbs items={[
            { label: 'Tournaments', to: '/tournaments' },
            { label: tournament.name, to: `/tournaments/${tournament.id}` },
            { label: sport.name, to: `/tournaments/${tournament.id}/events?sport=${sport.id}` },
            { label: event.name },
          ]} />
          <div className="flex flex-wrap items-start justify-between gap-3 mt-3 mb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <SportChip sportId={event.sportId} size="lg" />
                <h1 className="font-display text-xl md:text-[26px] font-semibold text-ink">{sport.name} · {event.name}</h1>
                {eventStatusBadge(event)}
              </div>
              <p className="text-xs text-muted mt-1.5">{count} {participantNoun(event, count !== 1)} · Single elimination{event.draw?.status === 'locked' ? ' · 🔒 Draw locked' : ''}</p>
            </div>
            {event.matches.length > 0 && (
              <div className="w-56">
                <p className="text-xs text-muted mb-1.5 text-right tabular">Progress · {stats.completed} / {stats.total} matches completed</p>
                <ProgressBar value={stats.completed} max={Math.max(stats.total, 1)} />
              </div>
            )}
          </div>
          <Tabs<Tab> active={TABS.includes(active) ? active : ''} onChange={(t) => navigate(t ? `${base}/${t}` : base)}
            tabs={[{ key: '', label: 'Overview' }, { key: 'draw', label: 'Draw' }, { key: 'matches', label: 'Matches' }, { key: 'participants', label: 'Participants' }, { key: 'results', label: 'Results' }]} />
        </div>
      </div>
      <div className="px-5 md:px-8 py-6 max-w-6xl mx-auto">
        <Outlet context={{ tournament, event, updateEvent, deleteEvent, role } satisfies EventContext} />
      </div>
    </div>
  );
}
