/** Leva para a conta o nome que as estatisticas guardavam so neste navegador. */
import type { AccountDto, ApiClient } from './api.js';
import { defaultStorage, type KeyValueStorage } from './storage.js';

export const LEGACY_NAME_KEY = 'chesslab.statsName';

export async function adoptLegacyName(
  client: Pick<ApiClient, 'updateProfile'>,
  account: AccountDto,
  storage: KeyValueStorage = defaultStorage(),
): Promise<AccountDto> {
  const name = storage.getItem(LEGACY_NAME_KEY);
  if (name === null || account.importNames.length > 0) {
    return account;
  }
  try {
    const updated = await client.updateProfile({ importNames: [name] });
    // Gravado uma vez: outra conta neste navegador nao herda o nome.
    storage.removeItem(LEGACY_NAME_KEY);
    return updated;
  } catch {
    return account;
  }
}
