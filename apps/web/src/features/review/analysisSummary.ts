/**
 * O que a analise gravada leva alem da precisao: fases, tipos de erro,
 * etiquetas de lance e abertura. Puro (ADR-008).
 */
import type { Color, Fen } from '@bechess/chess-core';

import type { AccuracyDto, PhaseAccuracy } from '../../services/api.js';
import { gameAccuracy } from './classification.js';
import { mistakeKind } from './coach.js';
import { INSIGHTS, moveInsights } from './insights.js';
import { openingAtPly, type OpeningEntry } from './openingBook.js';
import {
  analysisAtPly,
  type MoveReview,
  type PositionAnalysis,
  summarizeReviews,
  type ReviewSummary,
} from './reviewModel.js';

/** Para analise da partida toda; null sem lance dos dois lados. */
export function completeAccuracy(
  reviews: readonly MoveReview[],
  analyses: readonly PositionAnalysis[],
  openings: ReadonlyMap<number, OpeningEntry>,
): AccuracyDto | null {
  const summary = summarizeReviews(reviews);
  if (summary.white.moves === 0 || summary.black.moves === 0) {
    return null;
  }
  return {
    ...buildAccuracy(summary, reviews, analyses, openings),
    // So aqui: as etiquetas custam caro, e `buildAccuracy` serve a tela das fases.
    insights: {
      white: insightsOf(reviews, analyses, 'w'),
      black: insightsOf(reviews, analyses, 'b'),
    },
  };
}

const SLICE_MS = 30;

function yieldToScreen(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * `completeAccuracy` sem travar a tela: antes, etiqueta os lances em fatias, e
 * a memoria de `moveInsights` aproveita o trabalho.
 */
export async function completeAccuracyInSlices(
  reviews: readonly MoveReview[],
  analyses: readonly PositionAnalysis[],
  openings: ReadonlyMap<number, OpeningEntry>,
): Promise<AccuracyDto | null> {
  await yieldToScreen();
  let since = performance.now();
  for (const review of reviews) {
    if (performance.now() - since > SLICE_MS) {
      await yieldToScreen();
      since = performance.now();
    }
    moveInsights(review, analyses);
  }
  return completeAccuracy(reviews, analyses, openings);
}

/** Em quantos lances do lado cada etiqueta apareceu; as neutras nao ensinam. */
function insightsOf(
  reviews: readonly MoveReview[],
  analyses: readonly PositionAnalysis[],
  color: Color,
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const review of reviews.filter((move) => move.color === color)) {
    for (const { id } of moveInsights(review, analyses)) {
      if (INSIGHTS[id]?.tone !== 'neutral') {
        totals[id] = (totals[id] ?? 0) + 1;
      }
    }
  }
  return totals;
}

export type Phase = keyof PhaseAccuracy;

export const PHASE_LABELS: Readonly<Record<Phase, string>> = {
  opening: 'Abertura',
  middlegame: 'Meio-jogo',
  endgame: 'Final',
};

const OPENING_UNTIL_MOVE = 10;
/** Somando os dois lados, fora peoes e reis. */
const ENDGAME_MAX_PIECES = 6;

/**
 * Abertura enquanto na teoria ou ate o lance 10; final com poucas pecas;
 * meio-jogo no resto. `fen` e a posicao antes do lance.
 */
export function phaseOf(fen: Fen, ply: number, inBook: boolean): Phase {
  if (inBook || Math.ceil(ply / 2) <= OPENING_UNTIL_MOVE) {
    return 'opening';
  }
  const pieces = (fen.split(' ')[0] ?? '').match(/[qrbn]/gi)?.length ?? 0;
  return pieces <= ENDGAME_MAX_PIECES ? 'endgame' : 'middlegame';
}

function phaseAccuracy(
  reviews: readonly MoveReview[],
  phases: readonly Phase[],
  color: Color,
): PhaseAccuracy {
  const of = (phase: Phase): number | null => {
    const moves = reviews.filter((_, index) => phases[index] === phase);
    return moves.some((move) => move.color === color) ? gameAccuracy(moves, color) : null;
  };
  return { opening: of('opening'), middlegame: of('middlegame'), endgame: of('endgame') };
}

function mistakesOf(
  reviews: readonly MoveReview[],
  analyses: readonly PositionAnalysis[],
  color: Color,
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const review of reviews) {
    const { classification } = review;
    if (
      review.color !== color ||
      (classification !== 'mistake' &&
        classification !== 'blunder' &&
        classification !== 'miss')
    ) {
      continue;
    }
    const kind = mistakeKind(review, analyses);
    if (kind !== null) {
      totals[kind] = (totals[kind] ?? 0) + 1;
    }
  }
  return totals;
}

export function buildAccuracy(
  summary: ReviewSummary,
  reviews: readonly MoveReview[],
  analyses: readonly PositionAnalysis[],
  openings: ReadonlyMap<number, OpeningEntry>,
): AccuracyDto {
  const phases = reviews.map((review) =>
    phaseOf(
      analysisAtPly(analyses, review.ply - 1)?.fen ?? '',
      review.ply,
      review.opening !== null,
    ),
  );
  const opening = openingAtPly(openings, reviews.at(-1)?.ply ?? 0);
  return {
    white: summary.white.accuracy,
    black: summary.black.accuracy,
    counts: { white: summary.white.counts, black: summary.black.counts },
    phases: {
      white: phaseAccuracy(reviews, phases, 'w'),
      black: phaseAccuracy(reviews, phases, 'b'),
    },
    mistakes: {
      white: mistakesOf(reviews, analyses, 'w'),
      black: mistakesOf(reviews, analyses, 'b'),
    },
    opening:
      opening === null
        ? null
        : { eco: opening.eco.slice(0, 3), name: opening.name.slice(0, 120) },
  };
}
