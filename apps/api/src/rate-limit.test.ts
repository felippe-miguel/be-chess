import { afterEach, describe, expect, it, vi } from 'vitest';

import { createRateLimiter } from './rate-limit.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('createRateLimiter', () => {
  it('barra depois do teto, por chave, e libera quando a janela passa', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const hit = createRateLimiter(2, 1000);
    hit('a');
    hit('a');
    expect(() => hit('a')).toThrow('Muitos pedidos');
    hit('b');
    vi.setSystemTime(Date.now() + 1000);
    hit('a');
  });

  it('cheio, descarta a chave mais antiga em vez de crescer', () => {
    const hit = createRateLimiter(1, 60_000, 2);
    hit('a');
    hit('b');
    hit('c');
    // `a` saiu do mapa: a contagem dela recomeca, e `c` continua barrada.
    expect(() => hit('c')).toThrow();
    hit('a');
  });
});
