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
import { Panel } from '../ui/Panel.js';
import { StatTiles, type Stat } from '../ui/StatTiles.js';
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

  const tiles: Stat[] = [
    { label: 'Partidas', value: String(shown.length) },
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

      <StatTiles stats={tiles} />

      <div className="panel-grid">
        {score === null ? (
          <p className="history-empty">Nenhum resultado para este filtro.</p>
        ) : (
          <Panel title="Resultados" icon="chart">
            <OutcomeBars groups={[[stats.total], stats.byColor, stats.byTimeControl]} />
          </Panel>
        )}

        {history.length > 1 ? (
          <Panel title="Evolução da precisão" icon="target">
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
          </Panel>
        ) : null}

        {moveTotals.games > 0 ? (
          <Panel title="Lances" icon="list">
            <MoveQuality totals={moveTotals} />
          </Panel>
        ) : null}

        {hasPhases ? (
          <Panel title="Desempenho por fase" icon="book">
            <StatTiles
              stats={(Object.keys(PHASE_LABELS) as Phase[]).map((phase) => ({
                label: PHASE_LABELS[phase],
                value: percent(phases[phase]),
              }))}
            />
          </Panel>
        ) : null}

        {mistakes.kinds.length > 0 ? (
          <Panel title="Erros por tipo" icon="flag">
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
          </Panel>
        ) : null}
      </div>

      <Panel title="Histórico" icon="list">
        <GameList
          key={filter}
          games={shown}
          viewerId={viewerId}
          owner={owner}
          onOpenGame={onOpenGame}
        />
      </Panel>
    </>
  );
}
