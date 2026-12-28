/**
 * Categoria de um lance no modo Mentor (ADR-058). Puro (ADR-008).
 */
import { chessRules } from '@bechess/chess-core';
import type { Color } from '@bechess/chess-core';

import { winDrop } from './classification.js';
import { materialStakes, mateFor } from './coach.js';
import type { ClassificationMode, MentorLabel, MoveLabel } from './moveLabel.js';
import { analysisAtPly, type MoveReview, type PositionAnalysis } from './reviewModel.js';

/** Queda de chance de vitoria, em pontos, acima da qual o lance e cada coisa. */
const DISASTER_DROP = 20;
const SLIP_DROP = 10;
/** Sobra tolerada para o lance contar como so devolver o erro do adversario. */
const RETURNED_GIFT_DROP = 5;

/** Material perdido, em centipeoes: peca leve, e dama ou torre ja descontado o troco. */
const MINOR_LOSS_CP = 200;
const MAJOR_LOSS_CP = 400;
/** A avaliacao precisa cair ao menos esta fracao do material: sacrificio nao conta. */
const CONFIRMED_SHARE = 0.5;

export function mentorCategory(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
): MentorLabel {
  const { classification } = review;
  if (classification === 'book') {
    return 'book';
  }
  if (classification === 'forced') {
    return 'solid';
  }
  // A melhor jogada nunca e culpa de quem a fez, mesmo que o mate ja viesse.
  if (!review.playedBest) {
    const fault = faultOf(review, analyses);
    if (fault !== null) {
      return fault;
    }
  }

  if (classification === 'brilliant') {
    return 'legendary';
  }
  if (classification === 'great') {
    return 'outstanding';
  }
  return classification === 'best' ? 'best' : 'solid';
}

function faultOf(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
): 'slip' | 'disaster' | null {
  const { color, cpBefore, cpAfter } = review;
  const opponent: Color = color === 'w' ? 'b' : 'w';
  if (mateFor(cpBefore, opponent) === null && mateFor(cpAfter, opponent) !== null) {
    return 'disaster';
  }

  const loss = confirmedLoss(review, analyses);
  if (loss.isMajor) {
    return 'disaster';
  }

  const drop = winDrop(cpBefore, cpAfter, color);
  if (drop > DISASTER_DROP) {
    return returnedGift(review, analyses) ? 'slip' : 'disaster';
  }
  return drop > SLIP_DROP || loss.cp >= MINOR_LOSS_CP ? 'slip' : null;
}

interface Loss {
  readonly cp: number;
  /** Foi dama, torre ou promocao: cavalo e peao somam o mesmo, e nao contam. */
  readonly isMajor: boolean;
}

const NO_LOSS: Loss = { cp: 0, isMajor: false };

/** Material que o lance perdeu e que a avaliacao confirma. */
function confirmedLoss(review: MoveReview, analyses: readonly PositionAnalysis[]): Loss {
  // Sem o teto de `clampCp`: perder a dama com +15 ainda precisa aparecer.
  const swing = review.cpBefore - review.cpAfter;
  const evalLoss = review.color === 'w' ? swing : -swing;
  // `materialStakes` rejoga linhas; abaixo deste piso nada seria confirmado.
  if (evalLoss < MINOR_LOSS_CP * CONFIRMED_SHARE) {
    return NO_LOSS;
  }
  const loss = materialLoss(review, analyses);
  return evalLoss >= loss.cp * CONFIRMED_SHARE ? loss : NO_LOSS;
}

/**
 * `labelsByPly` roda de novo a cada posicao analisada: cada lance so e rejogado
 * uma vez enquanto as duas analises dele forem os mesmos objetos.
 */
const lossCache = new WeakMap<
  PositionAnalysis,
  { before: PositionAnalysis; loss: Loss }
>();

function materialLoss(review: MoveReview, analyses: readonly PositionAnalysis[]): Loss {
  const before = analysisAtPly(analyses, review.ply - 1);
  const after = analysisAtPly(analyses, review.ply);
  if (before === undefined || after === undefined) {
    return NO_LOSS;
  }
  const cached = lossCache.get(after);
  if (cached?.before === before) {
    return cached.loss;
  }
  const { lost, lostCp } = materialStakes(review, analyses);
  const captured = lost?.event.captured;
  const loss: Loss = {
    cp: lostCp,
    isMajor:
      lostCp >= MAJOR_LOSS_CP &&
      (captured === 'q' || captured === 'r' || lost?.event.promotion !== undefined),
  };
  lossCache.set(after, { before, loss });
  return loss;
}

/** O adversario errou e o lance so devolveu o presente. Afogar o rei nao conta. */
function returnedGift(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
): boolean {
  const previous = analysisAtPly(analyses, review.ply - 2);
  const after = analysisAtPly(analyses, review.ply);
  return (
    previous !== undefined &&
    after !== undefined &&
    winDrop(previous.cpWhitePov, review.cpAfter, review.color) <= RETURNED_GIFT_DROP &&
    chessRules.createGame({ fen: after.fen }).snapshot().reason !== 'stalemate'
  );
}

/** O rotulo de cada lance no modo pedido. */
export function labelsByPly(
  mode: ClassificationMode,
  reviews: readonly MoveReview[],
  analyses: readonly PositionAnalysis[],
): ReadonlyMap<number, MoveLabel> {
  return new Map(
    reviews.map((review) => [
      review.ply,
      mode === 'classic' ? review.classification : mentorCategory(review, analyses),
    ]),
  );
}
