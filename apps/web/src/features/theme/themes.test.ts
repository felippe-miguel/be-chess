import { describe, expect, it } from 'vitest';

import type { KeyValueStorage } from '../../services/storage.js';
import {
  APPEARANCE_KEY,
  readAppearance,
  resolveAppearance,
  writeAppearance,
} from './themes.js';

function memory(initial: Record<string, string> = {}): KeyValueStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('aparencia', () => {
  it('grava e le do navegador', () => {
    const storage = memory();
    writeAppearance({ boardTheme: 'green', pieceSet: 'simple' }, storage);
    expect(readAppearance(storage)).toEqual({
      boardTheme: 'green',
      pieceSet: 'simple',
    });
  });

  it('id desconhecido ou conteudo invalido cai no padrao', () => {
    const fallback = { boardTheme: 'green', pieceSet: 'standard' };
    expect(readAppearance(memory({ [APPEARANCE_KEY]: '{' }))).toEqual(fallback);
    expect(resolveAppearance({ boardTheme: 'neon', pieceSet: 'x' }, fallback)).toEqual(
      fallback,
    );
  });

  it('quem nunca escolheu ve o Verde; a escolha antiga continua', () => {
    expect(readAppearance(memory()).boardTheme).toBe('green');
    const chosen = JSON.stringify({ boardTheme: 'classic', pieceSet: 'standard' });
    expect(readAppearance(memory({ [APPEARANCE_KEY]: chosen })).boardTheme).toBe(
      'classic',
    );
  });

  it('a conta manda sobre o navegador, campo a campo', () => {
    expect(
      resolveAppearance(
        { boardTheme: 'blue', pieceSet: null },
        { boardTheme: 'green', pieceSet: 'sepia' },
      ),
    ).toEqual({ boardTheme: 'blue', pieceSet: 'sepia' });
  });
});
