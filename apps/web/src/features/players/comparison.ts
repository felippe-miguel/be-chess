/** Os numeros da comparacao lado a lado de dois jogadores (puro, ADR-008). */
import type { GameDto } from '../../services/api.js';
import { moveCount } from '../history/historyRows.js';
import { PHASE_LABELS, type Phase } from '../review/analysisSummary.js';
import {
  CLASSIFICATION_DISPLAY,
  CLASSIFICATION_ORDER,
  type MoveClassification,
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
  type OpeningTally,
  type Outcome,
} from '../stats/stats.js';

export interface Side {
  games: readonly GameDto[];
  names: readonly string[];
}

export interface Pair<T = number | null> {
  readonly a: T;
  readonly b: T;
}

/** Uma medida dos dois jogadores; `null` quando nao ha partida que a de. */
export interface ComparedBar<Key extends string = string> extends Pair {
  readonly key: Key;
  readonly label: string;
}

/** As linhas que a tela abre mostrando e as que ficam recolhidas. */
export interface ComparedBars<Key extends string = string> {
  readonly main: readonly ComparedBar<Key>[];
  readonly rest: readonly ComparedBar<Key>[];
  /** O maior valor de todas: as barras dividem a mesma escala. */
  readonly max: number;
}

export interface ComparedOutcome {
  readonly count: number;
  /** Fatia das partidas decididas, em %. */
  readonly share: number | null;
}

export interface Comparison {
  readonly games: Pair<number>;
  readonly outcomes: Readonly<Record<Outcome, Pair<ComparedOutcome>>>;
  readonly score: Pair;
  readonly accuracy: Pair;
  readonly length: Pair;
  readonly variety: Pair<number>;
  /** Media por partida analisada. */
  readonly moves: ComparedBars<MoveClassification>;
  /** Media por partida analisada, do tipo mais comum ao menos. */
  readonly mistakes: ComparedBars;
  readonly phases: readonly ComparedBar<Phase>[];
  readonly openings: readonly Pair<OpeningTally | null>[];
}

const MAIN_MOVES: readonly MoveClassification[] = [
  'excellent',
  'best',
  'good',
  'great',
  'brilliant',
];

const MAIN_MISTAKES = 5;

const perGame = (count: number, games: number) => (games === 0 ? null : count / games);

function report({ games, names }: Side) {
  return {
    total: computeStats(games, names).total,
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

function outcomeShare({ total }: Report, key: Outcome): ComparedOutcome {
  const decided = total.wins + total.draws + total.losses;
  return {
    count: total[key],
    share: decided === 0 ? null : (100 * total[key]) / decided,
  };
}

function bars<Key extends string>(
  main: readonly ComparedBar<Key>[],
  rest: readonly ComparedBar<Key>[],
): ComparedBars<Key> {
  const values = [...main, ...rest].flatMap(({ a, b }) => [a ?? 0, b ?? 0]);
  return { main, rest, max: Math.max(0, ...values) };
}

export function compareSides(a: Side, b: Side): Comparison {
  const left = report(a);
  const right = report(b);
  const pair = <T>(value: (side: Report) => T): Pair<T> => ({
    a: value(left),
    b: value(right),
  });

  const move = (key: MoveClassification): ComparedBar<MoveClassification> => ({
    key,
    label: CLASSIFICATION_DISPLAY[key].label,
    ...pair(({ moves }) => perGame(moves.counts[key], moves.games)),
  });
  const kinds = [
    ...new Set([...left.mistakes.kinds, ...right.mistakes.kinds].map((m) => m.kind)),
  ];
  const mistakes = kinds
    .map((kind) => ({
      key: kind,
      label: mistakeLabel(kind),
      ...pair(({ mistakes: own }) =>
        perGame(own.kinds.find((entry) => entry.kind === kind)?.count ?? 0, own.games),
      ),
    }))
    .sort((x, y) => (y.a ?? 0) + (y.b ?? 0) - (x.a ?? 0) - (x.b ?? 0));

  return {
    games: pair((side) => side.games),
    outcomes: {
      wins: pair((side) => outcomeShare(side, 'wins')),
      draws: pair((side) => outcomeShare(side, 'draws')),
      losses: pair((side) => outcomeShare(side, 'losses')),
    },
    score: pair((side) => scorePercent(side.total)),
    accuracy: pair((side) => side.accuracy),
    length: pair((side) => side.length),
    variety: pair((side) => side.variety),
    moves: bars(
      MAIN_MOVES.map(move),
      CLASSIFICATION_ORDER.filter((key) => !MAIN_MOVES.includes(key)).map(move),
    ),
    mistakes: bars(mistakes.slice(0, MAIN_MISTAKES), mistakes.slice(MAIN_MISTAKES)),
    phases: (Object.keys(PHASE_LABELS) as Phase[]).map((key) => ({
      key,
      label: PHASE_LABELS[key],
      ...pair((side) => side.phases[key]),
    })),
    openings: Array.from(
      { length: Math.max(left.openings.length, right.openings.length) },
      (_, index) => pair((side) => side.openings[index] ?? null),
    ),
  };
}
