/** Os seus lances por classificacao, em todas as partidas analisadas. */
import {
  CLASSIFICATION_DISPLAY,
  CLASSIFICATION_ORDER,
} from '../review/classification.js';
import { ClassificationIcon } from '../review/ClassificationIcon.js';
import type { MoveTotals } from '../stats/stats.js';

const ERRORS = ['inaccuracy', 'mistake', 'blunder', 'miss'] as const;

const perGame = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function MoveQuality({ totals }: { totals: MoveTotals }) {
  const { games, counts } = totals;
  const moves = CLASSIFICATION_ORDER.reduce((sum, key) => sum + counts[key], 0);
  const rows = CLASSIFICATION_ORDER.filter((key) => counts[key] > 0);

  return (
    <>
      <p className="panel-section-note">
        {games === 1 ? '1 partida analisada' : `${String(games)} partidas analisadas`}.
        Erros por partida:{' '}
        {ERRORS.map(
          (key) =>
            `${CLASSIFICATION_DISPLAY[key].label} ${perGame.format(counts[key] / games)}`,
        ).join(' · ')}
      </p>
      <ul className="bar-list">
        {rows.map((key) => (
          <li key={key} title={`${String(counts[key])} lances`}>
            <span className={`class-badge class-badge-${key}`}>
              <ClassificationIcon classification={key} />
            </span>
            <span>{CLASSIFICATION_DISPLAY[key].label}</span>
            <span className="bar-value">
              {perGame.format((100 * counts[key]) / moves)}%
            </span>
            <span className="bar-track">
              <span
                style={{
                  width: `${String((100 * counts[key]) / moves)}%`,
                  background: `var(--class-${key})`,
                }}
              />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
