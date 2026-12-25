/** Linha por partida (precisao ou rating); clicar no ponto abre a partida. */
const WIDTH = 800;
const HEIGHT = 200;
const LEFT = 48;
const PAD = 10;

interface TrendChartProps {
  points: readonly { id: string; value: number; title: string }[];
  min: number;
  max: number;
  unit?: string;
  label: string;
  onOpenGame(id: string): void;
}

export function TrendChart({
  points,
  min,
  max,
  unit = '',
  label,
  onOpenGame,
}: TrendChartProps) {
  const x = (index: number) =>
    LEFT + (index * (WIDTH - LEFT - PAD)) / Math.max(1, points.length - 1);
  const y = (value: number) =>
    PAD + ((max - value) * (HEIGHT - 2 * PAD)) / Math.max(1, max - min);

  return (
    <svg
      className="trend-chart"
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      role="img"
      aria-label={label}
    >
      {[min, (min + max) / 2, max].map((value) => (
        <g key={value}>
          <line x1={LEFT} x2={WIDTH - PAD} y1={y(value)} y2={y(value)} />
          <text x={LEFT - 8} y={y(value) + 4} textAnchor="end">
            {Math.round(value)}
            {unit}
          </text>
        </g>
      ))}
      <polyline
        points={points
          .map((point, index) => `${String(x(index))},${String(y(point.value))}`)
          .join(' ')}
      />
      {points.map((point, index) => (
        <circle
          key={point.id}
          cx={x(index)}
          cy={y(point.value)}
          r={5}
          onClick={() => onOpenGame(point.id)}
        >
          <title>{point.title}</title>
        </circle>
      ))}
    </svg>
  );
}
