import { describe, expect, it } from 'vitest';

import { describeGameSpeed, gameOrigin, playedAt } from './gameOrigin.js';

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

describe('describeGameSpeed', () => {
  const imported = (timeControl: string) =>
    describeGameSpeed({ ...game(`[TimeControl "${timeControl}"]`), timeControl: null });

  it('usa o relogio da partida jogada aqui', () => {
    const clock = { initialMs: 600_000, incrementMs: 0 };
    expect(describeGameSpeed({ ...game(null), timeControl: clock })).toBe('Rapid 10+0');
    expect(describeGameSpeed({ ...game(null), timeControl: null })).toBe('Sem relógio');
  });

  it('le o tempo da importada no PGN', () => {
    expect(imported('180+2')).toBe('Blitz 3+2');
    expect(imported('600')).toBe('Rapid 10+0');
    expect(imported('1/1209600')).toBe('Diária · 14 dias por lance');
    expect(imported('1/86400')).toBe('Diária · 1 dia por lance');
  });

  it('nao inventa ritmo que o PGN nao diz', () => {
    expect(imported('-')).toBeNull();
    expect(describeGameSpeed({ ...game(null, 'ana'), timeControl: null })).toBeNull();
  });
});
