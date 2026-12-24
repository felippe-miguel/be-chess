/**
 * Preferencias de partida persistidas no storage do navegador (M3 fatia
 * 5b): modo de jogo, lado do humano e nivel de dificuldade escolhidos pelo
 * usuario, para que a proxima partida comece de onde ele deixou.
 *
 * Como qualquer leitura de storage, o conteudo nunca e confiavel por si so
 * (editado a mao, de uma versao antiga do app, com um nivel que saiu do
 * ladder) — `readPreferences` valida campo por campo e devolve `null` em
 * qualquer duvida, nunca lanca.
 */
import { findLevel } from '@chesslab/chess-engine';

import type { GameMode, HumanSide } from '../features/game/gameMode.js';
import { defaultStorage, type KeyValueStorage } from './storage.js';

export const PREFERENCES_KEY = 'chesslab.preferences';

export interface GamePreferences {
  mode: GameMode;
  humanSide: HumanSide;
  levelId: string;
  liveReview: boolean;
  allowUndo: boolean;
}

/** Regras da partida em andamento, separadas do que esta escolhido para a proxima. */
export type GameRules = Pick<GamePreferences, 'liveReview' | 'allowUndo'>;

export const GAME_RULES_KEY = 'chesslab.gameRules';

export const DEFAULT_GAME_RULES: GameRules = { liveReview: false, allowUndo: true };

function parseRules(value: Record<string, unknown>): GameRules {
  const { liveReview, allowUndo } = value;
  return {
    liveReview:
      typeof liveReview === 'boolean' ? liveReview : DEFAULT_GAME_RULES.liveReview,
    allowUndo: typeof allowUndo === 'boolean' ? allowUndo : DEFAULT_GAME_RULES.allowUndo,
  };
}

export function readGameRules(storage: KeyValueStorage = defaultStorage()): GameRules {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(GAME_RULES_KEY) ?? 'null');
    if (typeof parsed === 'object' && parsed !== null) {
      return parseRules(parsed as Record<string, unknown>);
    }
  } catch {
    // Conteudo corrompido cai no default.
  }
  return DEFAULT_GAME_RULES;
}

export function writeGameRules(
  rules: GameRules,
  storage: KeyValueStorage = defaultStorage(),
): void {
  storage.setItem(GAME_RULES_KEY, JSON.stringify(rules));
}

function isGameMode(value: unknown): value is GameMode {
  return value === 'hotseat' || value === 'vs-engine';
}

function isHumanSide(value: unknown): value is HumanSide {
  return value === 'white' || value === 'black' || value === 'random';
}

/** `null` quando nao ha nada gravado ou o conteudo e invalido — nunca lanca. */
export function readPreferences(
  storage: KeyValueStorage = defaultStorage(),
): GamePreferences | null {
  const raw = storage.getItem(PREFERENCES_KEY);
  if (raw === null) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const { mode, humanSide, levelId } = parsed as Record<string, unknown>;

  if (!isGameMode(mode)) {
    return null;
  }
  if (!isHumanSide(humanSide)) {
    return null;
  }
  if (typeof levelId !== 'string' || findLevel(levelId) === undefined) {
    return null;
  }

  const rules = parseRules(parsed as Record<string, unknown>);
  return { mode, humanSide, levelId, ...rules };
}

export function writePreferences(
  prefs: GamePreferences,
  storage: KeyValueStorage = defaultStorage(),
): void {
  storage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
}
