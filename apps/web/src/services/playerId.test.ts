import { describe, expect, it } from 'vitest';

import { createMemoryStorage } from './storage.js';
import { PLAYER_ID_KEY, readLegacyPlayerId } from './playerId.js';

const ID = '11111111-1111-4111-8111-111111111111';

describe('readLegacyPlayerId', () => {
  it('le o id gravado antes das contas', () => {
    const storage = createMemoryStorage();
    storage.setItem(PLAYER_ID_KEY, ID);
    expect(readLegacyPlayerId(storage)).toBe(ID);
  });

  it('nao cria id num navegador novo', () => {
    const storage = createMemoryStorage();
    expect(readLegacyPlayerId(storage)).toBeNull();
    expect(storage.getItem(PLAYER_ID_KEY)).toBeNull();
  });

  it('ignora um valor corrompido', () => {
    const storage = createMemoryStorage();
    storage.setItem(PLAYER_ID_KEY, 'not-a-uuid');
    expect(readLegacyPlayerId(storage)).toBeNull();
  });
});
