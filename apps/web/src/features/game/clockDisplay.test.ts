import { describe, expect, it } from 'vitest';

import type { ClockDto } from '../../services/api.js';
import {
  acceptsMoveNow,
  describeMissingClock,
  describeTimeout,
  flaggedColorAt,
  flaggedColorFromResult,
  formatClock,
  remainingAt,
  serverClockOffset,
} from './clockDisplay.js';

describe('serverClockOffset', () => {
  const serverNow = '2026-01-01T00:00:10.000Z';
  const serverNowMs = new Date(serverNow).getTime();

  it('is zero when local and server clocks agree', () => {
    expect(serverClockOffset(serverNow, serverNowMs)).toBe(0);
  });

  it('is positive when the server clock is ahead of the local clock', () => {
    expect(serverClockOffset(serverNow, serverNowMs - 2_000)).toBe(2_000);
  });

  it('is negative when the server clock is behind the local clock', () => {
    expect(serverClockOffset(serverNow, serverNowMs + 2_000)).toBe(-2_000);
  });
});

describe('remainingAt', () => {
  const runningSince = '2026-01-01T00:00:00.000Z';
  const runningSinceMs = new Date(runningSince).getTime();

  it('does not discount anything when the clock is stopped', () => {
    const clock: ClockDto = {
      whiteMs: 60_000,
      blackMs: 60_000,
      running: null,
      runningSince: null,
    };
    expect(remainingAt(clock, runningSinceMs + 30_000)).toEqual({
      whiteMs: 60_000,
      blackMs: 60_000,
    });
  });

  it('discounts elapsed time only from the running side (white)', () => {
    const clock: ClockDto = {
      whiteMs: 60_000,
      blackMs: 60_000,
      running: 'w',
      runningSince,
    };
    expect(remainingAt(clock, runningSinceMs + 15_000)).toEqual({
      whiteMs: 45_000,
      blackMs: 60_000,
    });
  });

  it('discounts elapsed time only from the running side (black)', () => {
    const clock: ClockDto = {
      whiteMs: 60_000,
      blackMs: 60_000,
      running: 'b',
      runningSince,
    };
    expect(remainingAt(clock, runningSinceMs + 15_000)).toEqual({
      whiteMs: 60_000,
      blackMs: 45_000,
    });
  });

  it('floors at 0 instead of going negative', () => {
    const clock: ClockDto = {
      whiteMs: 5_000,
      blackMs: 60_000,
      running: 'w',
      runningSince,
    };
    expect(remainingAt(clock, runningSinceMs + 20_000)).toEqual({
      whiteMs: 0,
      blackMs: 60_000,
    });
  });

  it('never reports negative remaining time even if the snapshot itself is negative', () => {
    const clock: ClockDto = {
      whiteMs: -500,
      blackMs: 60_000,
      running: null,
      runningSince: null,
    };
    expect(remainingAt(clock, runningSinceMs)).toEqual({ whiteMs: 0, blackMs: 60_000 });
  });
});

describe('flaggedColorAt', () => {
  const runningSince = '2026-01-01T00:00:00.000Z';
  const runningSinceMs = new Date(runningSince).getTime();

  it('is null when the clock is stopped, no matter the time', () => {
    const clock: ClockDto = {
      whiteMs: 0,
      blackMs: 0,
      running: null,
      runningSince: null,
    };
    expect(flaggedColorAt(clock, runningSinceMs + 1_000_000)).toBeNull();
  });

  it('is null while the running side still has time left', () => {
    const clock: ClockDto = {
      whiteMs: 10_000,
      blackMs: 60_000,
      running: 'w',
      runningSince,
    };
    expect(flaggedColorAt(clock, runningSinceMs + 5_000)).toBeNull();
  });

  it('reports the running side exactly when it hits zero', () => {
    const clock: ClockDto = {
      whiteMs: 10_000,
      blackMs: 60_000,
      running: 'w',
      runningSince,
    };
    expect(flaggedColorAt(clock, runningSinceMs + 10_000)).toBe('w');
  });

  it('reports the running side when it has gone past zero', () => {
    const clock: ClockDto = {
      whiteMs: 60_000,
      blackMs: 10_000,
      running: 'b',
      runningSince,
    };
    expect(flaggedColorAt(clock, runningSinceMs + 50_000)).toBe('b');
  });

  it('never flags the side that is not running, even with no time left', () => {
    const clock: ClockDto = {
      whiteMs: 60_000,
      blackMs: 0,
      running: 'w',
      runningSince,
    };
    expect(flaggedColorAt(clock, runningSinceMs + 1_000)).toBeNull();
  });
});

