/**
 * "Treinar com os seus erros": das partidas analisadas saem as posicoes em que
 * o jogador errou. Os rotulos sao os do review, sem regra propria. Puro.
 */
import type { Fen, Uci } from '@bechess/chess-core';

import type { TrainingGameDto } from '../../services/api.js';
import { restoreGame } from '../game/restoreGame.js';
import { playedAt } from '../history/gameOrigin.js';
import { DEFAULT_THRESHOLDS, winDrop } from '../review/classification.js';
import type { MoveClassification } from '../review/classification.js';
import { openingsByPly, type OpeningBook } from '../review/openingBook.js';
import {
  analysisAtPly,
  buildMoveReviews,
  keepValidAnalyses,
  onlyLegalMovePlies,
  positionsToAnalyze,
  type MoveReview,
  type PositionAnalysis,
} from '../review/reviewModel.js';
import { ownColor } from '../stats/stats.js';
import type { Exercise } from './exercise.js';
import { isSolved, type StudyProgress } from './progress.js';

/** As categorias que viram exercicio, da mais grave a menos. */
export const MISTAKE_CATEGORIES = ['blunder', 'mistake', 'miss'] as const;
export type MistakeCategory = (typeof MISTAKE_CATEGORIES)[number];

const TRAINED: ReadonlySet<MoveClassification> = new Set(MISTAKE_CATEGORIES);

export interface MistakeExercise extends Exercise {
  readonly gameId: string;
  readonly playedAt: string;
  readonly review: MoveReview;
  readonly analyses: readonly PositionAnalysis[];
}

export type MistakeFilter = 'unresolved' | 'all';

/** Os erros do filtro, da partida mais recente para a mais antiga. */
export function listMistakes(
  mistakes: readonly MistakeExercise[],
  progress: StudyProgress,
  filter: MistakeFilter,
  /** `null` mostra todas as categorias. */
  category: MistakeCategory | null = null,
): MistakeExercise[] {
  return mistakes
    .filter(({ itemId }) => filter === 'all' || !isSolved(progress, itemId))
    .filter(({ review }) => category === null || review.classification === category)
    .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt));
}

/** "12." nas brancas, "12..." nas pretas. */
export function moveNumberLabel({ ply, color }: MoveReview): string {
  return `${Math.ceil(ply / 2)}${color === 'w' ? '.' : '...'}`;
}

/** O melhor lance e os candidatos que perdem quase nada em relacao a ele. */
function acceptedMoves(before: PositionAnalysis, review: MoveReview): readonly Uci[] {
  const best = before.candidates.find((c) => c.uci === review.bestMove);
  if (best === undefined) {
    return [];
  }
  return before.candidates
    .filter(
      (c) =>
        c.uci !== best.uci &&
        c.uci !== review.uci &&
        winDrop(best.cpWhitePov, c.cpWhitePov, review.color) <=
          DEFAULT_THRESHOLDS.excellentDrop,
    )
    .map((c) => c.uci);
}

function exercisesOfGame(
  { game, moves, positions }: TrainingGameDto,
  names: readonly string[],
  book: OpeningBook | null,
): MistakeExercise[] {
  const color = ownColor(game, names);
  if (color === null) {
    return [];
  }
  const restored = restoreGame(
    game.initialFen,
    moves.map((move) => move.uci),
    game.sourcePgn,
  );
  if (restored === null) {
    return [];
  }
  const history = restored.history();
  const analyses = keepValidAnalyses(
    positionsToAnalyze(game.initialFen, history),
    positions,
  );
  const reviews = buildMoveReviews(history, analyses, {
    forcedPlies: onlyLegalMovePlies(history),
    openingsByPly:
      book === null ? new Map() : openingsByPly(game.initialFen, history, book),
  });

  return reviews.flatMap((review) => {
    const { ply, bestMove } = review;
    const before = analysisAtPly(analyses, ply - 1);
    const move = history[ply - 1];
    if (
      review.color !== color ||
      !TRAINED.has(review.classification) ||
      bestMove === null ||
      bestMove === review.uci ||
      before === undefined ||
      move === undefined
    ) {
      return [];
    }
    // O lance anterior entra como preparo, para aparecer destacado.
    const previous = history[ply - 2];
    const fen: Fen = previous?.fenBefore ?? move.fenBefore;
    return [
      {
        itemId: `mistake:${game.id}:${ply}`,
        fen,
        setup: previous === undefined ? [] : [previous.uci],
        solution: [bestMove],
        alternatives: acceptedMoves(before, review),
        gameId: game.id,
        playedAt: playedAt(game),
        review,
        analyses,
      },
    ];
  });
}

export function buildMistakeExercises(
  games: readonly TrainingGameDto[],
  names: readonly string[],
  book: OpeningBook | null = null,
): MistakeExercise[] {
  return games.flatMap((entry) => {
    try {
      return exercisesOfGame(entry, names, book);
    } catch {
      // Uma partida com PGN de origem estragado nao derruba as outras.
      return [];
    }
  });
}
