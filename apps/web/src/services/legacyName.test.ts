import { describe, expect, it, vi } from 'vitest';

import type { AccountDto, ProfilePatch } from './api.js';
import { adoptLegacyName, LEGACY_NAME_KEY } from './legacyName.js';
import type { KeyValueStorage } from './storage.js';

function memory(name: string): KeyValueStorage {
  const data = new Map([[LEGACY_NAME_KEY, name]]);
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const account = (importNames: string[]) => ({ importNames }) as AccountDto;

describe('adoptLegacyName', () => {
  it('grava o nome local uma unica vez', async () => {
    const updateProfile = vi.fn(async (patch: ProfilePatch) =>
      account(patch.importNames ?? []),
    );
    const storage = memory('eu');

    const updated = await adoptLegacyName({ updateProfile }, account([]), storage);
    await adoptLegacyName({ updateProfile }, account([]), storage);

    expect(updated.importNames).toEqual(['eu']);
    expect(updateProfile).toHaveBeenCalledTimes(1);
  });

  it('nao mexe em quem ja tem nomes, e guarda o local se a gravacao falhar', async () => {
    const updateProfile = vi.fn(async () => Promise.reject(new Error('offline')));
    const storage = memory('eu');

    await adoptLegacyName({ updateProfile }, account(['outro']), storage);
    expect(updateProfile).not.toHaveBeenCalled();

    await adoptLegacyName({ updateProfile }, account([]), storage);
    expect(storage.getItem(LEGACY_NAME_KEY)).toBe('eu');
  });
});
