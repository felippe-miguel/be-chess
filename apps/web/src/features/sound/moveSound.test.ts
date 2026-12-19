import { describe, expect, it } from 'vitest';

import type { AppliedMove } from '@chesslab/chess-core';

import { soundForMove, soundForPly } from './moveSound.js';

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

describe('soundForPly', () => {
  const history = [
    move({ ply: 1 }),
    move({ ply: 2, isCapture: true }),
    move({ ply: 3, isCastle: true }),
  ];

  it('nao toca nada na posicao inicial', () => {
    expect(soundForPly(history, 0, false)).toBeNull();
  });

  it('toca o lance que produziu a posicao exibida', () => {
    expect(soundForPly(history, 1, false)).toBe('move');
    expect(soundForPly(history, 2, false)).toBe('capture');
    expect(soundForPly(history, 3, false)).toBe('castle');
  });

  it('nao toca fim de partida no meio do historico', () => {
    expect(soundForPly(history, 2, true)).toBe('capture');
  });

  it('toca fim de partida so no ultimo ply', () => {
    expect(soundForPly(history, 3, true)).toBe('game-end');
  });

  it('nao toca nada num ply fora do historico', () => {
    expect(soundForPly(history, 9, false)).toBeNull();
  });

  it('nao toca nada com historico vazio', () => {
    expect(soundForPly([], 0, true)).toBeNull();
  });
});
