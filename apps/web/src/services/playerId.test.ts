import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMemoryStorage } from './storage.js';
import { getOrCreatePlayerId, PLAYER_ID_KEY } from './playerId.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('getOrCreatePlayerId', () => {
  it('creates a valid UUID on the first call and persists it', () => {
    const storage = createMemoryStorage();
    const id = getOrCreatePlayerId(storage);
    expect(id).toMatch(UUID_PATTERN);
    expect(storage.getItem(PLAYER_ID_KEY)).toBe(id);
  });

  it('is stable across calls', () => {
    const storage = createMemoryStorage();
    const first = getOrCreatePlayerId(storage);
    const second = getOrCreatePlayerId(storage);
    expect(second).toBe(first);
  });

  it('discards and replaces a corrupted stored value', () => {
    const storage = createMemoryStorage();
    storage.setItem(PLAYER_ID_KEY, 'not-a-uuid');
    const id = getOrCreatePlayerId(storage);
    expect(id).toMatch(UUID_PATTERN);
    expect(id).not.toBe('not-a-uuid');
    expect(storage.getItem(PLAYER_ID_KEY)).toBe(id);
  });
});

describe('getOrCreatePlayerId sem secure context', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Fora de secure context (HTTP simples, host que nao e localhost) o
  // navegador nao expoe crypto.randomUUID — so getRandomValues. Ver o
  // fallback em playerId.ts.
  it('gera UUID v4 valido quando crypto.randomUUID nao existe', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    });
    expect(globalThis.crypto.randomUUID).toBeUndefined();

    const storage = createMemoryStorage();
    const id = getOrCreatePlayerId(storage);

    expect(id).toMatch(UUID_PATTERN);
    expect(id[14]).toBe('4');
    expect('89ab').toContain(id[19]);
    expect(storage.getItem(PLAYER_ID_KEY)).toBe(id);
  });
});
