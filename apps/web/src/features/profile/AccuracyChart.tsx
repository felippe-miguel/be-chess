/** Linha da sua precisao por partida analisada; clicar no ponto abre a partida. */
import { formatPlayedAt } from '../history/historyRows.js';
import type { AccuracyPoint } from '../stats/stats.js';

const WIDTH = 800;
const HEIGHT = 200;
const LEFT = 40;
const PAD = 10;
const GRID = [0, 50, 100];

interface AccuracyChartProps {
  points: readonly AccuracyPoint[];
  onOpenGame(id: string): void;
}

export function AccuracyChart({ points, onOpenGame }: AccuracyChartProps) {
  const x = (index: number) =>
    LEFT + (index * (WIDTH - LEFT - PAD)) / Math.max(1, points.length - 1);
  const y = (value: number) => PAD + ((100 - value) * (HEIGHT - 2 * PAD)) / 100;

  return (
    <svg
      className="accuracy-chart"
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      role="img"
      aria-label="Precisão por partida analisada"
    >
      {GRID.map((value) => (
        <g key={value}>
          <line x1={LEFT} x2={WIDTH - PAD} y1={y(value)} y2={y(value)} />
          <text x={LEFT - 8} y={y(value) + 4} textAnchor="end">
            {value}%
          </text>
        </g>
      ))}
      <polyline
        points={points
          .map((point, index) => `${String(x(index))},${String(y(point.accuracy))}`)
          .join(' ')}
      />
      {points.map((point, index) => (
        <circle
          key={point.id}
          cx={x(index)}
          cy={y(point.accuracy)}
          r={5}
          onClick={() => onOpenGame(point.id)}
        >
          <title>
            {formatPlayedAt(point.playedAt)}: {Math.round(point.accuracy)}%
          </title>
        </circle>
      ))}
    </svg>
  );
}
