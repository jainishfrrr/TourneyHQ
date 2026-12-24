import { useMemo, useState } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Link } from 'react-router-dom';
import { CalendarClock, CheckCircle2, Plus, Radio, Search, Trophy, X, KeyRound, Swords } from 'lucide-react';
import { useTournamentList } from '@/hooks/useTournaments';
import { usePublicDiscovery } from '@/hooks/usePublicDiscovery';
import { aggregateStats } from '@/services/tournamentService';
import { storageService } from '@/services/storageService';
import { buildDemoTournament } from '@/data/demoData';
import { TournamentCard } from '@/components/tournament/TournamentCard';
import { DiscoverTournamentCard } from '@/components/tournament/DiscoverTournamentCard';
import { EmptyState, LiveDot, PageHeader, SectionHeader, SkeletonCard, StatCard } from '@/components/ui/primitives';
import { localDateString, matchesAcross } from '@/services/activityService';
import type { DashboardMatch } from '@/services/activityService';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/hooks/useToast';
import { supabaseEnabled } from '@/services/supabaseClient';

export function Dashboard() {
  useDocumentTitle('Dashboard');
  const { tournaments, loading, refresh } = useTournamentList();
  const { show } = useToast();
  const s = aggregateStats(tournaments);
  const [query, setQuery] = useState('');
  const discovery = usePublicDiscovery(query);
  const { live, today } = useMemo(() => matchesAcross(tournaments, localDateString()), [tournaments]);

  const loadDemo = () => {
    try {
      storageService.seedDemoData(buildDemoTournament());
      refresh();
      show('Demo tournament loaded', 'success');
    } catch (err) {
      console.error(err);
      show('Could not build the demo tournament.', 'error');
    }
  };

  return (
    <div className="px-5 md:px-8 py-6 md:py-8 max-w-6xl mx-auto">
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        description="Run multi-sport tournaments — sports, events, draws and results in one place."
        actions={<>
          {supabaseEnabled && <Link to="/join" className="hidden sm:block"><Button variant="secondary" size="lg"><KeyRound size={16} /> Access</Button></Link>}
          <Link to="/tournaments/new" className="hidden sm:block"><Button size="lg"><Plus size={18} /> Create tournament</Button></Link>
        </>}
      />

      {supabaseEnabled && (
        <div className="relative mb-8">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tournaments by name or city…"
            aria-label="Search tournaments by name or city"
            className="w-full h-12 pl-11 pr-11 rounded-card border border-border bg-surface text-[15px] text-ink placeholder:text-muted/70 outline-none shadow-card transition-shadow focus:shadow-ring focus:border-accent"
          />
          {query && (
            <button
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
            >
              <X size={16} />
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        <StatCard icon={<Trophy size={15} />} label="Tournaments" value={s.tournaments} hint={`${s.events} events · ${s.sports} sports`} />
        <StatCard icon={<Radio size={15} />} label="Live matches" value={s.liveMatches} tone="live" hint={s.liveMatches ? 'In progress right now' : 'Nothing live'} />
        <StatCard icon={<CalendarClock size={15} />} label="Upcoming matches" value={s.upcomingMatches} hint="Ready to be played" />
        <StatCard icon={<CheckCircle2 size={15} />} label="Completed matches" value={s.completedMatches} tone="success" hint={`of ${s.matches} total`} />
      </div>
      <p className="text-xs text-muted mb-9 tabular">
        {s.participants} participants · {s.teams} teams · {s.completedEvents} completed {s.completedEvents === 1 ? 'event' : 'events'}
      </p>

      {!query && (live.length > 0 || today.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
          {live.length > 0 && <MatchPanel title="Live now" accent matches={live} />}
          {today.length > 0 && <MatchPanel title="Scheduled today" matches={today} />}
        </div>
      )}

      {!query && (
        <>
          <SectionHeader title="My tournaments" action={tournaments.length > 0 ? <Link to="/tournaments" className="text-accent font-medium hover:underline">View all</Link> : undefined} />

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</div>
          ) : tournaments.length === 0 ? (
            <div className="bg-surface border border-border rounded-card">
              <EmptyState icon={<Trophy size={40} strokeWidth={1.5} />} title="No tournaments yet"
                description="Create your first tournament, add sports and events, and start managing matches effortlessly."
                action={<div className="flex flex-wrap items-center gap-2 justify-center">
                  <Link to="/tournaments/new"><Button><Plus size={16} /> Create tournament</Button></Link>
                  {supabaseEnabled ? (
                    <Link to="/join"><Button variant="secondary"><KeyRound size={15} /> Access a tournament</Button></Link>
                  ) : (
                    <Button variant="secondary" onClick={loadDemo}>Load demo tournament</Button>
                  )}
                </div>} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{tournaments.slice(0, 6).map((t) => <TournamentCard key={t.id} tournament={t} />)}</div>
              {!supabaseEnabled && (
                <div className="mt-5 flex items-center justify-between gap-3 rounded-card border border-dashed border-border-strong bg-surface-2 px-4 py-3">
                  <p className="text-xs text-muted">Want to explore with sample data? It adds a fully populated demo tournament to this device.</p>
                  <Button variant="secondary" size="sm" onClick={loadDemo}>Load demo tournament</Button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {supabaseEnabled && (
        <div className="mt-10">
          <SectionHeader title={query ? 'Search results' : 'Discover tournaments'} description={query ? undefined : 'Public tournaments anyone can follow — search by name or city.'} />

          {discovery.error ? (
            <div className="bg-surface border border-border rounded-card">
              <EmptyState title="Couldn't load tournaments" description={discovery.error} action={<Button variant="secondary" onClick={discovery.retry}>Try again</Button>} />
            </div>
          ) : discovery.loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</div>
          ) : discovery.tournaments.length === 0 ? (
            <div className="bg-surface border border-border rounded-card">
              <EmptyState icon={<Search size={36} strokeWidth={1.5} />} title="No tournaments found"
                description={query ? `Nothing public matches "${query.trim()}". Try a different name or city.` : 'No public tournaments have been listed yet.'} />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {discovery.tournaments.map((t) => <DiscoverTournamentCard key={t.id} tournament={t} />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MatchPanel({ title, matches, accent = false }: { title: string; matches: DashboardMatch[]; accent?: boolean }) {
  return (
    <section className="bg-surface border border-border rounded-card shadow-card overflow-hidden" aria-label={title}>
      <header className={`flex items-center justify-between px-4 h-12 border-b ${accent ? 'border-live/20 bg-live/[0.04]' : 'border-border bg-surface-2'}`}>
        <h2 className="font-display text-sm font-semibold text-ink flex items-center gap-2"><Swords size={14} className="text-muted" /> {title}</h2>
        {accent ? <LiveDot label={`${matches.length} live`} /> : <span className="text-xs text-muted tabular">{matches.length}</span>}
      </header>
      <ul className="divide-y divide-border-soft">
        {matches.slice(0, 5).map((m) => (
          <li key={m.key}>
            <Link to={`/tournaments/${m.tournamentId}/events/${m.eventId}/matches`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-canvas transition-colors">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink truncate">{m.side1} <span className="text-muted font-normal">vs</span> {m.side2}</p>
                <p className="text-xs text-muted truncate mt-0.5">{m.eventLabel} · {m.tournamentName}</p>
              </div>
              <span className="text-xs text-muted shrink-0 text-right tabular">{m.when}{m.court ? <><br />{m.court}</> : null}</span>
            </Link>
          </li>
        ))}
      </ul>
      {matches.length > 5 && <p className="px-4 py-2 text-xs text-muted border-t border-border-soft">+{matches.length - 5} more</p>}
    </section>
  );
}
