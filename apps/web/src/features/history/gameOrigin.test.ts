import { describe, expect, it } from 'vitest';

import { gameOrigin, playedAt } from './gameOrigin.js';

const game = (sourcePgn: string | null, whiteName: string | null = null) => ({
  sourcePgn,
  whiteName,
  blackName: null,
  createdAt: '2026-12-24T10:00:00.000Z',
});

describe('gameOrigin', () => {
  it('reconhece chess.com e lichess pelo cabecalho', () => {
    expect(gameOrigin(game('[Site "Chess.com"]\n\n1. e4'))).toBe('Chess.com');
    expect(gameOrigin(game('[Site "https://lichess.org/abc"]'))).toBe('Lichess');
  });

  it('distingue importada de jogada aqui', () => {
    expect(gameOrigin(game('[Site "?"]'))).toBe('Importada');
    expect(gameOrigin(game(null, 'ana'))).toBe('Importada');
    expect(gameOrigin(game(null))).toBeNull();
  });
});

describe('playedAt', () => {
  it('usa a data do PGN e cai na de criacao sem ela', () => {
    expect(playedAt(game('[UTCDate "2026.03.05"]\n[UTCTime "21:30:00"]'))).toBe(
      '2026-03-05T21:30:00Z',
    );
    expect(playedAt(game('[Date "????.??.??"]'))).toBe('2026-12-24T10:00:00.000Z');
  });
});
