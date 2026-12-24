import { describe, expect, it } from 'vitest';

import { STARTING_FEN } from '@chesslab/chess-core';

import { clockAtPly, materialSummary } from './material.js';

describe('materialSummary', () => {
  it('has nothing to show in the starting position', () => {
    expect(materialSummary(STARTING_FEN, 'w')).toEqual({ captured: [], advantage: 0 });
  });

  it('counts captured pieces and gives the advantage to one side only', () => {
    // Pretas sem a dama; brancas sem um cavalo.
    const fen = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1';
    expect(materialSummary(fen, 'w')).toEqual({
      captured: [{ piece: 'q', count: 1 }],
      advantage: 6,
    });
    expect(materialSummary(fen, 'b')).toEqual({
      captured: [{ piece: 'n', count: 1 }],
      advantage: 0,
    });
  });

  it('does not report a promoted pawn as captured', () => {
    // Brancas: um peao virou a segunda dama, no lugar da torre de a1.
    const fen = 'rnbqkbnr/pppppppp/8/8/8/8/1PPPPPPP/QNBQKBNR w Kkq - 0 1';
    expect(materialSummary(fen, 'b').captured).toEqual([{ piece: 'r', count: 1 }]);
  });
});

describe('clockAtPly', () => {
  const history = [{ color: 'w' }, { color: 'b' }, { color: 'w' }] as const;
  const clocks = [59_000, 58_000, 40_000];

  it('takes the last clock of that side up to the viewed ply', () => {
    expect(clockAtPly(clocks, history, 2, 'w')).toBe(59_000);
    expect(clockAtPly(clocks, history, 3, 'w')).toBe(40_000);
    expect(clockAtPly(clocks, history, 3, 'b')).toBe(58_000);
  });

  it('is null before the first move of that side', () => {
    expect(clockAtPly(clocks, history, 1, 'b')).toBeNull();
  });
});
