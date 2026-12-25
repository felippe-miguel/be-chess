import { describe, expect, it } from 'vitest';

import type { GameDto } from '../../services/api.js';
import {
  accuracyHistory,
  classificationTotals,
  computeStats,
  mistakeTotals,
  phaseAverages,
  playerNames,
  topOpenings,
} from './stats.js';

function game(overrides: Partial<GameDto>): GameDto {
  return {
    status: 'finished',
    result: '1-0',
    playerColor: null,
    whiteName: null,
    blackName: null,
    timeControl: null,
    ...overrides,
  } as GameDto;
}

describe('computeStats', () => {
  it('reads the outcome from the side the player had', () => {
    const stats = computeStats(
      [
        game({ playerColor: 'w' }),
        game({ playerColor: 'b' }),
        game({ playerColor: 'b', result: '1/2-1/2' }),
      ],
      [],
    );
    expect(stats.total).toMatchObject({ wins: 1, draws: 1, losses: 1 });
    expect(stats.byColor).toMatchObject([{ wins: 1 }, { draws: 1, losses: 1 }]);
  });

  it('finds the side of an imported game by name', () => {
    const games = [
      game({ whiteName: 'ana', blackName: 'eu', result: '0-1' }),
      game({ whiteName: 'bia', blackName: 'caio' }),
    ];
    expect(computeStats(games, ['eu']).total).toMatchObject({ wins: 1, losses: 0 });
  });

  it('leaves out hot-seat and unfinished games', () => {
    const games = [
      game({}),
      game({ playerColor: 'w', status: 'in_progress', result: null }),
      game({ playerColor: 'w', status: 'abandoned', result: null }),
    ];
    expect(computeStats(games, []).total).toMatchObject({
      wins: 0,
      draws: 0,
      losses: 0,
    });
  });

  it('groups by time control', () => {
    const stats = computeStats(
      [
        game({
          playerColor: 'w',
          timeControl: { initialMs: 180_000, incrementMs: 2000 },
        }),
        game({ playerColor: 'w' }),
      ],
      [],
    );
    expect(stats.byTimeControl.map((row) => row.label)).toEqual(['3+2', 'Sem relógio']);
    expect(stats.bySpeed.map((row) => row.label)).toEqual(['Blitz', 'Sem relógio']);
  });
});

describe('accuracyHistory', () => {
  it('takes your side of each analyzed game, oldest first', () => {
    const accuracy = { white: 90, black: 60 };
    const points = accuracyHistory(
      [
        game({
          id: 'b',
          playerColor: 'b',
          accuracy,
          createdAt: '2026-02-01',
          sourcePgn: null,
        }),
        game({
          id: 'a',
          playerColor: 'w',
          accuracy,
          createdAt: '2026-01-01',
          sourcePgn: null,
        }),
        game({ id: 'sem-analise', playerColor: 'w', sourcePgn: null }),
        game({ id: 'hot-seat', accuracy, sourcePgn: null }),
      ],
      [],
    );
    expect(points.map((point) => [point.id, point.accuracy])).toEqual([
      ['a', 90],
      ['b', 60],
    ]);
  });
});

describe('classificationTotals', () => {
  it('sums only your side of the games that have counts', () => {
    const accuracy = {
      white: 90,
      black: 60,
      counts: { white: { best: 2, mistake: 1 }, black: { blunder: 3 } },
    };
    const totals = classificationTotals(
      [
        game({ playerColor: 'w', accuracy }),
        game({ playerColor: 'b', accuracy }),
        game({ playerColor: 'w', accuracy: { white: 80, black: 80 } }),
        game({ accuracy }),
      ],
      [],
    );
    expect(totals.games).toBe(2);
    expect(totals.counts).toMatchObject({ best: 2, mistake: 1, blunder: 3, good: 0 });
  });
});

describe('fases, erros e aberturas', () => {
  const side = (opening: number | null) => ({
    opening,
    middlegame: null,
    endgame: null,
  });
  const accuracy = {
    white: 80,
    black: 60,
    phases: { white: side(90), black: side(40) },
    mistakes: { white: { fork: 1 }, black: { fork: 2, other: 1 } },
    opening: { eco: 'B90', name: 'Sicilian Defense: Najdorf' },
  };
  const games = [
    game({ playerColor: 'w', accuracy }),
    game({ playerColor: 'b', accuracy }),
    game({ playerColor: 'w', accuracy: { white: 1, black: 1 } }),
  ];

  it('soma so o seu lado', () => {
    expect(phaseAverages(games, [])).toEqual({
      opening: 65,
      middlegame: null,
      endgame: null,
    });
    expect(mistakeTotals(games, [])).toEqual({
      games: 2,
      kinds: [
        { kind: 'fork', count: 3 },
        { kind: 'other', count: 1 },
      ],
    });
    expect(topOpenings(games, [])).toEqual([
      { label: 'Sicilian Defense', games: 2, wins: 1, draws: 0, losses: 1 },
    ]);
  });
});

describe('playerNames', () => {
  it('puts the most frequent name first', () => {
    expect(
      playerNames([
        game({ whiteName: 'ana', blackName: 'eu' }),
        game({ whiteName: 'eu', blackName: 'bia' }),
      ])[0],
    ).toBe('eu');
  });
});
