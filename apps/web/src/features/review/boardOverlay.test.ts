import { describe, expect, it } from 'vitest';

import type { Fen, Uci } from '@bechess/chess-core';

import { boardOverlay, markEdges, withoutDrawn } from './boardOverlay.js';
import type { MoveReview, PositionAnalysis } from './reviewModel.js';

function review(
  ply: number,
  uci: string,
  classification: MoveReview['classification'],
): MoveReview {
  return {
    ply,
    san: 'e4',
    uci: uci as Uci,
    color: ply % 2 === 1 ? 'w' : 'b',
    cpBefore: 0,
    cpAfter: 0,
    cpl: 0,
    bestMove: 'd2d4' as Uci,
    playedBest: false,
    classification,
    accuracy: 100,
    opening: null,
  };
}

function analysis(ply: number, bestMove: string | null): PositionAnalysis {
  return {
    ply,
    fen: `fen-${ply}` as Fen,
    cpWhitePov: 0,
    bestMove: bestMove as Uci | null,
    candidates: [],
    depth: 12,
  };
}

const SHOWING = { showBestMove: true };

describe('boardOverlay', () => {
  it('is empty before the review has produced anything', () => {
    expect(boardOverlay({ reviews: [], analyses: [], viewPly: 0, ...SHOWING })).toEqual({
      mark: null,
      arrow: null,
    });
  });

  it('marks the destination square of the move that produced the position', () => {
    const overlay = boardOverlay({
      reviews: [review(1, 'e2e4', 'blunder')],
      analyses: [analysis(1, 'g1f3')],
      viewPly: 1,
      ...SHOWING,
    });

    expect(overlay.mark).toEqual({ square: 'e4', classification: 'blunder' });
  });

  it('uses the label of the current mode, falling back to the review', () => {
    const input = {
      reviews: [review(1, 'e2e4', 'blunder')],
      analyses: [],
      viewPly: 1,
      ...SHOWING,
    };

    expect(
      boardOverlay({ ...input, labels: new Map([[1, 'slip' as const]]) }).mark,
    ).toEqual({ square: 'e4', classification: 'slip' });
    expect(boardOverlay({ ...input, labels: new Map() }).mark).toEqual({
      square: 'e4',
      classification: 'blunder',
    });
  });

  it('points the arrow at the best move in the displayed position', () => {
    // E o melhor lance *a partir* dali, nao a alternativa ao lance jogado: as
    // pecas na tela ja sao as de depois do lance.
    const overlay = boardOverlay({
      reviews: [review(1, 'e2e4', 'blunder')],
      analyses: [analysis(1, 'g8f6')],
      viewPly: 1,
      ...SHOWING,
    });

    expect(overlay.arrow).toEqual({ from: 'g8', to: 'f6' });
  });

  it('shows the arrow on the initial position, where no move was played yet', () => {
    const overlay = boardOverlay({
      reviews: [review(1, 'e2e4', 'best')],
      analyses: [analysis(0, 'e2e4')],
      viewPly: 0,
      ...SHOWING,
    });

    expect(overlay.mark).toBeNull();
    expect(overlay.arrow).toEqual({ from: 'e2', to: 'e4' });
  });

  it('hides the arrow but keeps the mark when the preview is off', () => {
    const overlay = boardOverlay({
      reviews: [review(1, 'e2e4', 'mistake')],
      analyses: [analysis(1, 'g8f6')],
      viewPly: 1,
      showBestMove: false,
    });

    expect(overlay.mark).toEqual({ square: 'e4', classification: 'mistake' });
    expect(overlay.arrow).toBeNull();
  });

  it('draws no arrow in a terminal position, where the engine has no move', () => {
    const overlay = boardOverlay({
      reviews: [review(1, 'd8h4', 'best')],
      analyses: [analysis(1, null)],
      viewPly: 1,
      ...SHOWING,
    });

    expect(overlay.arrow).toBeNull();
    expect(overlay.mark).toEqual({ square: 'h4', classification: 'best' });
  });

  it('keeps the promotion piece out of the marked square', () => {
    const overlay = boardOverlay({
      reviews: [review(1, 'e7e8q', 'excellent')],
      analyses: [analysis(1, 'a7a8q')],
      viewPly: 1,
      ...SHOWING,
    });

    expect(overlay.mark).toEqual({ square: 'e8', classification: 'excellent' });
    expect(overlay.arrow).toEqual({ from: 'a7', to: 'a8' });
  });

  it('shows nothing for a ply that was not analysed', () => {
    const overlay = boardOverlay({
      reviews: [review(1, 'e2e4', 'good')],
      analyses: [analysis(1, 'g8f6')],
      viewPly: 7,
      ...SHOWING,
    });

    expect(overlay).toEqual({ mark: null, arrow: null });
  });
});

