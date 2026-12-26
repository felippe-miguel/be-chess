/** O app se chamava ChessLab: o que ja estava salvo no navegador muda de chave. */
import { defaultStorage, type KeyValueStorage } from './storage.js';

const NAMES = [
  'appearance',
  'activeGameId',
  'statsName',
  'playerId',
  'preferences',
  'gameRules',
  'sound',
];

export function adoptRenamedKeys(storage: KeyValueStorage = defaultStorage()): void {
  for (const name of NAMES) {
    const value = storage.getItem(`chesslab.${name}`);
    if (value === null) {
      continue;
    }
    if (storage.getItem(`bechess.${name}`) === null) {
      storage.setItem(`bechess.${name}`, value);
    }
    storage.removeItem(`chesslab.${name}`);
  }
}
