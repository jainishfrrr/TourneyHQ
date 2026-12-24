import type { ReactNode } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { CalendarDays, MapPin, Share2, Trophy } from 'lucide-react';
import { NavLink, Outlet, useParams } from 'react-router-dom';
import { usePublicTournament } from '@/hooks/usePublicTournament';
import { supabaseEnabled } from '@/services/supabaseClient';
import { tournamentStats } from '@/services/tournamentService';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/hooks/useToast';
import { EmptyState, LiveDot, SportChip } from '@/components/ui/primitives';
import { sportTheme } from '@/data/sportTheme';
import { getSport } from '@/data/sports';
import type { Tournament } from '@/types/tournament';

export interface PublicContext {
  tournament: Tournament;
  code: string;
}

/** Minimal chrome for a public page — no owner/operator sidebar, no admin nav. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <div className="bg-surface border-b border-border">
        <div className="px-5 md:px-8 h-14 max-w-5xl mx-auto flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-[9px] bg-gradient-to-br from-brand to-brand-deep text-white flex items-center justify-center"><Trophy size={16} /></div>
          <span className="font-display font-semibold text-ink tracking-tight">TourneyHQ</span>
          <span className="ml-auto text-xs text-muted hidden sm:block">Live scores &amp; draws</span>
        </div>
      </div>
      <div className="flex-1 w-full">{children}</div>
      <footer className="py-6 text-center text-xs text-muted">Live scores &amp; draws powered by TourneyHQ</footer>
    </div>
  );
}

const TABS = [
  { to: '', label: 'Overview' },
  { to: 'schedule', label: 'Schedule' },
  { to: 'live', label: 'Live' },
  { to: 'draws', label: 'Draws' },
  { to: 'results', label: 'Results' },
];

export function PublicTournamentLayout() {
  const { code } = useParams<{ code: string }>();
  const { tournament, loading, error } = usePublicTournament(code);
  useDocumentTitle(tournament?.name);

  if (!supabaseEnabled) {
    return (
      <PublicShell>
        <div className="px-5 py-16"><EmptyState title="Public sharing is not available" description="This deployment is running without cloud sync configured, so there is nothing to show publicly." /></div>
      </PublicShell>
    );
  }

  if (loading) {
    return <PublicShell><div className="px-5 py-16 text-center text-sm text-muted">Loading tournament…</div></PublicShell>;
  }

  if (error || !tournament) {
    return (
      <PublicShell>
        <div className="px-5 py-16"><EmptyState title="Tournament not found" description={error ?? "This code doesn't match any tournament."} /></div>
      </PublicShell>
    );
  }

  const s = tournamentStats(tournament);

  return (
    <PublicShell>
      <PublicHeader tournament={tournament} code={code ?? ''} stats={s} />
      <div className="px-5 md:px-8 py-6 max-w-5xl mx-auto">
        <Outlet context={{ tournament, code: code ?? '' } satisfies PublicContext} />
      </div>
    </PublicShell>
  );
}

function PublicHeader({ tournament, code, stats }: { tournament: Tournament; code: string; stats: ReturnType<typeof tournamentStats> }) {
  const { show } = useToast();
  const share = async () => {
    const url = `${window.location.origin}/tournament/${code}`;
    if (navigator.share) {
      try { await navigator.share({ title: tournament.name, text: `Follow ${tournament.name} live`, url }); return; } catch { /* cancelled — fall back to copy */ }
    }
    try { await navigator.clipboard.writeText(url); show('Link copied', 'success'); } catch { show(`Copy this link: ${url}`, 'info'); }
  };
  return (
    <>
      <div className="relative overflow-hidden bg-ink text-white">
        {/* Soft colour glows taken from the tournament's own sports: each event gets a recognisable identity. */}
        <div aria-hidden className="absolute inset-0 opacity-90" style={{ background: `radial-gradient(60% 120% at 0% 0%, ${sportTheme(tournament.sportIds[0] ?? 'custom').from}33, transparent 60%), radial-gradient(50% 110% at 100% 100%, ${sportTheme(tournament.sportIds[1] ?? tournament.sportIds[0] ?? 'custom').from}2e, transparent 60%), linear-gradient(135deg, #0B1220, #111A33 60%, #172554)` }} />
        <div aria-hidden className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
        <div className="relative px-5 md:px-8 py-8 md:py-12 max-w-5xl mx-auto">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                {tournament.status === 'active' && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden />In progress</span>}
                {tournament.status === 'completed' && <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider">Completed</span>}
                {stats.liveMatches > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-live px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider"><span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" aria-hidden />{stats.liveMatches} live now</span>}
              </div>
              <h1 className="font-display text-3xl md:text-[44px] leading-[1.08] font-semibold tracking-tight">{tournament.name}</h1>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mt-4 text-sm text-white/75">
                {tournament.location && <span className="flex items-center gap-1.5"><MapPin size={14} /> {tournament.location}</span>}
                {tournament.startDate && <span className="flex items-center gap-1.5"><CalendarDays size={14} /> {tournament.startDate}{tournament.endDate ? ` – ${tournament.endDate}` : ''}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-4">
                {tournament.sportIds.map((id) => <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 pl-1 pr-3 py-1 text-xs font-medium"><SportChip sportId={id} size="sm" />{getSport(id).name}</span>)}
              </div>
              <p className="mt-4 text-xs text-white/55 tabular">{stats.sports} sports · {stats.events} events · {stats.participants} participants</p>
            </div>
            <Button variant="secondary" size="sm" onClick={share} aria-label="Share this tournament"><Share2 size={14} /> Share</Button>
          </div>
        </div>
      </div>
      <div className="sticky top-0 z-20 bg-surface/95 backdrop-blur border-b border-border">
        <nav aria-label="Tournament sections" className="px-3 md:px-8 max-w-5xl mx-auto flex items-center gap-1 overflow-x-auto no-scrollbar">
          {TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === ''}
              className={({ isActive }) =>
                `relative px-3.5 py-3.5 text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 ${isActive ? 'text-ink' : 'text-muted hover:text-ink'}`
              }
            >
              {({ isActive }) => (
                <>
                  {t.label}
                  {t.to === 'live' && stats.liveMatches > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-live/10 text-live px-1.5 py-0.5 text-[11px] font-semibold tabular">
                      <span className="h-1.5 w-1.5 rounded-full bg-live animate-pulse" aria-hidden />{stats.liveMatches}
                      <span className="sr-only"> matches in progress</span>
                    </span>
                  )}
                  {isActive && <span className="absolute left-0 right-0 -bottom-px h-[2px] bg-accent rounded-full" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </>
  );
}
