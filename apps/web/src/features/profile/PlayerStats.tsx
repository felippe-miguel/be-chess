/** Numeros, graficos e historico de um jogador, valendo o filtro de origem. */
import { useState } from 'react';

import type { GameDto } from '../../services/api.js';
import { GameList } from '../history/GameList.js';
import { playedAt } from '../history/gameOrigin.js';
import { formatPlayedAt, type ListOwner } from '../history/historyRows.js';
import { PHASE_LABELS, type Phase } from '../review/analysisSummary.js';
import { mistakeLabel } from '../review/mistakeKinds.js';
import { FilterSelect } from '../stats/FilterSelect.js';
import {
  accuracyHistory,
  averageOf,
  classificationTotals,
  computeStats,
  mistakeTotals,
  phaseAverages,
  scorePercent,
} from '../stats/stats.js';
import { filterGames, type StatsFilter } from '../stats/statsFilter.js';
import { MoveQuality } from './MoveQuality.js';
import { OutcomeBars } from './OutcomeBars.js';
import { TrendChart } from './TrendChart.js';

export const percent = (value: number | null) =>
  value === null ? '—' : `${String(Math.round(value))}%`;

interface PlayerStatsProps {
  games: readonly GameDto[];
  viewerId: string;
  owner: ListOwner;
  onOpenGame(id: string): void;
}

export function PlayerStats({ games, viewerId, owner, onOpenGame }: PlayerStatsProps) {
  const names = owner.importNames;
  const [filter, setFilter] = useState<StatsFilter>('all');
  const shown = filterGames(games, filter).sort(
    (a, b) => Date.parse(playedAt(b)) - Date.parse(playedAt(a)),
  );
  const stats = computeStats(shown, names);
  const history = accuracyHistory(shown, names);
  const moveTotals = classificationTotals(shown, names);
  const phases = phaseAverages(shown, names);
  const mistakes = mistakeTotals(shown, names);
  const score = scorePercent(stats.total);
  const hasPhases = Object.values(phases).some((value) => value !== null);

  const tiles = [
    { label: 'Partidas', value: String(shown.length), tone: 'blue' },
    { label: 'Aproveitamento', value: percent(score), tone: 'green' },
    {
      label: 'Precisão média',
      value: percent(averageOf(history.map((point) => point.accuracy))),
      tone: 'yellow',
    },
    {
      label: 'Analisadas',
      value: String(shown.filter((game) => game.accuracy).length),
      tone: 'purple',
    },
  ];

  return (
    <>
      <FilterSelect value={filter} onChange={setFilter} />

      <dl className="stat-tiles">
        {tiles.map((tile) => (
          <div key={tile.label} className={`stat-tile stat-tile-${tile.tone}`}>
            <dt>{tile.label}</dt>
            <dd>{tile.value}</dd>
          </div>
        ))}
      </dl>

      {score === null ? (
        <p className="history-empty">Nenhum resultado para este filtro.</p>
      ) : (
        <section className="profile-card">
          <h3>Resultados</h3>
          <OutcomeBars groups={[[stats.total], stats.byColor, stats.byTimeControl]} />
        </section>
      )}

      {history.length > 1 ? (
        <section className="profile-card">
          <h3>Evolução da precisão</h3>
          <TrendChart
            points={history.map((point) => ({
              id: point.id,
              value: point.accuracy,
              title: `${formatPlayedAt(point.playedAt)}: ${percent(point.accuracy)}`,
            }))}
            min={0}
            max={100}
            unit="%"
            label="Precisão por partida analisada"
            onOpenGame={onOpenGame}
          />
        </section>
      ) : null}

      {moveTotals.games > 0 ? (
        <section className="profile-card">
          <h3>Lances</h3>
          <MoveQuality totals={moveTotals} />
        </section>
      ) : null}

      {hasPhases ? (
        <section className="profile-card">
          <h3>Desempenho por fase</h3>
          <dl className="stat-tiles">
            {(Object.keys(PHASE_LABELS) as Phase[]).map((phase) => (
              <div key={phase} className="stat-tile">
                <dt>{PHASE_LABELS[phase]}</dt>
                <dd>{percent(phases[phase])}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {mistakes.kinds.length > 0 ? (
        <section className="profile-card">
          <h3>Erros por tipo</h3>
          <p className="panel-section-note">
            Erros e erros graves em {mistakes.games} partidas analisadas.
          </p>
          <div className="outcome-group">
            {mistakes.kinds.map(({ kind, count }) => (
              <div key={kind} className="outcome-row quality-row">
                <span>{mistakeLabel(kind)}</span>
                <div className="outcome-track">
                  <div
                    style={{
                      width: `${String((100 * count) / (mistakes.kinds[0]?.count ?? 1))}%`,
                      background: 'var(--color-danger)',
                    }}
                  />
                </div>
                <span className="outcome-count">{count}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="profile-card">
        <h3>Histórico</h3>
        <GameList
          key={filter}
          games={shown}
          viewerId={viewerId}
          owner={owner}
          onOpenGame={onOpenGame}
        />
      </section>
    </>
  );
}
