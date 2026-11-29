import { describe, expect, it } from 'vitest';

import { createMemoryStorage } from './storage.js';

describe('createMemoryStorage', () => {
  it('returns null for a key that was never set', () => {
    const storage = createMemoryStorage();
    expect(storage.getItem('missing')).toBeNull();
  });

  it('stores and retrieves a value', () => {
    const storage = createMemoryStorage();
    storage.setItem('key', 'value');
    expect(storage.getItem('key')).toBe('value');
  });

  it('overwrites an existing value', () => {
    const storage = createMemoryStorage();
    storage.setItem('key', 'first');
    storage.setItem('key', 'second');
    expect(storage.getItem('key')).toBe('second');
  });

  it('removes a value', () => {
    const storage = createMemoryStorage();
    storage.setItem('key', 'value');
    storage.removeItem('key');
    expect(storage.getItem('key')).toBeNull();
  });

  it('isolates independent instances', () => {
    const a = createMemoryStorage();
    const b = createMemoryStorage();
    a.setItem('key', 'value');
    expect(b.getItem('key')).toBeNull();
  });
});
