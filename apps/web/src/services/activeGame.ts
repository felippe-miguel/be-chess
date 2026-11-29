/**
 * Id da partida ativa, gravado no storage do navegador para que a aplicacao
 * saiba o que retomar ao recarregar a pagina (M3 fatia 5a).
 */
import { defaultStorage, type KeyValueStorage } from './storage.js';

export const ACTIVE_GAME_KEY = 'chesslab.activeGameId';

/** `null` quando nao ha partida ativa gravada. */
export function readActiveGameId(
  storage: KeyValueStorage = defaultStorage(),
): string | null {
  return storage.getItem(ACTIVE_GAME_KEY);
}

export function writeActiveGameId(
  id: string,
  storage: KeyValueStorage = defaultStorage(),
): void {
  storage.setItem(ACTIVE_GAME_KEY, id);
}

export function clearActiveGameId(storage: KeyValueStorage = defaultStorage()): void {
  storage.removeItem(ACTIVE_GAME_KEY);
}
