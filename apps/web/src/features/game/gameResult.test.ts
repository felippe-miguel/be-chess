import { describe, expect, it } from 'vitest';

import { describeEnd, endedOffBoard } from './gameResult.js';

describe('describeEnd', () => {
  it('diz quem venceu e por que', () => {
    expect(describeEnd('1-0', 'resignation')).toBe(
      'As pretas desistiram. Vitoria das brancas.',
    );
    expect(describeEnd('0-1', 'abandonment')).toBe(
      'Partida abandonada. Vitoria das pretas.',
    );
    expect(describeEnd('1/2-1/2', 'agreement')).toBe('Empate por acordo.');
    expect(describeEnd('0-1', 'timeout')).toBe('Tempo esgotado! As pretas venceram.');
    expect(describeEnd('1/2-1/2', 'timeout')).toContain('Empate');
    expect(describeEnd('0-1', null)).toBe('Vitória das pretas.');
  });
});

describe('endedOffBoard', () => {
  it('so vale para partida terminada por fora do tabuleiro', () => {
    for (const resultReason of [
      null,
      'timeout',
      'resignation',
      'agreement',
      'abandonment',
    ] as const) {
      expect(endedOffBoard({ status: 'finished', resultReason })).toBe(true);
    }
    expect(endedOffBoard({ status: 'finished', resultReason: 'checkmate' })).toBe(false);
    expect(endedOffBoard({ status: 'in_progress', resultReason: null })).toBe(false);
    expect(endedOffBoard(null)).toBe(false);
  });
});
