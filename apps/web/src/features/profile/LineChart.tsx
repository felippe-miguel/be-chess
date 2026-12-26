/** Linhas por partida (precisao ou rating); clicar no ponto abre a partida. */
const WIDTH = 800;
const HEIGHT = 230;
const LEFT = 46;
const RIGHT = 12;
const TOP = 10;
const BOTTOM = 28;

export interface Series {
  key: 'rapid' | 'blitz' | 'bullet' | 'accuracy';
  /** `x` vai de 0 (esquerda) a 1. */
  points: readonly { id: string; x: number; value: number; title: string }[];
}

interface LineChartProps {
  series: readonly Series[];
  grid: readonly number[];
  unit?: string;
  xLabels: readonly { x: number; text: string }[];
  /** Pinta a area sob a linha. */
  area?: boolean;
  label: string;
  onOpenGame(id: string): void;
}

export function LineChart({
  series,
  grid,
  unit = '',
  xLabels,
  area = false,
  label,
  onOpenGame,
}: LineChartProps) {
  const min = grid[0] ?? 0;
  const max = grid.at(-1) ?? 1;
  const x = (fraction: number) => LEFT + fraction * (WIDTH - LEFT - RIGHT);
  const y = (value: number) =>
    TOP + ((max - value) * (HEIGHT - TOP - BOTTOM)) / Math.max(1, max - min);
  const line = (points: Series['points']) =>
    points.map((point) => `${String(x(point.x))},${String(y(point.value))}`).join(' ');

  return (
    <svg
      className="line-chart"
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      role="img"
      aria-label={label}
    >
      {grid.map((value) => (
        <g key={value}>
          <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(value)} y2={y(value)} />
          <text x={LEFT - 8} y={y(value) + 4} textAnchor="end">
            {value}
            {unit}
          </text>
        </g>
      ))}
      {xLabels.map(({ x: fraction, text }) => (
        <text
          key={`${text}-${String(fraction)}`}
          x={x(fraction)}
          y={HEIGHT - 6}
          textAnchor={fraction < 0.05 ? 'start' : fraction > 0.95 ? 'end' : 'middle'}
        >
          {text}
        </text>
      ))}
      {series.map(({ key, points }) => (
        <g key={key} className={`series-${key}`}>
          {area && points.length > 1 ? (
            <polygon
              points={`${String(x(points[0]?.x ?? 0))},${String(y(min))} ${line(points)} ${String(x(points.at(-1)?.x ?? 1))},${String(y(min))}`}
            />
          ) : null}
          <polyline points={line(points)} />
          {points.map((point) => (
            <circle
              key={point.id}
              cx={x(point.x)}
              cy={y(point.value)}
              r={4.5}
              onClick={() => onOpenGame(point.id)}
            >
              <title>{point.title}</title>
            </circle>
          ))}
        </g>
      ))}
    </svg>
  );
}
