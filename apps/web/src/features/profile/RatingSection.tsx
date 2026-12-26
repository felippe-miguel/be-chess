/** Ratings por ritmo e a evolucao do ritmo escolhido. */
import { useState } from 'react';

import type { PlayerDetailsDto, Speed } from '../../services/api.js';
import { formatPlayedAt } from '../history/historyRows.js';
import { Panel } from '../ui/Panel.js';
import { TrendChart } from './TrendChart.js';

export const SPEEDS: readonly { id: Speed; label: string }[] = [
  { id: 'bullet', label: 'Bullet' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'rapid', label: 'Rapid' },
];

interface RatingSectionProps {
  details: PlayerDetailsDto;
  onOpenGame(id: string): void;
}

export function RatingSection({ details, onOpenGame }: RatingSectionProps) {
  const { player, ratingHistory } = details;
  const [speed, setSpeed] = useState<Speed>(() => ratingHistory.at(-1)?.speed ?? 'blitz');
  const points = ratingHistory
    .filter((point) => point.speed === speed)
    .map((point) => ({
      id: point.gameId,
      value: point.rating,
      title: `${formatPlayedAt(point.at)}: ${String(Math.round(point.rating))}`,
    }));
  const values = points.map((point) => point.value);

  return (
    <Panel title="Rating" icon="bolt">
      <div className="choice-row">
        {SPEEDS.map(({ id, label }) => {
          const rating = player.ratings[id];
          return (
            <button
              key={id}
              type="button"
              aria-pressed={id === speed}
              onClick={() => {
                setSpeed(id);
              }}
            >
              {label}:{' '}
              {rating === null
                ? '—'
                : `${String(rating.rating)} (${String(rating.games)})`}
            </button>
          );
        })}
      </div>
      {points.length > 1 ? (
        <TrendChart
          points={points}
          min={Math.floor(Math.min(...values) / 50) * 50}
          max={Math.ceil((Math.max(...values) + 1) / 50) * 50}
          label="Evolução do rating"
          onOpenGame={onOpenGame}
        />
      ) : (
        <p className="panel-section-note">
          O gráfico aparece depois de duas partidas online com relógio neste ritmo.
        </p>
      )}
    </Panel>
  );
}
