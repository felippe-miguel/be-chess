/** O que as rotas de partida compartilham: sessao, acesso, escrita e aviso. */
import type { AccountRepository, GameRepository } from '@chesslab/database';
import type {
  DomainError,
  DomainErrorCode,
  GameRecord,
  MoveRecord,
} from '@chesslab/game-domain';
import type { FastifyRequest } from 'fastify';

import { requireAccount } from './auth/session.js';
import type { GameHub } from './game-hub.js';
import { toSnapshot } from './game-views.js';
import { HttpError } from './http-error.js';

export interface GameRoutesOptions {
  repository: GameRepository & AccountRepository;
  hub: GameHub;
}

export interface GameIdParams {
  id: string;
}

export interface FoundGame {
  game: GameRecord;
  moves: MoveRecord[];
}

const DOMAIN_ERROR_STATUS: Record<DomainErrorCode, number> = {
  INVALID_FEN: 422,
  INVALID_ENGINE_METADATA: 422,
  INVALID_PGN: 422,
  ILLEGAL_MOVE: 422,
  GAME_NOT_IN_PROGRESS: 409,
  INVALID_PLY: 400,
  MOVE_SEQUENCE_CORRUPTED: 500,
  INVALID_TIME_CONTROL: 422,
  GAME_TIMED_OUT: 409,
  NO_FLAG_FALL: 409,
  NOT_YOUR_TURN: 409,
  UNDO_NOT_ALLOWED: 409,
  DRAW_NOT_ALLOWED: 409,
  DRAW_ALREADY_OFFERED: 409,
  NO_DRAW_OFFER: 409,
  ABORT_NOT_ALLOWED: 409,
  ABANDONMENT_NOT_ALLOWED: 409,
  REMATCH_NOT_ALLOWED: 409,
};

/**
 * Converte um `DomainError` no `HttpError` correspondente e lanca.
 * `MOVE_SEQUENCE_CORRUPTED` nao e erro do cliente, e dado invalido ja
 * persistido, por isso vai para o log antes de responder.
 */
export function throwDomainError(request: FastifyRequest, error: DomainError): never {
  if (error.code === 'MOVE_SEQUENCE_CORRUPTED') {
    request.log.error(
      { domainErrorCode: error.code, domainErrorMessage: error.message },
      'Sequencia de lances corrompida: dado invalido ja persistido.',
    );
  }
  throw new HttpError(DOMAIN_ERROR_STATUS[error.code], error.code, error.message);
}

export function concurrentChange(): HttpError {
  return new HttpError(
    409,
    'PLY_CONFLICT',
    'A partida mudou enquanto o pedido era processado. Recarregue e tente de novo.',
  );
}

export function gameAccess({ repository, hub }: GameRoutesOptions) {
  // Toda rota de partida exige sessao (ADR-039).
  async function getPlayerId(request: FastifyRequest): Promise<string> {
    return (await requireAccount(repository, request)).id;
  }

  /** So criador e adversario enxergam a partida; para os demais ela nao existe. */
  async function requireGame(playerId: string, id: string): Promise<FoundGame> {
    const found = await repository.findGame(playerId, id);
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }
    return found;
  }

  /**
   * So para leitura (ADR-052): participante sempre; terceiro, so se encerrada.
   * Escrita usa `requireGame`.
   */
  async function requireViewable(playerId: string, id: string): Promise<FoundGame> {
    const found =
      (await repository.findGame(playerId, id)) ??
      (await repository.findFinishedGame(id));
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }
    return found;
  }

  async function snapshotOf(playerId: string, id: string, now: Date) {
    return toSnapshot(repository, playerId, await requireGame(playerId, id), now);
  }

  /**
   * Dois clientes escrevem na mesma partida: `attempt` le, decide e grava
   * condicionalmente, devolvendo `null` se a partida mudou. Tenta de novo uma vez.
   */
  async function retrying<T>(
    playerId: string,
    id: string,
    attempt: (found: FoundGame) => Promise<T | null>,
  ): Promise<T> {
    for (let turn = 0; turn < 2; turn += 1) {
      const result = await attempt(await requireGame(playerId, id));
      if (result !== null) {
        return result;
      }
    }
    throw concurrentChange();
  }

  return {
    repository,
    hub,
    getPlayerId,
    requireGame,
    requireViewable,
    snapshotOf,
    retrying,
  };
}
