/** A aparencia escolhida, lida por todos os tabuleiros. */
import { createContext, useContext } from 'react';

import type { Appearance } from './themes.js';

export interface ThemeState extends Appearance {
  change(patch: Partial<Appearance>): void;
}

export const ThemeContext = createContext<ThemeState>({
  boardTheme: 'classic',
  pieceSet: 'standard',
  change: () => undefined,
});

export function useTheme(): ThemeState {
  return useContext(ThemeContext);
}
