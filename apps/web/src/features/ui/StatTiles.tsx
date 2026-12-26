/** Numeros em destaque: um ladrilho por dado, com rotulo e valor. */
export interface Stat {
  label: string;
  value: string;
  /** Endereco de um icone em pixel art. */
  icon?: string;
}

export function StatTiles({ stats }: { stats: readonly Stat[] }) {
  return (
    <dl className="stat-tiles">
      {stats.map(({ label, value, icon }) => (
        <div key={label} className="stat-tile">
          {icon === undefined ? null : <img src={icon} alt="" />}
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
