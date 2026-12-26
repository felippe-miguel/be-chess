import { describe, expect, it } from 'vitest';

import {
  accuracyTrend,
  gridValues,
  ratingDomain,
  shortDate,
  timeFraction,
} from './chart.js';

describe('graficos do perfil', () => {
  it('posiciona no tempo, e no meio quando so ha um instante', () => {
    expect(timeFraction(15, 10, 20)).toBe(0.5);
    expect(timeFraction(10, 10, 10)).toBe(0.5);
  });

  it('arredonda o eixo do rating e limita as linhas', () => {
    expect(ratingDomain([1048, 1500])).toEqual({ min: 1000, max: 1600 });
    expect(gridValues(1000, 1600, 100)).toEqual([1000, 1200, 1400, 1600]);
    expect(gridValues(1200, 1300, 100)).toEqual([1200, 1300]);
  });

  it('compara os ultimos 30 dias com os 30 anteriores', () => {
    const now = Date.parse('2026-03-01T00:00:00Z');
    const point = (playedAt: string, accuracy: number) => ({ playedAt, accuracy });
    const recent = [point('2026-02-20T00:00:00Z', 80), point('2026-02-25T00:00:00Z', 90)];
    expect(accuracyTrend([...recent, point('2026-01-10T00:00:00Z', 70)], now)).toBe(15);
    expect(accuracyTrend(recent, now)).toBeNull();
  });

  it('escreve a data curta', () => {
    expect(shortDate(new Date(2026, 8, 25).getTime())).toBe('25 set');
  });
});
