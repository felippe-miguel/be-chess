/** Temas de tabuleiro e de pecas: lista, padrao e copia local (puro, ADR-008). */
import { defaultStorage, type KeyValueStorage } from '../../services/storage.js';

/** O primeiro e o padrao de quem nunca escolheu. */
export const BOARD_THEMES = [
  { id: 'green', label: 'Verde', light: '#eeeed2', dark: '#769656' },
  { id: 'classic', label: 'Madeira', light: '#f0d9b5', dark: '#b58863' },
  { id: 'blue', label: 'Azul', light: '#dee3e6', dark: '#5b83a6' },
  { id: 'purple', label: 'Roxo', light: '#e8e0f0', dark: '#8266a8' },
  { id: 'gray', label: 'Cinza', light: '#dcdcdc', dark: '#7d8288' },
  { id: 'coral', label: 'Coral', light: '#f7e1d3', dark: '#c1705a' },
] as const;

export const PIECE_SETS = [
  { id: 'standard', label: 'Padrão' },
  { id: 'sepia', label: 'Sépia' },
  { id: 'simple', label: 'Simples' },
  { id: 'pixel', label: 'Pixel' },
] as const;

export type BoardTheme = (typeof BOARD_THEMES)[number];
export type PieceSetId = (typeof PIECE_SETS)[number]['id'];

export interface Appearance {
  boardTheme: string;
  pieceSet: string;
}

export const APPEARANCE_KEY = 'bechess.appearance';

export function boardThemeOf(id: string): BoardTheme {
  return BOARD_THEMES.find((theme) => theme.id === id) ?? BOARD_THEMES[0];
}

export function pieceSetOf(id: string): PieceSetId {
  return PIECE_SETS.find((set) => set.id === id)?.id ?? PIECE_SETS[0].id;
}

export function readAppearance(storage: KeyValueStorage = defaultStorage()): Appearance {
  let stored: Partial<Record<keyof Appearance, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(storage.getItem(APPEARANCE_KEY) ?? 'null');
    if (typeof parsed === 'object' && parsed !== null) {
      stored = parsed;
    }
  } catch {
    // Conteudo corrompido cai no padrao.
  }
  const { boardTheme, pieceSet } = stored;
  return {
    boardTheme: boardThemeOf(typeof boardTheme === 'string' ? boardTheme : '').id,
    pieceSet: pieceSetOf(typeof pieceSet === 'string' ? pieceSet : ''),
  };
}

export function writeAppearance(
  appearance: Appearance,
  storage: KeyValueStorage = defaultStorage(),
): void {
  storage.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
}

/** A conta manda; sem valor nela, o que esta neste navegador. */
export function resolveAppearance(
  account: { boardTheme: string | null; pieceSet: string | null } | null,
  local: Appearance,
): Appearance {
  return {
    boardTheme: boardThemeOf(account?.boardTheme ?? local.boardTheme).id,
    pieceSet: pieceSetOf(account?.pieceSet ?? local.pieceSet),
  };
}
