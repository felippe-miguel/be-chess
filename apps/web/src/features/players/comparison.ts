/** As linhas da comparacao lado a lado de dois jogadores (puro, ADR-008). */
import type { GameDto } from '../../services/api.js';
import { moveCount } from '../history/historyRows.js';
import { PHASE_LABELS, type Phase } from '../review/analysisSummary.js';
import {
  CLASSIFICATION_DISPLAY,
  CLASSIFICATION_ORDER,
} from '../review/classification.js';
import { mistakeLabel } from '../review/mistakeKinds.js';
import {
  accuracyHistory,
  averageOf,
  classificationTotals,
  computeStats,
  mistakeTotals,
  phaseAverages,
  scorePercent,
  topOpenings,
} from '../stats/stats.js';

export interface Side {
  games: readonly GameDto[];
  names: readonly string[];
}

export interface ComparisonRow {
  label: string;
  a: string;
  b: string;
  /** Quem vai melhor nesta linha, quando ha melhor e pior. */
  best?: 'a' | 'b';
}

export interface ComparisonSection {
  title: string;
  rows: readonly ComparisonRow[];
}

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const percent = (value: number | null) =>
  value === null ? '—' : `${String(Math.round(value))}%`;

const perGame = (count: number, games: number) =>
  games === 0 ? '—' : decimal.format(count / games);

function report({ games, names }: Side) {
  const { total } = computeStats(games, names);
  return {
    total,
    games: games.length,
    accuracy: averageOf(accuracyHistory(games, names).map((point) => point.accuracy)),
    moves: classificationTotals(games, names),
    mistakes: mistakeTotals(games, names),
    phases: phaseAverages(games, names),
    openings: topOpenings(games, names),
    variety: topOpenings(games, names, Number.POSITIVE_INFINITY).length,
    length: averageOf(games.map(moveCount).filter((moves) => moves > 0)),
  };
}

type Report = ReturnType<typeof report>;

export function compareSides(a: Side, b: Side): readonly ComparisonSection[] {
  const left = report(a);
  const right = report(b);
  const row = (label: string, value: (side: Report) => string): ComparisonRow => ({
    label,
    a: value(left),
    b: value(right),
  });
  /** Uma linha em que maior (ou menor) e melhor. */
  const ranked = (
    label: string,
    value: (side: Report) => string,
    score: (side: Report) => number | null,
    higherIsBetter = true,
  ): ComparisonRow => {
    const [x, y] = [score(left), score(right)];
    if (x === null || y === null || x === y) {
      return row(label, value);
    }
    return { ...row(label, value), best: x > y === higherIsBetter ? 'a' : 'b' };
  };
  /** Vitorias, empates ou derrotas, com a fatia que sao das decididas. */
  const outcome = (side: Report, key: 'wins' | 'draws' | 'losses') => {
    const { wins, draws, losses } = side.total;
    const decided = wins + draws + losses;
    return decided === 0 ? null : (100 * side.total[key]) / decided;
  };
  const outcomeText = (side: Report, key: 'wins' | 'draws' | 'losses') =>
    `${String(side.total[key])} (${percent(outcome(side, key))})`;
  const kinds = [
    ...new Set([...left.mistakes.kinds, ...right.mistakes.kinds].map((m) => m.kind)),
  ];
  const openingRows = Array.from(
    { length: Math.max(left.openings.length, right.openings.length) },
    (_, index) =>
      row(`${String(index + 1)}ª`, (side) => {
        const opening = side.openings[index];
        return opening === undefined
          ? '—'
          : `${opening.label} (${String(opening.games)})`;
      }),
  );

  return [
    {
      title: 'Comparativo geral',
      rows: [
        row('Partidas', (side) => String(side.games)),
        ranked(
          'Vitórias',
          (side) => outcomeText(side, 'wins'),
          (side) => outcome(side, 'wins'),
        ),
        row('Empates', (side) => outcomeText(side, 'draws')),
        ranked(
          'Derrotas',
          (side) => outcomeText(side, 'losses'),
          (side) => outcome(side, 'losses'),
          false,
        ),
        ranked(
          'Aproveitamento',
          (side) => percent(scorePercent(side.total)),
          (side) => scorePercent(side.total),
        ),
      ],
    },
    {
      title: 'Desempenho médio',
      rows: [
        ranked(
          'Precisão média',
          (side) => percent(side.accuracy),
          (side) => side.accuracy,
        ),
        row('Lances por partida', (side) =>
          side.length === null ? '—' : decimal.format(side.length),
        ),
        row('Aberturas diferentes', (side) => String(side.variety)),
      ],
    },
    {
      title: 'Classificações por partida',
      rows: CLASSIFICATION_ORDER.map((key) =>
        row(CLASSIFICATION_DISPLAY[key].label, (side) =>
          perGame(side.moves.counts[key], side.moves.games),
        ),
      ),
    },
    {
      title: 'Erros por partida, por tipo',
      rows: kinds.map((kind) =>
        row(mistakeLabel(kind), (side) =>
          perGame(
            side.mistakes.kinds.find((entry) => entry.kind === kind)?.count ?? 0,
            side.mistakes.games,
          ),
        ),
      ),
    },
    {
      title: 'Fases',
      rows: (Object.keys(PHASE_LABELS) as Phase[]).map((phase) =>
        row(PHASE_LABELS[phase], (side) => percent(side.phases[phase])),
      ),
    },
    { title: 'Aberturas mais jogadas', rows: openingRows },
  ].filter((section) => section.rows.length > 0);
}
