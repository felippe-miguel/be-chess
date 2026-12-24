import { describe, expect, it } from 'vitest';

import { chessRules } from '@chesslab/chess-core';

import { positionalNotes } from './positional.js';

function notes(fen: string, san: string) {
  const move = chessRules.createGame({ fen }).move(san);
  if (move === null) {
    throw new Error(`lance ilegal no cenario: ${san}`);
  }
  const { merits, flaws } = positionalNotes(move);
  return {
    merits: merits.map((note) => note.id),
    flaws: flaws.map((note) => note.id),
  };
}

describe('positionalNotes: peoes', () => {
  it('notices doubled and isolated pawns', () => {
    expect(notes('4k3/8/8/8/8/3n4/2PP4/4K3 w - - 0 20', 'cxd3').flaws).toContain(
      'doubled',
    );
    expect(notes('4k3/8/8/3p4/4P3/8/3P4/4K3 w - - 0 20', 'exd5').flaws).toContain(
      'isolated',
    );
  });

  it('notices a new passed pawn', () => {
    expect(notes('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 20', 'exd5').merits).toContain(
      'passed',
    );
  });
});

describe('positionalNotes: rei e abertura', () => {
  it('notices the king shield and the lost castling', () => {
    expect(notes('3qk2r/8/8/8/8/8/5PPP/3Q1RK1 w - - 0 20', 'g4').flaws).toContain(
      'shield',
    );
    expect(notes('3qk2r/8/8/8/8/8/8/R2QK2R w KQ - 0 12', 'Ke2').flaws).toContain(
      'castling',
    );
  });

  it('notices an early queen', () => {
    expect(
      notes('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'Qh5').flaws,
    ).toContain('queen');
  });

  it('notices the same piece moved twice', () => {
    expect(
      notes('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3', 'Ng5')
        .flaws,
    ).toContain('twice');
  });
});

describe('positionalNotes: final', () => {
  it('rewards an active king', () => {
    expect(notes('4k3/8/8/8/8/8/4P3/4K3 w - - 0 40', 'Kd2').merits).toContain('king');
  });

  it('rewards the rook behind a passed pawn', () => {
    expect(notes('4k3/8/8/P7/8/8/8/1R2K3 w - - 0 40', 'Ra1').merits).toContain('behind');
  });

  it('rewards a rook on an open file', () => {
    expect(notes('4k3/pp6/8/8/8/8/PP6/R3K3 w - - 0 40', 'Rd1').merits).toContain('file');
  });
});
