/**
 * Identidade do jogador no navegador (ADR-011): um UUID gerado no cliente e
 * gravado no storage na primeira visita. Esse id IDENTIFICA o jogador, nao o
 * AUTENTICA — qualquer um que leia o storage pode forjar o header
 * `x-player-id` com outro valor; autenticacao de verdade e tarefa de uma
 * fase futura.
 */
import { defaultStorage, type KeyValueStorage } from './storage.js';

export const PLAYER_ID_KEY = 'chesslab.playerId';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | null): value is string {
  return value !== null && UUID_PATTERN.test(value);
}

/**
 * Le o UUID do jogador, criando e gravando um na primeira visita. Um valor
 * ja gravado que nao seja um UUID valido (storage corrompido, editado a mao)
 * e descartado e substituido — o conteudo do storage nunca e confiavel por
 * si so.
 */
export function getOrCreatePlayerId(storage: KeyValueStorage = defaultStorage()): string {
  const existing = storage.getItem(PLAYER_ID_KEY);
  if (isValidUuid(existing)) {
    return existing;
  }
  const created = crypto.randomUUID();
  storage.setItem(PLAYER_ID_KEY, created);
  return created;
}
