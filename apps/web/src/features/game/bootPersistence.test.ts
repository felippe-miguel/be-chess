import { describe, expect, it } from 'vitest';

import { decideBoot } from './bootPersistence.js';

describe('decideBoot', () => {
  it('waits when already resumed, regardless of status', () => {
    expect(decideBoot('checking', true)).toBe('wait');
    expect(decideBoot('online', true)).toBe('wait');
    expect(decideBoot('offline', true)).toBe('wait');
  });

  it('waits while the API status is still being checked', () => {
    expect(decideBoot('checking', false)).toBe('wait');
  });

  it('resumes when the API is online', () => {
    expect(decideBoot('online', false)).toBe('resume');
  });

  it('gives up (without finalizing) when the API is offline', () => {
    expect(decideBoot('offline', false)).toBe('give-up');
  });

  it('retoma depois de um offline transitorio (caso de regressao do bug original)', () => {
    // Era exatamente esta sequencia que o bug original impedia: o efeito de
    // boot marcava `bootHandledRef.current = true` ja no 'offline', entao
    // quando a API ficava 'online' pouco depois o efeito nao tentava retomar
    // de novo e a partida parava de ser salva. `decideBoot` precisa decidir
    // 'give-up' no offline (sem marcar nada como concluido) e depois
    // 'resume' quando o mesmo boot (alreadyResumed ainda false) observa a
    // API online.
    expect(decideBoot('offline', false)).toBe('give-up');
    expect(decideBoot('online', false)).toBe('resume');
  });
});
