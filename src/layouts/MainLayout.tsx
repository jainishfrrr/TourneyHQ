import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Cloud, HardDrive, Home, KeyRound, LayoutDashboard, Plus, Search, Settings, Trophy, X } from 'lucide-react';
import { useTournamentList } from '@/hooks/useTournaments';
import { getSport, SPORT_LIST } from '@/data/sports';
import { getParticipants } from '@/services/eventService';
import { storageService } from '@/services/storageService';
import { supabaseEnabled } from '@/services/supabaseClient';
import { useToast } from '@/hooks/useToast';
import { Button } from '@/components/ui/Button';
import { SportChip } from '@/components/ui/primitives';

interface Hit { label: string; sub: string; to: string }

export function MainLayout() {
  const { tournaments } = useTournamentList();
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const navigate = useNavigate();
  const { show } = useToast();

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => storageService.onSyncError((msg) => show(msg, 'error')), [show]);

  // ⌘K / Ctrl+K focuses search (opens the full-screen search on phones); Esc clears it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if ((window.matchMedia?.('(min-width: 768px)').matches ?? true)) searchRef.current?.focus(); else setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeSports = useMemo(() => {
    const ids = new Set(tournaments.flatMap((t) => t.events.map((e) => e.sportId)));
    return SPORT_LIST.filter((s) => ids.has(s.id));
  }, [tournaments]);

  const results = useMemo<Hit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: Hit[] = [];
    for (const t of tournaments) {
      if (t.name.toLowerCase().includes(q)) out.push({ label: t.name, sub: 'Tournament', to: `/tournaments/${t.id}` });
      for (const e of t.events) {
        const s = getSport(e.sportId);
        if (`${s.name} ${e.name}`.toLowerCase().includes(q)) out.push({ label: `${s.icon} ${s.name} · ${e.name}`, sub: `Event · ${t.name}`, to: `/tournaments/${t.id}/events/${e.id}` });
        for (const p of getParticipants(e)) {
          if (p.name.toLowerCase().includes(q)) out.push({ label: p.name, sub: `${p.type === 'team' ? 'Team' : p.type === 'pair' ? 'Pair' : 'Player'} · ${s.name} ${e.name} · ${t.name}`, to: `/tournaments/${t.id}/events/${e.id}/participants` });
        }
      }
    }
    return out.slice(0, 8);
  }, [query, tournaments]);

  const go = (to: string) => { navigate(to); setQuery(''); setSearchOpen(false); };

  const searchBox = (autoFocus = false) => (
    <div className="relative w-full">
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input ref={autoFocus ? undefined : searchRef} aria-label="Search" autoFocus={autoFocus} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); (e.target as HTMLInputElement).blur(); } }} placeholder="Search tournaments, events, players, teams…"
        className="w-full h-10 pl-9 pr-14 rounded-xl border border-border bg-canvas text-sm outline-none transition-shadow focus:bg-surface focus:shadow-ring focus:border-accent" />
      {!autoFocus && <kbd className="hidden md:flex absolute right-2.5 top-1/2 -translate-y-1/2 items-center gap-0.5 rounded-md border border-border bg-surface px-1.5 h-5 text-[10px] font-medium text-muted" aria-hidden>{typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-canvas">
      <aside className="hidden md:flex md:w-64 md:flex-col bg-surface border-r border-border shrink-0 sticky top-0 h-screen overflow-y-auto" style={{ paddingTop: 'var(--safe-top)' }}>
        <Link to="/" className="px-5 h-16 flex items-center gap-2.5 shrink-0">
          <div className="h-9 w-9 rounded-[10px] bg-gradient-to-br from-brand to-brand-deep text-white flex items-center justify-center shadow-card"><Trophy size={18} /></div>
          <span className="font-display font-semibold text-[16px] tracking-tight text-ink">TourneyHQ</span>
        </Link>
        <nav className="flex-1 px-3 flex flex-col gap-0.5" aria-label="Main">
          <SideLink to="/" icon={<LayoutDashboard size={17} />} label="Dashboard" end />
          <Group label="Tournaments" />
          <SideLink to="/tournaments" icon={<Trophy size={17} />} label="All tournaments" end />
          <SideLink to="/tournaments/new" icon={<Plus size={17} />} label="Create tournament" />
          {supabaseEnabled && <SideLink to="/join" icon={<KeyRound size={17} />} label="Access a tournament" />}
          {activeSports.length > 0 && <Group label="Sports" />}
          {activeSports.map((s) => <SideLink key={s.id} to={`/sports/${s.id}`} icon={<SportChip sportId={s.id} size="sm" />} label={s.name} />)}
          <Group label="System" />
          <SideLink to="/settings" icon={<Settings size={17} />} label="Settings" />
        </nav>
        <div className="p-3 shrink-0">
          <Link to="/settings" className="group rounded-xl border border-border bg-surface-2 p-3 flex items-center gap-2.5 hover:border-border-strong hover:bg-surface transition-colors">
            <span className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${supabaseEnabled ? 'bg-success-dim text-success' : 'bg-black/5 text-ink/60'}`}>
              {supabaseEnabled ? <Cloud size={16} /> : <HardDrive size={16} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-ink">{supabaseEnabled ? 'Cloud sync on' : 'This device only'}</span>
              <span className="block text-[11px] text-muted leading-snug mt-0.5">{supabaseEnabled ? 'Shared across devices in real time.' : 'Data stays in this browser. Configure Supabase to sync.'}</span>
            </span>
            <Settings size={14} className="text-muted group-hover:text-ink shrink-0" />
          </Link>
        </div>
      </aside>

      <header className="md:hidden bg-surface border-b border-border shrink-0 sticky top-0 z-30" style={{ paddingTop: 'var(--safe-top)' }}>
        <div className="flex items-center justify-between px-4 h-14">
          <Link to="/" className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-[9px] bg-gradient-to-br from-brand to-brand-deep text-white flex items-center justify-center"><Trophy size={16} /></div>
            <span className="font-display font-semibold text-[15px] text-ink">TourneyHQ</span>
          </Link>
          <button onClick={() => setSearchOpen(true)} className="h-9 w-9 rounded-lg flex items-center justify-center text-ink/70 hover:bg-black/5" aria-label="Open search"><Search size={18} /></button>
        </div>
      </header>

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="hidden md:flex items-center justify-between gap-4 px-8 h-16 border-b border-border bg-surface/90 backdrop-blur sticky top-0 z-20 shrink-0">
          <div className="relative w-full max-w-md">
            {searchBox()}
            {results.length > 0 && (
              <div className="absolute top-11 left-0 right-0 bg-surface border border-border rounded-xl shadow-pop overflow-hidden z-30 animate-fade-in">
                {results.map((r, i) => (
                  <button key={i} onClick={() => go(r.to)} className="w-full text-left px-3.5 py-2.5 hover:bg-canvas flex flex-col">
                    <span className="text-sm text-ink truncate">{r.label}</span><span className="text-xs text-muted truncate">{r.sub}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <Link to="/tournaments/new"><Button size="sm"><Plus size={15} /> New tournament</Button></Link>
        </div>
        <main className="flex-1 min-w-0 pb-24 md:pb-0 animate-fade-in"><Outlet /></main>
      </div>

      <nav aria-label="Primary" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur border-t border-border grid grid-cols-4" style={{ paddingBottom: 'var(--safe-bottom)' }}>
        <TabLink to="/" icon={<Home size={20} />} label="Home" end />
        <TabLink to="/tournaments" icon={<Trophy size={20} />} label="Tournaments" end />
        <TabLink to="/tournaments/new" icon={<Plus size={20} />} label="Create" />
        <TabLink to={supabaseEnabled ? '/join' : '/settings'} icon={supabaseEnabled ? <KeyRound size={20} /> : <Settings size={20} />} label={supabaseEnabled ? 'Access' : 'Settings'} />
      </nav>

      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-surface md:hidden flex flex-col" style={{ paddingTop: 'var(--safe-top)' }} role="dialog" aria-label="Search">
          <div className="flex items-center gap-2 px-4 h-14 border-b border-border">
            <div className="flex-1">{searchBox(true)}</div>
            <button onClick={() => { setSearchOpen(false); setQuery(''); }} aria-label="Close search" className="h-9 w-9 flex items-center justify-center"><X size={18} /></button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {query.trim() && results.length === 0 && <p className="px-4 py-8 text-sm text-muted text-center">No matches for “{query.trim()}”.</p>}
            {results.map((r, i) => (
              <button key={i} onClick={() => go(r.to)} className="w-full text-left px-4 py-3 border-b border-border/60 flex flex-col">
                <span className="text-sm text-ink">{r.label}</span><span className="text-xs text-muted">{r.sub}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Group({ label }: { label: string }) {
  return <p className="px-3 pt-5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted/80">{label}</p>;
}

function SideLink({ to, icon, label, end }: { to: string; icon: React.ReactNode; label: string; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) =>
      `relative flex items-center gap-2.5 px-3 h-9 rounded-lg text-sm font-medium transition-colors ${isActive ? 'bg-accent-dim/80 text-accent-ink' : 'text-ink/65 hover:text-ink hover:bg-black/[0.04]'}`}>
      {({ isActive }) => (<>{isActive && <span aria-hidden className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-accent" />}{icon}{label}</>)}
    </NavLink>
  );
}

function TabLink({ to, icon, label, end }: { to: string; icon: React.ReactNode; label: string; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) =>
      `relative flex flex-col items-center justify-center gap-0.5 h-14 text-[11px] font-medium transition-colors ${isActive ? 'text-accent' : 'text-muted'}`}>
      {({ isActive }) => (<>{isActive && <span aria-hidden className="absolute top-0 h-[3px] w-8 rounded-b-full bg-accent" />}{icon}{label}</>)}
    </NavLink>
  );
}