describe('formatClock', () => {
  it('formats minutes and seconds above the 10s floor', () => {
    expect(formatClock(65_000)).toBe('1:05');
  });

  it('drops the sub-second part above the 10s floor even with a fraction', () => {
    expect(formatClock(70_500)).toBe('1:10');
  });

  it('shows a tenth of a second below 10s', () => {
    expect(formatClock(9_400)).toBe('0:09.4');
  });

  it('does not show a decimal exactly at the 10s boundary', () => {
    expect(formatClock(10_000)).toBe('0:10');
  });

  it('shows "0:00" exactly at the floor', () => {
    expect(formatClock(0)).toBe('0:00');
  });

  it('never formats a negative value', () => {
    expect(formatClock(-500)).toBe('0:00');
  });
});

describe('describeTimeout', () => {
  it('declares black the winner when white flags', () => {
    expect(describeTimeout('w')).toBe('Tempo esgotado! As pretas venceram.');
  });

  it('declares white the winner when black flags', () => {
    expect(describeTimeout('b')).toBe('Tempo esgotado! As brancas venceram.');
  });
});

describe('flaggedColorFromResult', () => {
  it('deriva o lado que caiu a partir do resultado em notacao PGN', () => {
    expect(flaggedColorFromResult('0-1')).toBe('w');
    expect(flaggedColorFromResult('1-0')).toBe('b');
  });

  it('devolve null quando o resultado nao atribui vitoria a ninguem', () => {
    expect(flaggedColorFromResult('1/2-1/2')).toBeNull();
    expect(flaggedColorFromResult(null)).toBeNull();
  });
});

describe('acceptsMoveNow', () => {
  it('partida sem relogio aceita lance em qualquer estado de sincronizacao', () => {
    expect(acceptsMoveNow(false, 'offline')).toBe(true);
    expect(acceptsMoveNow(false, 'syncing')).toBe(true);
    expect(acceptsMoveNow(false, 'synced')).toBe(true);
  });

  it('partida cronometrada recusa lance com o anterior em transito ou offline', () => {
    expect(acceptsMoveNow(true, 'syncing')).toBe(false);
    expect(acceptsMoveNow(true, 'offline')).toBe(false);
  });

  it('partida cronometrada aceita lance com a sincronizacao em dia', () => {
    expect(acceptsMoveNow(true, 'synced')).toBe(true);
    expect(acceptsMoveNow(true, 'idle')).toBe(true);
  });
});

describe('describeMissingClock', () => {
  it('explica a partida sem controle de tempo antes de falar da API', () => {
    // Mesmo com a API no ar, uma partida sem controle de tempo nunca teria
    // relogio: essa causa vem primeiro.
    expect(describeMissingClock(false, true, true)).toContain('nao tem relogio');
    expect(describeMissingClock(false, false, false)).toContain('nao tem relogio');
  });

  it('aponta a API quando a partida tem controle de tempo mas o servidor nao responde', () => {
    expect(describeMissingClock(true, false, true)).toContain('API');
  });

  it('pede a conta quando a API responde mas nao ha sessao', () => {
    expect(describeMissingClock(true, true, false)).toContain('conta');
  });

  it('fala de sincronizacao quando ha controle de tempo e a API esta online', () => {
    expect(describeMissingClock(true, true, true)).toContain('Sincronizando');
  });
});

describe('formatClock: correspondencia', () => {
  it('shows days from one day up and hours from one hour up', () => {
    expect(formatClock(14 * 86_400_000 - 1000)).toBe('13 dias');
    expect(formatClock(86_400_000)).toBe('1 dia');
    expect(formatClock(86_399_000)).toBe('23:59:59');
    expect(formatClock(3_600_000)).toBe('1:00:00');
    expect(formatClock(3_599_000)).toBe('59:59');
  });
});
