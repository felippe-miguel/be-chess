import { describe, expect, it } from 'vitest';

import {
  applyMoveToClock,
  clockAt,
  flaggedColor,
  initialClock,
  stopClock,
  TIME_CONTROL_PRESETS,
  type ClockState,
  type TimeControl,
  speedOf,
} from './clock.js';

const BULLET: TimeControl = TIME_CONTROL_PRESETS.bullet; // 60_000ms, sem incremento
const BLITZ: TimeControl = TIME_CONTROL_PRESETS.blitz; // 180_000ms, incremento de 2_000ms

const T0 = new Date('2026-01-01T00:00:00Z');
function offset(ms: number): Date {
  return new Date(T0.getTime() + ms);
}

describe('initialClock', () => {
  it('comeca parado, com os dois lados no tempo inicial', () => {
    const clock = initialClock(BULLET);
    expect(clock).toEqual({
      whiteMs: 60_000,
      blackMs: 60_000,
      running: null,
      runningSince: null,
    });
  });
});

describe('clockAt', () => {
  it('com o relogio parado, devolve os valores como estao', () => {
    const clock: ClockState = {
      whiteMs: 40_000,
      blackMs: 50_000,
      running: null,
      runningSince: null,
    };
    expect(clockAt(clock, offset(10_000))).toEqual({ whiteMs: 40_000, blackMs: 50_000 });
  });

  it('com o relogio correndo, desconta o tempo decorrido do lado que corre', () => {
    const clock: ClockState = {
      whiteMs: 40_000,
      blackMs: 50_000,
      running: 'w',
      runningSince: T0,
    };
    expect(clockAt(clock, offset(10_000))).toEqual({ whiteMs: 30_000, blackMs: 50_000 });
  });

  it('tem piso em 0 quando o tempo decorrido estoura o tempo restante', () => {
    const clock: ClockState = {
      whiteMs: 5_000,
      blackMs: 50_000,
      running: 'w',
      runningSince: T0,
    };
    expect(clockAt(clock, offset(20_000))).toEqual({ whiteMs: 0, blackMs: 50_000 });
  });
});

describe('flaggedColor', () => {
  it('nao acusa queda com o relogio parado', () => {
    const clock: ClockState = {
      whiteMs: 0,
      blackMs: 0,
      running: null,
      runningSince: null,
    };
    expect(flaggedColor(clock, offset(1_000))).toBeNull();
  });

  it('so acusa queda do lado que esta correndo', () => {
    const clock: ClockState = {
      whiteMs: 1_000,
      blackMs: 0,
      running: 'w',
      runningSince: T0,
    };
    // pretas estao com 0ms, mas quem corre e brancas, que ainda nao caiu
    expect(flaggedColor(clock, offset(500))).toBeNull();
    // brancas caem apos 1000ms decorridos
    expect(flaggedColor(clock, offset(1_000))).toBe('w');
  });
});

describe('applyMoveToClock', () => {
  it('no primeiro lance, nao debita ninguem, so passa o relogio ao adversario', () => {
    const clock = initialClock(BULLET);
    const next = applyMoveToClock(clock, BULLET, 'w', offset(30_000));
    expect(next).toEqual({
      whiteMs: 60_000,
      blackMs: 60_000,
      running: 'b',
      runningSince: offset(30_000),
    });
  });

  it('nos lances seguintes, desconta o tempo corrido e soma o incremento a quem moveu', () => {
    const clock: ClockState = {
      whiteMs: 60_000,
      blackMs: 60_000,
      running: 'b',
      runningSince: T0,
    };
    // pretas jogam 10s depois, com incremento de blitz (2s)
    const next = applyMoveToClock(clock, BLITZ, 'b', offset(10_000));
    expect(next).toEqual({
      whiteMs: 60_000,
      blackMs: 60_000 - 10_000 + 2_000,
      running: 'w',
      runningSince: offset(10_000),
    });
  });

  it('o incremento vai para quem moveu, nao para o adversario', () => {
    const clock: ClockState = {
      whiteMs: 60_000,
      blackMs: 60_000,
      running: 'w',
      runningSince: T0,
    };
    const next = applyMoveToClock(clock, BLITZ, 'w', offset(5_000));
    expect(next.whiteMs).toBe(60_000 - 5_000 + 2_000);
    expect(next.blackMs).toBe(60_000);
  });
});

describe('stopClock', () => {
  it('congela o relogio, aplicando o tempo decorrido e parando', () => {
    const clock: ClockState = {
      whiteMs: 40_000,
      blackMs: 50_000,
      running: 'w',
      runningSince: T0,
    };
    const stopped = stopClock(clock, offset(10_000));
    expect(stopped).toEqual({
      whiteMs: 30_000,
      blackMs: 50_000,
      running: null,
      runningSince: null,
    });
  });
});

describe('speedOf', () => {
  it('classifica pelo tempo inicial mais 40 incrementos', () => {
    const speed = (minutes: number, increment: number) =>
      speedOf({ initialMs: minutes * 60_000, incrementMs: increment * 1000 });
    expect([speed(1, 0), speed(2, 1), speed(3, 0), speed(5, 3), speed(10, 0)]).toEqual([
      'bullet',
      'bullet',
      'blitz',
      'blitz',
      'rapid',
    ]);
    expect(speed(5, 0)).toBe('blitz');
    expect(speedOf(null)).toBeNull();
  });
});
