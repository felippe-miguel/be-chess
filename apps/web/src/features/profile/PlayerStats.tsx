/** Numeros, graficos e historico de um jogador, valendo o filtro de origem. */
import { useState } from 'react';

import target from '../../assets/stats/target.png';
import scroll from '../../assets/stats/scroll.png';
import swords from '../../assets/stats/swords.png';
import trophy from '../../assets/stats/trophy.png';
import type { GameDto } from '../../services/api.js';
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
import { Icon, type IconName } from '../ui/Icon.js';
import { Panel } from '../ui/Panel.js';
import { StatTiles, type Stat } from '../ui/StatTiles.js';
import { MoveQuality } from './MoveQuality.js';
import { OutcomeBars } from './OutcomeBars.js';
import { accuracyTrend, gridValues, shortDate } from './chart.js';
import { HistoryTable } from './HistoryTable.js';
import { LineChart } from './LineChart.js';

export const percent = (value: number | null) =>
  value === null ? '—' : `${String(Math.round(value))}%`;

const PHASE_ICONS: Readonly<Record<Phase, IconName>> = {
  opening: 'book',
  middlegame: 'target',
  endgame: 'crown',
};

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

  const average = averageOf(history.map((point) => point.accuracy));
  const trend = accuracyTrend(history, Date.now());
  const { wins, draws, losses } = stats.total;
  const decided = wins + draws + losses;
  const share = (count: number) => (decided === 0 ? 0 : (100 * count) / decided);
  const outcomes = [
    { key: 'wins', label: 'Vitórias', count: wins },
    { key: 'draws', label: 'Empates', count: draws },
    { key: 'losses', label: 'Derrotas', count: losses },
  ] as const;
  const mistakeCount = mistakes.kinds.reduce((sum, { count }) => sum + count, 0);
  const accuracyFloor = Math.max(
    0,
    Math.floor((Math.min(100, ...history.map((point) => point.accuracy)) - 5) / 10) * 10,
  );
  const step = 1 / Math.max(1, history.length - 1);

  const tiles: Stat[] = [
    { label: 'Partidas', value: String(shown.length), icon: swords },
    { label: 'Aproveitamento', value: percent(score), icon: trophy },
    { label: 'Precisão média', value: percent(average), icon: target },
    {
      label: 'Analisadas',
      value: String(shown.filter((game) => game.accuracy).length),
      icon: scroll,
    },
  ];

  return (
    <>
      <FilterSelect value={filter} onChange={setFilter} />

      <StatTiles stats={tiles} />

      <div className="profile-stats">
        <Panel title="Resultados" icon="chart" className="stats-results">
          {score === null ? (
            <p className="panel-section-note">Nenhum resultado para este filtro.</p>
          ) : (
            <>
              <div className="donut-row">
                <div
                  className="donut"
                  style={{
                    background: `conic-gradient(var(--color-success) 0 ${String(share(wins))}%, var(--color-progress) 0 ${String(share(wins + draws))}%, var(--color-danger) 0)`,
                  }}
                >
                  <span>
                    <strong>{decided}</strong>
                    {decided === 1 ? 'partida' : 'partidas'}
                  </span>
                </div>
                <ul className="donut-legend">
                  {outcomes.map(({ key, label, count }) => (
                    <li key={key} title={String(count)}>
                      <span className={`outcome-swatch outcome-${key}`} />
                      {label}
                      <strong>{Math.round(share(count))}%</strong>
                    </li>
                  ))}
                </ul>
              </div>
              <OutcomeBars groups={[stats.byColor, stats.byTimeControl]} />
            </>
          )}
        </Panel>

        <Panel title="Evolução da precisão" icon="target" className="stats-accuracy">
          {history.length > 1 ? (
            <>
              <p className="accuracy-summary">
                <strong>{percent(average)}</strong>
                {trend === null ? null : (
                  <span
                    className={trend < 0 ? 'rating-down' : 'rating-up'}
                    title="Últimos 30 dias contra os 30 anteriores"
                  >
                    {trend < 0 ? '−' : '+'}
                    {Math.abs(Math.round(trend))} p.p.
                  </span>
                )}
              </p>
              <LineChart
                series={[
                  {
                    key: 'accuracy',
                    points: history.map((point, index) => ({
                      id: point.id,
                      x: index * step,
                      value: point.accuracy,
                      title: `${formatPlayedAt(point.playedAt)}: ${percent(point.accuracy)}`,
                    })),
                  },
                ]}
                grid={gridValues(accuracyFloor, 100, 10)}
                unit="%"
                xLabels={[
                  ...new Set(
                    [0, 0.25, 0.5, 0.75, 1].map((x) =>
                      Math.round(x * (history.length - 1)),
                    ),
                  ),
                ].map((index) => ({
                  x: index * step,
                  text: shortDate(Date.parse(history[index]?.playedAt ?? '')),
                }))}
                area
                label="Precisão por partida analisada"
                onOpenGame={onOpenGame}
              />
            </>
          ) : (
            <p className="panel-section-note">
              O gráfico aparece depois de duas partidas analisadas.
            </p>
          )}
        </Panel>

        {moveTotals.games > 0 ? (
          <Panel title="Lances" icon="list" className="stats-moves">
            <MoveQuality totals={moveTotals} />
          </Panel>
        ) : null}

        <div className="stats-side">
          {hasPhases ? (
            <Panel title="Desempenho por fase" icon="crown">
              <ul className="bar-list">
                {(Object.keys(PHASE_LABELS) as Phase[]).map((phase) => (
                  <li key={phase}>
                    <Icon name={PHASE_ICONS[phase]} />
                    <span>{PHASE_LABELS[phase]}</span>
                    <span className="bar-value">{percent(phases[phase])}</span>
                    <span className="bar-track">
                      <span
                        style={{
                          width: `${String(phases[phase] ?? 0)}%`,
                          background: 'var(--color-success)',
                        }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          {mistakes.kinds.length > 0 ? (
            <Panel title="Erros por tipo" icon="warning">
              <p className="panel-section-note">
                Erros e erros graves em {mistakes.games} partidas analisadas.
              </p>
              <ul className="bar-list bar-list-counted">
                {mistakes.kinds.map(({ kind, count }) => (
                  <li key={kind}>
                    <span>{mistakeLabel(kind)}</span>
                    <span className="bar-value">{count}</span>
                    <span className="bar-value">
                      {Math.round((100 * count) / mistakeCount)}%
                    </span>
                    <span className="bar-track">
                      <span
                        style={{
                          width: `${String((100 * count) / mistakeCount)}%`,
                          background: 'var(--color-warning)',
                        }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>

      <Panel title="Histórico" icon="clock" subtitle="Suas partidas mais recentes.">
        <HistoryTable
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
