import { describe, expect, it } from 'vitest';

import { chessRules } from '@chesslab/chess-core';

import { attackedSquares, isAttackedBy, pieceAt } from './attacks.js';

function boardOf(placement: string) {
  return chessRules.createGame({ fen: `${placement} w - - 0 1` }).board();
}

describe('attackedSquares', () => {
  it('points pawns forward, and forward depends on the color', () => {
    const board = boardOf('4k3/8/8/3p4/3P4/8/8/4K3');
    expect([...attackedSquares(board, 'd4')].sort()).toEqual(['c5', 'e5']);
    expect([...attackedSquares(board, 'd5')].sort()).toEqual(['c4', 'e4']);
  });

  it('keeps a knight in the corner inside the board', () => {
    const board = boardOf('4k3/8/8/8/8/8/8/N3K3');
    expect([...attackedSquares(board, 'a1')].sort()).toEqual(['b3', 'c2']);
  });

  it('stops a slider at the first piece, which is attacked too', () => {
    const board = boardOf('4k3/8/8/8/p7/8/8/R3K3');
    expect([...attackedSquares(board, 'a1')].sort()).toEqual([
      'a2',
      'a3',
      'a4',
      'b1',
      'c1',
      'd1',
      'e1',
    ]);
  });

  it('is empty for an empty square', () => {
    expect(attackedSquares(boardOf('4k3/8/8/8/8/8/8/4K3'), 'd4')).toEqual([]);
  });
});

describe('isAttackedBy', () => {
  it('tells which side covers the square', () => {
    const board = boardOf('4k3/8/8/3p4/8/8/8/4K3');
    expect(isAttackedBy(board, 'e4', 'b')).toBe(true);
    expect(isAttackedBy(board, 'e4', 'w')).toBe(false);
  });
});

describe('pieceAt', () => {
  it('reads the piece in algebraic coordinates', () => {
    const board = boardOf('4k3/8/8/8/8/8/8/N3K3');
    expect(pieceAt(board, 'a1')).toEqual({ type: 'n', color: 'w' });
    expect(pieceAt(board, 'a8')).toBeNull();
  });
});
