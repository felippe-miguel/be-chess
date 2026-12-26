/** A aparencia escolhida, lida por todos os tabuleiros. */
import { createContext, useContext } from 'react';

import { BOARD_THEMES, type Appearance } from './themes.js';

export interface ThemeState extends Appearance {
  change(patch: Partial<Appearance>): void;
}

export const ThemeContext = createContext<ThemeState>({
  boardTheme: BOARD_THEMES[0].id,
  pieceSet: 'standard',
  change: () => undefined,
});

export function useTheme(): ThemeState {
  return useContext(ThemeContext);
}
