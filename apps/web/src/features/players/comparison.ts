/** As linhas da comparacao lado a lado de dois jogadores (puro, ADR-008). */
import type { GameDto } from '../../services/api.js';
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

export interface ComparisonSection {
  title: string;
  rows: readonly { label: string; a: string; b: string }[];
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
  };
}

export function compareSides(a: Side, b: Side): readonly ComparisonSection[] {
  const left = report(a);
  const right = report(b);
  const row = (label: string, value: (side: typeof left) => string) => ({
    label,
    a: value(left),
    b: value(right),
  });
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
      title: 'Resultados',
      rows: [
        row('Partidas', (side) => String(side.games)),
        row(
          'V / E / D',
          ({ total }) =>
            `${String(total.wins)} / ${String(total.draws)} / ${String(total.losses)}`,
        ),
        row('Aproveitamento', (side) => percent(scorePercent(side.total))),
        row('Precisão média', (side) => percent(side.accuracy)),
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
