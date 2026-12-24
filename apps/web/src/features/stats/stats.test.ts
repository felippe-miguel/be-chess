import { describe, expect, it } from 'vitest';

import type { GameDto } from '../../services/api.js';
import { computeStats, playerNames } from './stats.js';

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
      null,
    );
    expect(stats.total).toMatchObject({ wins: 1, draws: 1, losses: 1 });
    expect(stats.byColor).toMatchObject([{ wins: 1 }, { draws: 1, losses: 1 }]);
  });

  it('finds the side of an imported game by name', () => {
    const games = [
      game({ whiteName: 'ana', blackName: 'eu', result: '0-1' }),
      game({ whiteName: 'bia', blackName: 'caio' }),
    ];
    expect(computeStats(games, 'eu').total).toMatchObject({ wins: 1, losses: 0 });
  });

  it('leaves out hot-seat and unfinished games', () => {
    const games = [
      game({}),
      game({ playerColor: 'w', status: 'in_progress', result: null }),
      game({ playerColor: 'w', status: 'abandoned', result: null }),
    ];
    expect(computeStats(games, null).total).toMatchObject({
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
      null,
    );
    expect(stats.byTimeControl.map((row) => row.label)).toEqual(['3+2', 'Sem relógio']);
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
