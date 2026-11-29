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

  return { mode, humanSide, levelId };
}

export function writePreferences(
  prefs: GamePreferences,
  storage: KeyValueStorage = defaultStorage(),
): void {
  storage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
}
