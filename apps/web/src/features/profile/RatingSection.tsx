/** Ratings por ritmo, a variacao recente e a evolucao dos tres. */
import boltIcon from '../../assets/stats/bolt.png';
import flameIcon from '../../assets/stats/flame.png';
import timerIcon from '../../assets/stats/timer.png';
import type { PlayerDetailsDto, Speed } from '../../services/api.js';
import { formatPlayedAt } from '../history/historyRows.js';
import { ratingChange } from '../home/home.js';
import { Panel } from '../ui/Panel.js';
import { gridValues, ratingDomain, shortDate, timeFraction } from './chart.js';
import { LineChart, type Series } from './LineChart.js';

export const SPEEDS: readonly { id: Speed; label: string }[] = [
  { id: 'bullet', label: 'Bullet' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'rapid', label: 'Rapid' },
];

const SPEED_ICONS: Readonly<Record<Speed, string>> = {
  bullet: boltIcon,
  blitz: flameIcon,
  rapid: timerIcon,
};

const X_LABELS = [0, 0.25, 0.5, 0.75, 1];

interface RatingSectionProps {
  details: PlayerDetailsDto;
  onOpenGame(id: string): void;
}

export function RatingSection({ details, onOpenGame }: RatingSectionProps) {
  const { player, ratingHistory } = details;
  const now = Date.now();
  const times = ratingHistory.map((point) => Date.parse(point.at));
  const first = Math.min(...times);
  const last = Math.max(...times);
  const series: Series[] = SPEEDS.map(({ id, label }) => ({
    key: id,
    points: ratingHistory
      .filter((point) => point.speed === id)
      .map((point) => ({
        id: point.gameId,
        x: timeFraction(Date.parse(point.at), first, last),
        value: point.rating,
        title: `${label}, ${formatPlayedAt(point.at)}: ${String(Math.round(point.rating))}`,
      })),
  })).filter((entry) => entry.points.length > 0);
  const drawable = series.some((entry) => entry.points.length > 1);
  const domain = drawable
    ? ratingDomain(ratingHistory.map((point) => point.rating))
    : null;

  return (
    <Panel
      title="Rating"
      icon="trend"
      subtitle="Sua evolução de rating ao longo do tempo."
    >
      <div className="rating-body">
        <ul className="rating-list">
          {SPEEDS.map(({ id, label }) => {
            const rating = player.ratings[id];
            const change = ratingChange(ratingHistory, id, now);
            return (
              <li key={id} className={`rating-${id}`}>
                <img src={SPEED_ICONS[id]} alt="" />
                <span>
                  {label}
                  {rating === null ? null : (
                    <small>
                      {rating.games} {rating.games === 1 ? 'partida' : 'partidas'}
                    </small>
                  )}
                </span>
                <strong>{rating?.rating ?? '—'}</strong>
                <span
                  className={
                    change === null || change === 0
                      ? 'rating-change'
                      : change > 0
                        ? 'rating-change rating-up'
                        : 'rating-change rating-down'
                  }
                  title="Variação em 30 dias"
                >
                  {change === null
                    ? '—'
                    : change > 0
                      ? `▲ +${String(change)}`
                      : change < 0
                        ? `▼ ${String(change)}`
                        : '0'}
                </span>
              </li>
            );
          })}
        </ul>

        {domain === null ? (
          <p className="panel-section-note">
            O gráfico aparece depois de duas partidas online com relógio num mesmo ritmo.
          </p>
        ) : (
          <div className="chart-with-legend">
            <LineChart
              series={series}
              grid={gridValues(domain.min, domain.max, 100)}
              xLabels={X_LABELS.map((x) => ({
                x,
                text: shortDate(first + x * (last - first)),
              }))}
              label="Evolução do rating"
              onOpenGame={onOpenGame}
            />
            <ul className="chart-legend">
              {series.map(({ key }) => (
                <li key={key} className={`series-${key}`}>
                  {SPEEDS.find((speed) => speed.id === key)?.label}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}
