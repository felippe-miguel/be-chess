/** Vitorias, empates e derrotas em barras empilhadas, com os numeros escritos. */
import type { Tally } from '../stats/stats.js';

const PARTS = [
  { key: 'wins', label: 'Vitórias' },
  { key: 'draws', label: 'Empates' },
  { key: 'losses', label: 'Derrotas' },
] as const;

export function OutcomeBars({ groups }: { groups: readonly (readonly Tally[])[] }) {
  return (
    <div className="outcome-bars">
      <ul className="outcome-legend">
        {PARTS.map((part) => (
          <li key={part.key}>
            <span className={`outcome-swatch outcome-${part.key}`} />
            {part.label}
          </li>
        ))}
      </ul>
      {groups.map((rows, index) => (
        <div key={index} className="outcome-group">
          {rows
            .filter((row) => row.wins + row.draws + row.losses > 0)
            .map((row) => (
              <div key={row.label} className="outcome-row">
                <span>{row.label}</span>
                <span className="outcome-track">
                  {PARTS.filter((part) => row[part.key] > 0).map((part) => (
                    <span
                      key={part.key}
                      className={`outcome-${part.key}`}
                      style={{ flexGrow: row[part.key] }}
                      title={`${part.label}: ${String(row[part.key])}`}
                    />
                  ))}
                </span>
                <span className="outcome-count">
                  {row.wins}V {row.draws}E {row.losses}D
                </span>
              </div>
            ))}
        </div>
      ))}
    </div>
  );
}
