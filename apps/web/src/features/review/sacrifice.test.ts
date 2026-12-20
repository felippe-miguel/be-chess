import { describe, expect, it } from 'vitest';

import type { Fen, Uci } from '@chesslab/chess-core';

import { materialBalanceCp, materialCp, sacrificedCp } from './sacrifice.js';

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

describe('sacrificedCp', () => {
  // Armadilha do Legal: as brancas tomam em e5 com o cavalo e deixam a dama
  // em d1 para o bispo de g4.
  const BEFORE =
    'r2qkbnr/ppp2ppp/2np4/4p3/2B1P1b1/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5' as Fen;
  const AFTER = 'r2qkbnr/ppp2ppp/2np4/4N3/2B1P1b1/8/PPPP1PPP/RNBQK2R b KQkq - 0 5' as Fen;

  it('counts the net material given away once the opponent takes it', () => {
    // Bxd1 cobra a dama (900), mas o lance tinha ganho um peao (100): o que
    // foi entregue, no saldo, sao 800. Contar a dama inteira ignoraria o que
    // o proprio sacrificio capturou.
    const given = sacrificedCp({
      fenBefore: BEFORE,
      fenAfter: AFTER,
      color: 'w',
      opponentBest: 'g4d1' as Uci,
    });

    expect(given).toBe(800);
  });

  it('measures a smaller loss when the opponent takes something else', () => {
    // Nxe5 devolve cavalo por peao: 200 no saldo, nao a dama.
    const given = sacrificedCp({
      fenBefore: BEFORE,
      fenAfter: AFTER,
      color: 'w',
      opponentBest: 'd6e5' as Uci,
    });

    expect(given).toBe(200);
  });

  it('reports a gain, not a sacrifice, when the best reply declines', () => {
    // Qe7 nao toca no material: o peao ganho em e5 fica, e o saldo melhora.
    // Negativo e o que impede sacrificio recusado de virar rotulo.
    const given = sacrificedCp({
      fenBefore: BEFORE,
      fenAfter: AFTER,
      color: 'w',
      opponentBest: 'd8e7' as Uci,
    });

    expect(given).toBe(-100);
  });

  it('returns null when there is no reply to measure', () => {
    expect(
      sacrificedCp({
        fenBefore: BEFORE,
        fenAfter: AFTER,
        color: 'w',
        opponentBest: null,
      }),
    ).toBeNull();
  });

  it('returns null when the reply is not legal in the position', () => {
    expect(
      sacrificedCp({
        fenBefore: BEFORE,
        fenAfter: AFTER,
        color: 'w',
        opponentBest: 'a1a8' as Uci,
      }),
    ).toBeNull();
  });
});

describe('sacrificedCp em posicao que nao carrega', () => {
  it('returns null instead of throwing, keeping the review alive', () => {
    expect(
      sacrificedCp({
        fenBefore: 'nao-e-uma-fen' as Fen,
        fenAfter: 'tambem-nao' as Fen,
        color: 'w',
        opponentBest: 'e2e4' as Uci,
      }),
    ).toBeNull();
  });
});
