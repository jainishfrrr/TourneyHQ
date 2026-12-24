import { useMemo, useState } from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Link } from 'react-router-dom';
import { Plus, Trophy } from 'lucide-react';
import { useTournamentList } from '@/hooks/useTournaments';
import { TournamentCard } from '@/components/tournament/TournamentCard';
import { EmptyState, FilterBar, PageHeader, Select, SkeletonCard } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { SPORT_LIST } from '@/data/sports';
import type { SportId } from '@/types/sport';
import type { TournamentStatus } from '@/types/tournament';

export function Tournaments() {
  useDocumentTitle('Tournaments');
  const { tournaments, loading } = useTournamentList();
  const [sport, setSport] = useState<SportId | 'all'>('all');
  const [status, setStatus] = useState<TournamentStatus | 'all'>('all');
  const filtered = useMemo(() => tournaments.filter((t) =>
    (sport === 'all' || t.sportIds.includes(sport)) && (status === 'all' || t.status === status)), [tournaments, sport, status]);

  return (
    <div className="px-5 md:px-8 py-6 md:py-8 max-w-6xl mx-auto">
      <PageHeader title="Tournaments" description={`${tournaments.length} total`}
        actions={<Link to="/tournaments/new"><Button><Plus size={16} /> Create tournament</Button></Link>} />
      <FilterBar>
        <Select aria-label="Filter by sport" value={sport} onChange={(e) => setSport(e.target.value as SportId | 'all')}>
          <option value="all">All sports</option>
          {SPORT_LIST.map((s) => <option key={s.id} value={s.id}>{s.icon} {s.name}</option>)}
        </Select>
        <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as TournamentStatus | 'all')}>
          <option value="all">All status</option><option value="draft">Draft</option><option value="active">Active</option><option value="completed">Completed</option>
        </Select>
      </FilterBar>
      {loading ? <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</div>
        : filtered.length === 0 ? (
          <div className="bg-surface border border-border rounded-card">
            <EmptyState icon={<Trophy size={40} strokeWidth={1.5} />} title={tournaments.length ? 'No tournaments match these filters' : 'No tournaments yet'}
              description={tournaments.length ? 'Try a different sport or status.' : 'Create your first tournament to get started.'}
              action={!tournaments.length ? <Link to="/tournaments/new"><Button>Create tournament</Button></Link> : undefined} />
          </div>
        ) : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{filtered.map((t) => <TournamentCard key={t.id} tournament={t} />)}</div>}
    </div>
  );
}
