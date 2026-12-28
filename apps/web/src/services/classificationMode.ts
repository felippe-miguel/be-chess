/**
 * O modo de classificacao que a analise abre (ADR-058): salvo na conta, com
 * copia no navegador para quem sai ou joga sem conta. Chave propria pelo mesmo
 * motivo do som: e preferencia de quem usa, nao da partida.
 *
 * Default `mentor`: quem nunca escolheu e, na duvida, iniciante. Conteudo
 * invalido tambem cai nele.
 */
import type { ClassificationMode } from '../features/review/moveLabel.js';
import { defaultStorage, type KeyValueStorage } from './storage.js';

export const CLASSIFICATION_MODE_KEY = 'bechess.classificationMode';

export function readClassificationMode(
  storage: KeyValueStorage = defaultStorage(),
): ClassificationMode {
  return storage.getItem(CLASSIFICATION_MODE_KEY) === 'classic' ? 'classic' : 'mentor';
}

export function writeClassificationMode(
  mode: ClassificationMode,
  storage: KeyValueStorage = defaultStorage(),
): void {
  storage.setItem(CLASSIFICATION_MODE_KEY, mode);
}

/** A conta manda; sem valor conhecido nela, vale o deste navegador. */
export function resolveClassificationMode(
  account: { classificationMode: string | null } | null,
  local: ClassificationMode,
): ClassificationMode {
  const saved = account?.classificationMode;
  return saved === 'classic' || saved === 'mentor' ? saved : local;
}
