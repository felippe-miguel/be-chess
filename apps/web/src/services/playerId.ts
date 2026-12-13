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
 * UUID v4 do navegador. `crypto.randomUUID` so existe em SECURE CONTEXT
 * (HTTPS ou localhost): no desktop, em `localhost`, ele existe; servido pelo
 * homelab em `http://chess.home.arpa` ele e `undefined`, e a excecao subia do
 * componente raiz e deixava a pagina em branco. `crypto.getRandomValues`
 * funciona tambem em http, entao o fallback gera o v4 na mao.
 */
function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40; // versao 4
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // variante RFC 4122
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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
  const created = randomUuid();
  storage.setItem(PLAYER_ID_KEY, created);
  return created;
}