describe('boardOverlay com destaque de etiqueta', () => {
  const highlight = {
    ply: 4,
    tone: 'bad' as const,
    highlight: { squares: ['e4'], arrow: { from: 'd3', to: 'e4' } },
  };
  const input = {
    reviews: [],
    analyses: [analysis(4, 'd2d4')],
    viewPly: 4,
    showBestMove: true,
    highlight,
  };

  it('shows the squares and the threat next to the best move', () => {
    const overlay = boardOverlay(input);

    expect(overlay.highlight).toEqual({ squares: ['e4'], tone: 'bad' });
    expect(overlay.threat).toEqual({ from: 'd3', to: 'e4' });
    expect(overlay.arrow).toEqual({ from: 'd2', to: 'd4' });
  });

  it('keeps only the threat when both arrows join the same squares', () => {
    const overlay = boardOverlay({ ...input, analyses: [analysis(4, 'd3e4')] });

    expect(overlay.arrow).toBeNull();
    expect(overlay.threat).toEqual({ from: 'd3', to: 'e4' });
  });

  it('ignores a highlight of another ply', () => {
    const overlay = boardOverlay({ ...input, highlight: { ...highlight, ply: 3 } });

    expect(overlay).toEqual({ mark: null, arrow: { from: 'd2', to: 'd4' } });
  });
});

describe('boardOverlay com candidato escolhido', () => {
  it('draws the chosen candidate instead of the best move', () => {
    const overlay = boardOverlay({
      reviews: [],
      analyses: [analysis(4, 'd2d4')],
      viewPly: 4,
      showBestMove: true,
      previewMove: 'g1f3' as Uci,
    });

    expect(overlay.arrow).toEqual({ from: 'g1', to: 'f3' });
  });

  it('draws the chosen candidate even with the preview toggle off', () => {
    const overlay = boardOverlay({
      reviews: [],
      analyses: [analysis(4, 'd2d4')],
      viewPly: 4,
      showBestMove: false,
      previewMove: 'g1f3' as Uci,
    });

    expect(overlay.arrow).toEqual({ from: 'g1', to: 'f3' });
  });

  it('falls back to the best move when no candidate is chosen', () => {
    const overlay = boardOverlay({
      reviews: [],
      analyses: [analysis(4, 'd2d4')],
      viewPly: 4,
      showBestMove: true,
      previewMove: null,
    });

    expect(overlay.arrow).toEqual({ from: 'd2', to: 'd4' });
  });
});

describe('markEdges', () => {
  it('finds the top and right edges as white sees the board', () => {
    expect(markEdges('h8', 'white')).toEqual({ top: true, right: true });
    expect(markEdges('h7', 'white')).toEqual({ top: false, right: true });
    expect(markEdges('d8', 'white')).toEqual({ top: true, right: false });
    expect(markEdges('a1', 'white')).toEqual({ top: false, right: false });
  });

  it('swaps the edges when the board is flipped', () => {
    expect(markEdges('a1', 'black')).toEqual({ top: true, right: true });
    expect(markEdges('h8', 'black')).toEqual({ top: false, right: false });
  });
});

describe('withoutDrawn', () => {
  const best = { startSquare: 'g8', endSquare: 'f6', color: 'blue' };

  it('drops the arrow the user already drew, whatever its color', () => {
    expect(withoutDrawn([best], [{ ...best, color: 'orange' }])).toEqual([]);
  });

  it('keeps arrows that share only one of the squares', () => {
    const drawn = [
      { ...best, endSquare: 'h6' },
      { ...best, startSquare: 'd7' },
    ];
    expect(withoutDrawn([best], drawn)).toEqual([best]);
  });
});
