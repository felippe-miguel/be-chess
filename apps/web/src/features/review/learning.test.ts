import { describe, expect, it } from 'vitest';

import { chessRules } from '@bechess/chess-core';

import { INSIGHTS } from './insights.js';
import { learningSummary } from './learning.js';
import { buildMoveReviews, type PositionAnalysis } from './reviewModel.js';

/** Partida com avaliacao parada em zero, e a engine "concordando" com cada lance. */
function game(line: string) {
  const chess = chessRules.createGame();
  const history = line.split(' ').map((san) => {
    const move = chess.move(san);
    if (move === null) {
      throw new Error(`lance ilegal no cenario: ${san}`);
    }
    return move;
  });
  const fens = [history[0]?.fenBefore ?? '', ...history.map((move) => move.fenAfter)];
  const analyses: PositionAnalysis[] = fens.map((fen, ply) => {
    const next = history[ply];
    return {
      ply,
      fen,
      cpWhitePov: 0,
      bestMove: next?.uci ?? null,
      candidates:
        next === undefined
          ? []
          : [
              {
                rank: 1,
                uci: next.uci,
                san: next.san,
                cpWhitePov: 0,
                continuationSan: [next.san],
              },
            ],
      depth: 12,
    };
  });
  return { reviews: buildMoveReviews(history, analyses), analyses };
}

describe('learningSummary', () => {
  it('keeps each side apart and reports repeated strengths', () => {
    const { reviews, analyses } = game('Nf3 h6 Nc3 a6');
    const white = learningSummary(reviews, analyses, 'w');
    expect(white.strengths).toEqual([
      { id: 'developed', text: 'Desenvolveu bem as peças', plies: [1, 3] },
    ]);
    expect(white.weaknesses).toEqual([]);
    expect(white.challenge).toBeNull();
    expect(learningSummary(reviews, analyses, 'b').strengths).toEqual([]);
  });

  it('does not conclude from a single ordinary move', () => {
    const { reviews, analyses } = game('Nf3 h6');
    expect(learningSummary(reviews, analyses, 'w')).toEqual({
      strengths: [],
      weaknesses: [],
      challenge: null,
    });
  });

  it('reports one concrete mistake and suggests a challenge', () => {
    const { reviews, analyses } = game('f3 e5 g4 Qh4#');
    const blunder = reviews.map((review) =>
      review.ply === 3
        ? {
            ...review,
            playedBest: false,
            classification: 'blunder' as const,
            cpAfter: -99999,
          }
        : review,
    );
    // A resposta que da o mate ja esta nas analises da posicao seguinte.
    const white = learningSummary(blunder, analyses, 'w');
    expect(white.weaknesses).toEqual([
      { id: 'allowed-mate', text: 'Permitiu um mate', plies: [3] },
    ]);
    expect(white.challenge).not.toBeNull();
    const black = learningSummary(blunder, analyses, 'b');
    expect(black.strengths.map((point) => point.id)).toEqual(['checkmate']);
    for (const point of [...white.weaknesses, ...black.strengths]) {
      expect(INSIGHTS[point.id]).toBeDefined();
    }
  });
});
