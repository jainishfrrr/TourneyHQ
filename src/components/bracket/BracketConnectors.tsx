export const CONNECTOR_WIDTH = 44;

const R = 8; // corner radius
const BASE = '#D3D8DF';
const ACTIVE = '#2563EB';

/**
 * Elbow connectors from one round to the next. `done[i]` marks that the i-th
 * feeding match has a result, so its advancement path is drawn in the accent
 * colour — the reader can follow a winner through the draw at a glance.
 */
export function BracketConnectors({
  matchesInRound, unit, totalHeight, done,
}: {
  matchesInRound: number;
  unit: number; // slot height of the current (feeding) round
  totalHeight: number;
  done: boolean[];
}) {
  const mid = CONNECTOR_WIDTH / 2;
  const base: string[] = [];
  const active: string[] = [];
  for (let i = 0; i < matchesInRound; i += 2) {
    const a = unit * (i + 0.5);
    const b = unit * (i + 1.5);
    const next = (a + b) / 2;
    const r = Math.min(R, (next - a) / 2);
    // top feeder: right, then rounded corner down to the join point
    const top = `M0 ${a} H${mid - r} Q${mid} ${a} ${mid} ${a + r} V${next}`;
    // bottom feeder: right, then rounded corner up to the join point
    const bot = `M0 ${b} H${mid - r} Q${mid} ${b} ${mid} ${b - r} V${next}`;
    const out = `M${mid} ${next} H${CONNECTOR_WIDTH}`;
    (done[i] ? active : base).push(top);
    (done[i + 1] ? active : base).push(bot);
    (done[i] || done[i + 1] ? active : base).push(out);
  }

  return (
    <svg width={CONNECTOR_WIDTH} height={totalHeight} className="shrink-0" style={{ overflow: 'visible' }} aria-hidden>
      {base.map((d, i) => <path key={`b${i}`} d={d} stroke={BASE} strokeWidth={1.5} fill="none" />)}
      {active.map((d, i) => <path key={`a${i}`} d={d} stroke={ACTIVE} strokeWidth={1.75} fill="none" strokeLinecap="round" />)}
    </svg>
  );
}
