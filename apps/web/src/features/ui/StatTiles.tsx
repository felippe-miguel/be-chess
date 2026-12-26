/** Numeros em destaque: um ladrilho por dado, com rotulo e valor. */
export interface Stat {
  label: string;
  value: string;
  tone?: 'green' | 'yellow' | 'purple';
}

export function StatTiles({ stats }: { stats: readonly Stat[] }) {
  return (
    <dl className="stat-tiles">
      {stats.map(({ label, value, tone }) => (
        <div
          key={label}
          className={tone === undefined ? 'stat-tile' : `stat-tile stat-tile-${tone}`}
        >
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
