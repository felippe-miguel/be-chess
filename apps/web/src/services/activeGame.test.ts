import { describe, expect, it } from 'vitest';

import { createMemoryStorage } from './storage.js';
import {
  ACTIVE_GAME_KEY,
  clearActiveGameId,
  readActiveGameId,
  writeActiveGameId,
} from './activeGame.js';

describe('activeGame storage', () => {
  it('returns null when nothing was written', () => {
    const storage = createMemoryStorage();
    expect(readActiveGameId(storage)).toBeNull();
  });

  it('writes and reads back an id', () => {
    const storage = createMemoryStorage();
    writeActiveGameId('game-1', storage);
    expect(readActiveGameId(storage)).toBe('game-1');
    expect(storage.getItem(ACTIVE_GAME_KEY)).toBe('game-1');
  });

  it('overwrites a previously written id', () => {
    const storage = createMemoryStorage();
    writeActiveGameId('game-1', storage);
    writeActiveGameId('game-2', storage);
    expect(readActiveGameId(storage)).toBe('game-2');
  });

  it('clears the stored id', () => {
    const storage = createMemoryStorage();
    writeActiveGameId('game-1', storage);
    clearActiveGameId(storage);
    expect(readActiveGameId(storage)).toBeNull();
  });
});
