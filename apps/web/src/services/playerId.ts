/**
 * Id anonimo que o navegador usava antes das contas (ADR-011). Ninguem mais o
 * cria: ele so e lido no registro, para as partidas antigas irem junto para a
 * conta (ADR-039).
 */
import { defaultStorage, type KeyValueStorage } from './storage.js';

export const PLAYER_ID_KEY = 'chesslab.playerId';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `null` quando nunca houve id, ou quando o storage guarda outra coisa. */
export function readLegacyPlayerId(
  storage: KeyValueStorage = defaultStorage(),
): string | null {
  const value = storage.getItem(PLAYER_ID_KEY);
  return value !== null && UUID_PATTERN.test(value) ? value : null;
}
