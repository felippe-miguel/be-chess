import { describe, expect, it } from 'vitest';

import { createMemoryStorage } from './storage.js';
import {
  readTurnAlertEnabled,
  TURN_ALERT_KEY,
  writeTurnAlertEnabled,
} from './turnAlertPreference.js';

describe('turn alert preference', () => {
  it('comeca desligado quando nada foi gravado', () => {
    const storage = createMemoryStorage();
    expect(readTurnAlertEnabled(storage)).toBe(false);
  });

  it('liga e desliga', () => {
    const storage = createMemoryStorage();
    writeTurnAlertEnabled(true, storage);
    expect(readTurnAlertEnabled(storage)).toBe(true);
    expect(storage.getItem(TURN_ALERT_KEY)).toBe('on');

    writeTurnAlertEnabled(false, storage);
    expect(readTurnAlertEnabled(storage)).toBe(false);
  });

  it('conteudo invalido cai no default desligado', () => {
    const storage = createMemoryStorage();
    storage.setItem(TURN_ALERT_KEY, 'qualquer-coisa');
    expect(readTurnAlertEnabled(storage)).toBe(false);
  });
});
