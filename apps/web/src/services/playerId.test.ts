import { describe, expect, it } from 'vitest';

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
