import { describe, expect, it } from 'vitest';

import type { GameDto } from '../../services/api.js';
import { achievements, isEarned, longestStreak } from './achievements.js';
import { activityGrid, WEEKS } from './activity.js';

const at = (day: number) => new Date(2026, 2, day, 12).getTime();

describe('conquistas', () => {
  it('conta a maior sequencia de dias, sem contar o mesmo dia duas vezes', () => {
    expect(longestStreak([at(1), at(1), at(2), at(3), at(7), at(8)])).toBe(3);
    expect(longestStreak([])).toBe(0);
  });

  it('calcula o progresso e para na meta', () => {
    const win = {
      status: 'finished',
      result: '1-0',
      playerColor: 'w',
      sourcePgn: null,
      timeControl: null,
      createdAt: '2026-03-01T12:00:00Z',
      accuracy: { white: 93.6, black: 50 },
    } as GameDto;
    const found = achievements({
      finished: [win],
      names: [],
      solved: 40,
      tracks: [{ solved: 3, total: 12 }],
    });
    expect(found.filter(isEarned).map((entry) => entry.id)).toEqual([
      'trophy',
      'target',
      'book',
    ]);
    expect(found.find((entry) => entry.id === 'book')?.progress).toBe(25);
    expect(found.find((entry) => entry.id === 'crown')?.progress).toBe(25);
  });
});

describe('mapa de atividade', () => {
  it('termina na semana atual e marca o que ainda nao chegou', () => {
    // 4 de marco de 2026 e uma quarta.
    const grid = activityGrid([at(4), at(4), at(4), at(2)], at(4));
    expect(grid).toHaveLength(7 * WEEKS);
    const week = grid.slice(-7).map((day) => day.level);
    expect(week).toEqual([1, 0, 2, -1, -1, -1, -1]);
  });
});
