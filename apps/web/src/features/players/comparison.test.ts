import { describe, expect, it } from 'vitest';

import type { GameDto } from '../../services/api.js';
import { compareSides } from './comparison.js';

const game = (
  color: 'w' | 'b',
  mistakes: Record<string, number>,
  counts?: Record<string, number>,
): GameDto =>
  ({
    status: 'finished',
    initialFen: 'x w - - 0 1',
    currentFen: 'x w - - 0 3',
    result: '1-0',
    playerColor: color,
    whiteName: null,
    blackName: null,
    timeControl: null,
    sourcePgn: null,
    createdAt: '2026-01-01',
    accuracy: {
      white: 90,
      black: 60,
      mistakes: { white: mistakes, black: mistakes },
      ...(counts === undefined ? {} : { counts: { white: counts, black: counts } }),
    },
  }) as GameDto;

const NOBODY = { games: [], names: [] };

describe('compareSides', () => {
  it('poe os resultados e as medias dos dois lado a lado', () => {
    const result = compareSides(
      { games: [game('w', {})], names: [] },
      { games: [game('b', {})], names: [] },
    );

    expect(result.games).toEqual({ a: 1, b: 1 });
    expect(result.outcomes.wins).toEqual({
      a: { count: 1, share: 100 },
      b: { count: 0, share: 0 },
    });
    expect(result.score).toEqual({ a: 100, b: 0 });
    expect(result.accuracy).toEqual({ a: 90, b: 60 });
    expect(result.length).toEqual({ a: 2, b: 2 });
    expect(result.openings).toEqual([]);
  });

  it('junta os tipos de erro dos dois, do mais comum ao menos', () => {
    const { mistakes } = compareSides(
      { games: [game('w', { fork: 1 }), game('w', {})], names: [] },
      { games: [game('b', { pin: 2 })], names: [] },
    );

    expect(mistakes.main).toEqual([
      { key: 'pin', label: 'Cravada', a: 0, b: 2 },
      { key: 'fork', label: 'Garfo', a: 0.5, b: 0 },
    ]);
    expect(mistakes.rest).toEqual([]);
    expect(mistakes.max).toBe(2);
  });

  it('recolhe os tipos de erro alem dos cinco mais comuns', () => {
    const kinds = { fork: 6, pin: 5, skewer: 4, other: 3, positional: 2, stalemate: 1 };
    const { mistakes } = compareSides({ games: [game('w', kinds)], names: [] }, NOBODY);

    expect(mistakes.main).toHaveLength(5);
    expect(mistakes.rest.map((bar) => bar.key)).toEqual(['stalemate']);
  });

  it('mede todas as classificacoes na mesma escala, inclusive as recolhidas', () => {
    const { moves } = compareSides(
      { games: [game('w', {}, { best: 4, blunder: 7 })], names: [] },
      NOBODY,
    );

    expect(moves.main.find((bar) => bar.key === 'best')).toMatchObject({ a: 4, b: null });
    expect(moves.main.length + moves.rest.length).toBe(12);
    expect(moves.max).toBe(7);
  });

  it('sem partida nao inventa zero', () => {
    const result = compareSides(NOBODY, NOBODY);

    expect(result.score).toEqual({ a: null, b: null });
    expect(result.accuracy).toEqual({ a: null, b: null });
    expect(result.outcomes.wins.a).toEqual({ count: 0, share: null });
    expect(result.moves.max).toBe(0);
  });
});
