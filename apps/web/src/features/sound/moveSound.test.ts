import { describe, expect, it } from 'vitest';

import type { AppliedMove } from '@chesslab/chess-core';

import { soundForMove } from './moveSound.js';

/** Lance comum e minimo; cada teste muda so o campo que esta em jogo. */
function move(overrides: Partial<AppliedMove> = {}): AppliedMove {
  return {
    ply: 1,
    from: 'e2',
    to: 'e4',
    uci: 'e2e4',
    san: 'e4',
    piece: 'p',
    color: 'w',
    isCapture: false,
    isEnPassant: false,
    isCastle: false,
    isCheck: false,
    isCheckmate: false,
    fenBefore: 'x',
    fenAfter: 'y',
    ...overrides,
  } as AppliedMove;
}

describe('soundForMove', () => {
  it('toca o som comum num lance sem nada de especial', () => {
    expect(soundForMove(move(), false)).toBe('move');
  });

  it('distingue captura, roque e promocao', () => {
    expect(soundForMove(move({ isCapture: true, captured: 'n' }), false)).toBe('capture');
    expect(soundForMove(move({ isCastle: true }), false)).toBe('castle');
    expect(soundForMove(move({ promotion: 'q' }), false)).toBe('promote');
  });

  it('prefere o xeque a qualquer outra caracteristica do lance', () => {
    expect(
      soundForMove(move({ isCheck: true, isCapture: true, promotion: 'q' }), false),
    ).toBe('check');
  });

  it('toca o fim de partida acima de tudo, inclusive do xeque-mate', () => {
    expect(soundForMove(move({ isCheck: true, isCheckmate: true }), true)).toBe(
      'game-end',
    );
    // Afogamento e empate terminam a partida sem xeque nem captura: quem
    // decide e o snapshot, nao as flags do lance.
    expect(soundForMove(move(), true)).toBe('game-end');
  });
});
