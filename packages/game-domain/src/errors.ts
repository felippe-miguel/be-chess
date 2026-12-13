/**
 * Erros do dominio, devolvidos como valor (nunca lancados) pelas funcoes de
 * `game.ts`. O chamador (tipicamente a camada HTTP) traduz `code` para o
 * envelope de erro da API.
 */

export type DomainErrorCode =
  | 'INVALID_FEN'
  | 'INVALID_ENGINE_METADATA'
  | 'GAME_NOT_IN_PROGRESS'
  | 'ILLEGAL_MOVE'
  | 'MOVE_SEQUENCE_CORRUPTED'
  | 'INVALID_PGN'
  | 'INVALID_PLY'
  | 'INVALID_TIME_CONTROL'
  | 'GAME_TIMED_OUT'
  | 'NO_FLAG_FALL';

/** Erro do dominio, com mensagem em portugues voltada para quem le na API. */
export interface DomainError {
  code: DomainErrorCode;
  message: string;
}

/** Resultado de uma operacao do dominio: sucesso com valor, ou erro tipado. */
export type DomainResult<T> = { ok: true; value: T } | { ok: false; error: DomainError };

/** Constroi um `DomainResult` de sucesso. */
export function ok<T>(value: T): DomainResult<T> {
  return { ok: true, value };
}

/** Constroi um `DomainResult` de falha. */
export function fail<T>(code: DomainErrorCode, message: string): DomainResult<T> {
  return { ok: false, error: { code, message } };
}
