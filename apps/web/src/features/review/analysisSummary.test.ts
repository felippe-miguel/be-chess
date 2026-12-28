import { describe, expect, it } from 'vitest';

import { chessRules } from '@bechess/chess-core';

import { buildAccuracy, completeAccuracy, phaseOf } from './analysisSummary.js';
import { mistakeKind } from './coach.js';
import { INSIGHTS } from './insights.js';
import {
  buildMoveReviews,
  summarizeReviews,
  type PositionAnalysis,
} from './reviewModel.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ROOKS = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w - - 0 30';

describe('phaseOf', () => {
  it('e abertura na teoria ou ate o lance 10', () => {
    expect(phaseOf(ROOKS, 20, false)).toBe('opening');
    expect(phaseOf(ROOKS, 30, true)).toBe('opening');
  });

  it('depois separa final de meio-jogo pelas pecas', () => {
    expect(phaseOf(ROOKS, 59, false)).toBe('endgame');
    expect(phaseOf(START, 21, false)).toBe('middlegame');
  });
});

describe('buildAccuracy', () => {
  // 1. f3 e5 2. g4?? permite Dh4#.
  const game = chessRules.createGame();
  const history = ['f3', 'e5', 'g4'].map((san) => {
    const move = game.move(san);
    if (move === null) {
      throw new Error(san);
    }
    return move;
  });
  const mate = {
    rank: 1,
    uci: 'd8h4',
    san: 'Qh4#',
    cpWhitePov: -100_000,
    continuationSan: ['Qh4#'],
  };
  const analyses: PositionAnalysis[] = [START, ...history.map((m) => m.fenAfter)].map(
    (fen, ply) => ({
      ply,
      fen,
      cpWhitePov: ply === 3 ? -99_999 : 0,
      bestMove: null,
      candidates: ply === 3 ? [mate] : [],
      depth: 12,
    }),
  );
  const openings = new Map([[1, { eco: 'A00', name: 'Barnes Opening' }]]);
  const reviews = buildMoveReviews(history, analyses, { openingsByPly: openings });

  it('leva fases, tipos de erro e abertura', () => {
    const last = reviews[2];
    expect(last && mistakeKind(last, analyses)).toBe('allowed-mate');

    const accuracy = buildAccuracy(
      summarizeReviews(reviews),
      reviews,
      analyses,
      openings,
    );
    expect(accuracy.mistakes).toEqual({ white: { 'allowed-mate': 1 }, black: {} });
    expect(accuracy.phases?.white.opening).toBeLessThan(100);
    expect(accuracy.phases?.white.endgame).toBeNull();
    expect(accuracy.opening).toEqual({ eco: 'A00', name: 'Barnes Opening' });
    expect(accuracy.insights).toBeUndefined();
  });

  it('completa conta as etiquetas de cada lado, sem as neutras', () => {
    const insights = completeAccuracy(reviews, analyses, openings)?.insights;
    expect(insights?.white['allowed-mate']).toBe(1);
    expect(insights?.black['allowed-mate']).toBeUndefined();
    for (const id of Object.keys({ ...insights?.white, ...insights?.black })) {
      expect(INSIGHTS[id]?.tone).not.toBe('neutral');
    }
  });
});
