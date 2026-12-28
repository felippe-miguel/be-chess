import { describe, expect, it } from 'vitest';

import {
  CLASSIFICATION_MODE_KEY,
  readClassificationMode,
  resolveClassificationMode,
  writeClassificationMode,
} from './classificationMode.js';
import { createMemoryStorage } from './storage.js';

describe('classification mode storage', () => {
  it('defaults to mentor when nothing was written', () => {
    expect(readClassificationMode(createMemoryStorage())).toBe('mentor');
  });

  it('round-trips both modes', () => {
    const storage = createMemoryStorage();
    writeClassificationMode('classic', storage);
    expect(readClassificationMode(storage)).toBe('classic');
    writeClassificationMode('mentor', storage);
    expect(readClassificationMode(storage)).toBe('mentor');
  });

  it('falls back to mentor on invalid content', () => {
    const storage = createMemoryStorage();
    storage.setItem(CLASSIFICATION_MODE_KEY, 'expert');
    expect(readClassificationMode(storage)).toBe('mentor');
  });
});

describe('resolveClassificationMode', () => {
  it('prefers the account over this browser', () => {
    expect(resolveClassificationMode({ classificationMode: 'classic' }, 'mentor')).toBe(
      'classic',
    );
    expect(resolveClassificationMode({ classificationMode: 'mentor' }, 'classic')).toBe(
      'mentor',
    );
  });

  it('uses the local mode without an account or a known value in it', () => {
    expect(resolveClassificationMode(null, 'classic')).toBe('classic');
    expect(resolveClassificationMode({ classificationMode: null }, 'classic')).toBe(
      'classic',
    );
    expect(resolveClassificationMode({ classificationMode: 'expert' }, 'classic')).toBe(
      'classic',
    );
  });
});
