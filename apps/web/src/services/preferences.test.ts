import { describe, expect, it } from 'vitest';

import { STRENGTH_LEVELS } from '@chesslab/chess-engine';

import { createMemoryStorage } from './storage.js';
import {
  DEFAULT_GAME_RULES,
  GAME_RULES_KEY,
  PREFERENCES_KEY,
  readGameRules,
  readPreferences,
  writeGameRules,
  writePreferences,
  type GamePreferences,
} from './preferences.js';

const validLevelId = STRENGTH_LEVELS[0]?.id;
if (validLevelId === undefined) {
  throw new Error('STRENGTH_LEVELS esta vazio — teste nao pode escolher um id valido.');
}

describe('preferences storage', () => {
  it('returns null when nothing was written', () => {
    const storage = createMemoryStorage();
    expect(readPreferences(storage)).toBeNull();
  });

  it('round-trips valid preferences', () => {
    const storage = createMemoryStorage();
    const prefs: GamePreferences = {
      mode: 'vs-engine',
      humanSide: 'black',
      levelId: validLevelId,
      liveReview: true,
      allowUndo: false,
    };
    writePreferences(prefs, storage);
    expect(readPreferences(storage)).toEqual(prefs);
    expect(storage.getItem(PREFERENCES_KEY)).not.toBeNull();
  });

  it('returns null for corrupted JSON', () => {
    const storage = createMemoryStorage();
    storage.setItem(PREFERENCES_KEY, '{not valid json');
    expect(readPreferences(storage)).toBeNull();
  });

  it('returns null when "mode" is not a valid GameMode', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ mode: 'co-op', humanSide: 'white', levelId: validLevelId }),
    );
    expect(readPreferences(storage)).toBeNull();
  });

  it('returns null when "humanSide" is not a valid HumanSide', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ mode: 'hotseat', humanSide: 'purple', levelId: validLevelId }),
    );
    expect(readPreferences(storage)).toBeNull();
  });

  it('returns null when "levelId" no longer exists in the ladder', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({
        mode: 'vs-engine',
        humanSide: 'white',
        levelId: 'nivel-que-nao-existe-mais',
      }),
    );
    expect(readPreferences(storage)).toBeNull();
  });

  it('returns null when the stored value is not an object', () => {
    const storage = createMemoryStorage();
    storage.setItem(PREFERENCES_KEY, JSON.stringify('uma string qualquer'));
    expect(readPreferences(storage)).toBeNull();
  });

  it('overwrites previously written preferences', () => {
    const storage = createMemoryStorage();
    writePreferences(
      {
        mode: 'hotseat',
        humanSide: 'white',
        levelId: validLevelId,
        liveReview: false,
        allowUndo: true,
      },
      storage,
    );
    writePreferences(
      {
        mode: 'vs-engine',
        humanSide: 'random',
        levelId: validLevelId,
        liveReview: false,
        allowUndo: true,
      },
      storage,
    );
    expect(readPreferences(storage)).toEqual({
      mode: 'vs-engine',
      humanSide: 'random',
      levelId: validLevelId,
      liveReview: false,
      allowUndo: true,
    });
  });

  it('fills the game rules missing from older preferences', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ mode: 'hotseat', humanSide: 'white', levelId: validLevelId }),
    );
    expect(readPreferences(storage)).toMatchObject(DEFAULT_GAME_RULES);
  });
});

describe('game rules storage', () => {
  it('round-trips and falls back to the default', () => {
    const storage = createMemoryStorage();
    expect(readGameRules(storage)).toEqual(DEFAULT_GAME_RULES);
    writeGameRules({ liveReview: true, allowUndo: false }, storage);
    expect(readGameRules(storage)).toEqual({ liveReview: true, allowUndo: false });
    storage.setItem(GAME_RULES_KEY, '{broken');
    expect(readGameRules(storage)).toEqual(DEFAULT_GAME_RULES);
  });
});
