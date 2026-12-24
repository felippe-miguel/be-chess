import { describe, expect, it } from 'vitest';

import type { Fen } from '@chesslab/chess-core';

import { materialBalanceCp, materialCp } from './sacrifice.js';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' as Fen;

describe('materialCp', () => {
  it('counts the full army of the starting position', () => {
    // 8 peoes, 2 cavalos, 2 bispos, 2 torres e a dama.
    const expected = 8 * 100 + 2 * 300 + 2 * 300 + 2 * 500 + 900;
    expect(materialCp(STARTING_FEN, 'w')).toBe(expected);
    expect(materialCp(STARTING_FEN, 'b')).toBe(expected);
  });

  it('ignores the king, which never leaves the board', () => {
    const kingsOnly = '4k3/8/8/8/8/8/8/4K3 w - - 0 1' as Fen;
    expect(materialCp(kingsOnly, 'w')).toBe(0);
  });

  it('does not read the fields after the placement', () => {
    // "b" de vez das pretas e "b3" de en passant nao sao bispos.
    const fen = '4k3/8/8/8/8/8/8/4K3 b - b3 0 1' as Fen;
    expect(materialCp(fen, 'b')).toBe(0);
  });
});

describe('materialBalanceCp', () => {
  it('is zero in a symmetric position', () => {
    expect(materialBalanceCp(STARTING_FEN, 'w')).toBe(0);
  });

  it('is positive for the side with more material and negative for the other', () => {
    // Brancas com dama a mais.
    const fen = '4k3/8/8/8/8/8/8/3QK3 w - - 0 1' as Fen;
    expect(materialBalanceCp(fen, 'w')).toBe(900);
    expect(materialBalanceCp(fen, 'b')).toBe(-900);
  });
});
