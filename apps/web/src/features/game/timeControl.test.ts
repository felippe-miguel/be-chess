import { describe, expect, it } from 'vitest';

import {
  choiceForTimeControl,
  describeTimeControl,
  resolveTimeControl,
  rhythmOf,
  TIME_CONTROL_IDS,
} from './timeControl.js';

const custom = (customMinutes: string, customIncrement: string) =>
  resolveTimeControl({
    timeControlPresetId: 'custom',
    customMinutes,
    customIncrement,
  });

describe('resolveTimeControl', () => {
  it('converte preset e personalizado para milissegundos', () => {
    expect(
      resolveTimeControl({ ...choiceForTimeControl(null), timeControlPresetId: '15+10' }),
    ).toEqual({ ok: true, timeControl: { initialMs: 900_000, incrementMs: 10_000 } });
    expect(custom('0,25', '180')).toEqual({
      ok: true,
      timeControl: { initialMs: 15_000, incrementMs: 180_000 },
    });
  });

  it.each([
    ['0.2', '0'],
    ['181', '0'],
    ['', '0'],
    ['abc', '0'],
    ['5', '-1'],
    ['5', '181'],
    ['5', ''],
  ])('recusa %s+%s', (minutes, increment) => {
    expect(custom(minutes, increment).ok).toBe(false);
  });
});

describe('rhythmOf', () => {
  it.each([
    [60_000, 0, 'Bullet'],
    [120_000, 1_000, 'Bullet'],
    [180_000, 0, 'Blitz'],
    [300_000, 3_000, 'Blitz'],
    [480_000, 0, 'Rapid'],
  ])('%i+%i e %s', (initialMs, incrementMs, rhythm) => {
    expect(rhythmOf({ initialMs, incrementMs })).toBe(rhythm);
  });

  it('sem relogio nao tem ritmo', () => {
    expect(rhythmOf(null)).toBeNull();
    expect(describeTimeControl(null)).toBe('Sem relógio');
  });
});

describe('choiceForTimeControl', () => {
  it('volta ao mesmo preset', () => {
    for (const id of TIME_CONTROL_IDS.filter((value) => value !== 'custom')) {
      const resolved = resolveTimeControl({
        ...choiceForTimeControl(null),
        timeControlPresetId: id,
      });
      expect(resolved.ok && choiceForTimeControl(resolved.timeControl)).toMatchObject({
        timeControlPresetId: id,
      });
    }
  });

  it('cai no personalizado fora dos presets', () => {
    expect(choiceForTimeControl({ initialMs: 420_000, incrementMs: 0 })).toEqual({
      timeControlPresetId: 'custom',
      customMinutes: '7',
      customIncrement: '0',
    });
  });
});
