import { useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Medal, Trophy } from 'lucide-react';
import type { EventContext } from './EventLayout';
import { entryNameMap, getChampion } from '@/services/eventService';
import { finalMatch } from '@/utils/bracketGenerator';
import { formatScore } from '@/services/scoringService';
import { Badge, Card, EmptyState, Monogram, SectionHeader } from '@/components/ui/primitives';

export function EventResults() {
  const { event } = useOutletContext<EventContext>();
  const names = useMemo(() => entryNameMap(event), [event]);
  const champion = getChampion(event);
  const final = finalMatch(event.matches);
  const runnerUp = final?.status === 'completed' && final.winnerId ? (final.winnerId === final.entry1Id ? final.entry2Id : final.entry1Id) : null;
  const semiLosers = event.matches.filter((m) => m.round === (final?.round ?? 1) - 1 && m.status === 'completed' && m.winnerId).map((m) => (m.winnerId === m.entry1Id ? m.entry2Id : m.entry1Id));
  const done = event.matches.filter((m) => m.status === 'completed').sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber);

  if (!champion && done.length === 0) return <Card><EmptyState icon={<Trophy size={36} strokeWidth={1.5} />} title="No results yet" description="Results appear here as matches are completed." /></Card>;
  return (
    <div className="flex flex-col gap-5">
      {champion && (
        <Card className="p-5">
          <SectionHeader title="Final standings" />
          <ol className="flex flex-col gap-2">
            <li className="flex items-center gap-3 rounded-lg bg-gradient-to-r from-warning-dim to-transparent px-3 py-2.5"><Trophy size={18} className="text-warning" /><span className="font-display font-semibold text-ink">{champion.name}</span><Badge tone="success">Champion</Badge></li>
            {runnerUp && <li className="flex items-center gap-3 px-3 py-1.5"><Medal size={18} className="text-muted" /><span className="text-ink">{names.get(runnerUp)}</span><Badge>Runner-up</Badge></li>}
            {semiLosers.filter((id) => id && id !== 'BYE').map((id) => <li key={id} className="flex items-center gap-3 text-sm px-3 py-1"><span className="w-[18px]" /><span className="text-ink/80">{names.get(id!)}</span><Badge>Semi-finalist</Badge></li>)}
          </ol>
        </Card>
      )}
      <Card className="p-5">
        <SectionHeader title="Match results" count={done.length} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted"><th className="pb-2 pr-4 font-medium">Round</th><th className="pb-2 pr-4 font-medium">Winner</th><th className="pb-2 pr-4 font-medium">Loser</th><th className="pb-2 pr-4 font-medium">Result</th></tr></thead>
            <tbody>
              {done.map((m) => {
                const loser = m.winnerId === m.entry1Id ? m.entry2Id : m.entry1Id;
                const tie = event.ties[m.id];
                const special = m.resultType && m.resultType !== 'normal';
                return (
                  <tr key={m.id} className="border-t border-border">
                    <td className="py-2 pr-4 text-muted whitespace-nowrap">#{m.matchNumber} · {m.roundName}</td>
                    <td className="py-2 pr-4 font-medium text-ink"><span className="inline-flex items-center gap-2"><Monogram name={names.get(m.winnerId ?? '') ?? '?'} size={20} />{names.get(m.winnerId ?? '')}</span></td>
                    <td className="py-2 pr-4 text-ink/70">{names.get(loser ?? '')}</td>
                    <td className="py-2 pr-4 tabular">{special ? <Badge tone="warning">{m.resultType}</Badge> : tie ? `${tie.team1Wins} – ${tie.team2Wins}` : formatScore(m.score, event.scoring)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
