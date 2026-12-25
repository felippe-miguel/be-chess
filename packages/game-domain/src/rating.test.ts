import { STARTING_FEN } from '@chesslab/chess-core';
import { describe, expect, it } from 'vitest';

import { computeRatings, type RatedGame } from './rating.js';

const BLITZ = { initialMs: 180_000, incrementMs: 2_000 };

function game(n: number, overrides: Partial<RatedGame> = {}): RatedGame {
  return {
    id: `g${String(n).padStart(3, '0')}`,
    whiteId: 'ana',
    blackId: 'bia',
    result: '1-0',
    timeControl: BLITZ,
    initialFen: STARTING_FEN,
    bothMoved: true,
    endedAt: new Date(Date.UTC(2026, 0, 1, 0, n)),
    ...overrides,
  };
}

describe('computeRatings', () => {
  it('parte de 1200 e segue o Elo, arredondando so na saida', () => {
    const { ratings, history } = computeRatings([game(1), game(2)]);
    // 1a: 1200 x 1200, +-20. 2a: esperado 0,5573, +-17,71.
    expect(ratings.get('ana')?.blitz).toEqual({ rating: 1238, games: 2 });
    expect(ratings.get('bia')?.blitz).toEqual({ rating: 1162, games: 2 });
    expect(ratings.get('ana')?.bullet).toBeNull();
    expect(history.get('ana')?.map((p) => [p.gameId, p.rating, p.delta])).toEqual([
      ['g001', 1220, 20],
      ['g002', 1238, 18],
    ]);
  });

  it('a ordem e a do termino, nao a de entrada', () => {
    const games = [game(1), game(2, { result: '0-1' })];
    expect(computeRatings([...games].reverse())).toEqual(computeRatings(games));
    // 2a: 1220 x 1180, o azarao vence e leva 22,29.
    expect(computeRatings(games).ratings.get('bia')?.blitz?.rating).toBe(1202);
  });

  it('ignora sem relogio, posicao montada, menos de 2 lances e sem resultado', () => {
    const { ratings } = computeRatings([
      game(1, { timeControl: null }),
      game(2, { initialFen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' }),
      game(3, { bothMoved: false }),
      game(4, { result: null }),
    ]);
    expect(ratings.size).toBe(0);
  });

  it('separa os ritmos', () => {
    const { ratings } = computeRatings([
      game(1, { timeControl: { initialMs: 60_000, incrementMs: 0 } }),
      game(2, { timeControl: { initialMs: 600_000, incrementMs: 0 } }),
    ]);
    expect(ratings.get('ana')).toEqual({
      bullet: { rating: 1220, games: 1 },
      blitz: null,
      rapid: { rating: 1220, games: 1 },
    });
  });

  it('K cai de 40 para 20 depois de 30 partidas, por jogador', () => {
    const draws = Array.from({ length: 30 }, (_, n) => game(n, { result: '1/2-1/2' }));
    const { ratings } = computeRatings([...draws, game(31, { blackId: 'eva' })]);
    expect(ratings.get('ana')?.blitz?.rating).toBe(1210);
    expect(ratings.get('eva')?.blitz?.rating).toBe(1180);
  });
});
