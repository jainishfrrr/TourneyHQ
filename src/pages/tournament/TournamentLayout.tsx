import type { PersistOptions } from '@/services/cloudStore';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, MapPin } from 'lucide-react';
import { useTournament } from '@/hooks/useTournaments';
import type { Tournament } from '@/types/tournament';
import type { SportEvent } from '@/types/event';
import { tournamentStats } from '@/services/tournamentService';
import { supabaseEnabled } from '@/services/supabaseClient';
import { useRole } from '@/hooks/useRole';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Tabs } from '@/components/ui/Tabs';
import { Badge, EmptyState, LiveDot, ProgressBar, StatusBadge } from '@/components/ui/primitives';
import { sportsGradient } from '@/data/sportTheme';
import { Button } from '@/components/ui/Button';

export interface TournamentContext {
  tournament: Tournament;
  update: (t: Tournament) => void;
  updateEvent: (e: SportEvent, opts?: PersistOptions) => void;
}

const TABS = ['', 'events', 'participants', 'draws', 'matches', 'results', 'settings'] as const;
type Tab = (typeof TABS)[number];
const LABELS: Record<Tab, string> = { '': 'Overview', events: 'Sports & Events', participants: 'Participants', draws: 'Draws', matches: 'Matches', results: 'Results', settings: 'Settings' };

export function TournamentLayout() {
  const { id } = useParams<{ id: string }>();
  const { tournament, loading, update, updateEvent } = useTournament(id);
  useDocumentTitle(tournament?.name);
  const role = useRole(id);
  const navigate = useNavigate();
  const loc = useLocation();

  if (loading) return <div className="px-8 py-10 text-sm text-muted">Loading tournament…</div>;
  if (!tournament) {
    return <div className="px-8 py-16"><EmptyState title="Tournament not found" description="It may have been deleted." action={<Link to="/tournaments"><Button variant="secondary">Back to tournaments</Button></Link>} /></div>;
  }

  const s = tournamentStats(tournament);
  const seg = (loc.pathname.split('/')[3] ?? '') as Tab;
  const visibleTabs: Tab[] = role.role === 'viewer' ? TABS.filter((t) => t !== 'settings') : [...TABS];

  const pct = s.matches ? Math.round((s.completedMatches / s.matches) * 100) : 0;

  return (
    <div>
      <div className="bg-surface border-b border-border">
        <div className="h-1" style={{ background: sportsGradient(tournament.sportIds) }} aria-hidden />
        <div className="px-5 md:px-8 pt-5 max-w-6xl mx-auto">
          <Breadcrumbs items={[{ label: 'Tournaments', to: '/tournaments' }, { label: tournament.name }]} />
          <div className="flex flex-wrap items-start justify-between gap-4 mt-3 mb-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl md:text-[28px] font-semibold text-ink leading-tight">{tournament.name}</h1>
                <StatusBadge status={tournament.status} />
                {s.liveMatches > 0 && <LiveDot label={`${s.liveMatches} live`} />}
                {supabaseEnabled && !role.loading && role.role === 'viewer' && <Badge>Read-only</Badge>}
                {supabaseEnabled && !role.loading && role.role === 'operator' && <Badge tone="accent">Operator access</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2.5 text-[13px] text-muted">
                {tournament.location && <span className="flex items-center gap-1.5"><MapPin size={13} /> {tournament.location}</span>}
                {tournament.startDate && <span className="flex items-center gap-1.5"><CalendarDays size={13} /> {tournament.startDate}{tournament.endDate ? ` – ${tournament.endDate}` : ''}</span>}
                <span>{s.sports} sports · {s.events} events · {s.participants} participants · {s.completedMatches}/{s.matches} matches</span>
              </div>
            </div>
            <div className="w-full sm:w-52 shrink-0" aria-label="Tournament progress">
              <div className="flex items-baseline justify-between text-xs text-muted mb-1.5"><span>Progress</span><span className="tabular font-semibold text-ink">{pct}%</span></div>
              <ProgressBar value={s.completedMatches} max={Math.max(s.matches, 1)} />
            </div>
          </div>
          <Tabs<Tab> active={visibleTabs.includes(seg) ? seg : ''} onChange={(t) => navigate(`/tournaments/${tournament.id}${t ? `/${t}` : ''}`)}
            tabs={visibleTabs.map((t) => ({ key: t, label: LABELS[t] }))} />
        </div>
      </div>
      <div className="px-5 md:px-8 py-6 max-w-6xl mx-auto">
        {supabaseEnabled && role.error && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-card border border-warning/40 bg-warning-dim px-4 py-3 text-sm text-ink">
            <span>Could not verify your access, so this tournament is shown read-only for now. {role.error}</span>
            <Button variant="secondary" size="sm" onClick={role.refresh}>Retry</Button>
          </div>
        )}
        <Outlet context={{ tournament, update, updateEvent } satisfies TournamentContext} />
      </div>
    </div>
  );
}
