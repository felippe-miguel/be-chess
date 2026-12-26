import { describe, expect, it } from 'vitest';

import { ACTIVE_GAME_KEY } from './activeGame.js';
import { adoptRenamedKeys } from './renamedKeys.js';
import { createMemoryStorage } from './storage.js';

describe('adoptRenamedKeys', () => {
  it('moves what was saved under the old name, without overwriting the new', () => {
    const storage = createMemoryStorage();
    storage.setItem('chesslab.activeGameId', 'old-game');
    storage.setItem('chesslab.sound', 'off');
    storage.setItem('bechess.sound', 'on');

    adoptRenamedKeys(storage);

    expect(storage.getItem(ACTIVE_GAME_KEY)).toBe('old-game');
    expect(storage.getItem('bechess.sound')).toBe('on');
    expect(storage.getItem('chesslab.activeGameId')).toBeNull();
    expect(storage.getItem('chesslab.sound')).toBeNull();
  });
});
