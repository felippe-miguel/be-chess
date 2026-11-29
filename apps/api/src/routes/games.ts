/**
 * Endpoints de partida (M3, fatia 4). Toda validacao de xadrez — FEN, lance
 * legal, PGN — passa por `@chesslab/game-domain`; esta rota so faz HTTP:
 * valida o formato de entrada com zod, traduz `DomainError` para o envelope
 * de erro e monta os DTOs de resposta a partir dos `GameRecord`/`MoveRecord`
 * que o repositorio devolve.
 */
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  appendMove,
  exportPgn,
  importPgn,
  prepareGame,
  truncateMoves,
  type DomainError,
  type DomainErrorCode,
  type EngineMetadata,
  type GameRecord,
  type GameStatus,
  type MoveRecord,
  type OpponentType,
} from '@chesslab/game-domain';
import type { Color, GameOutcome, GameOverReason } from '@chesslab/chess-core';
import type { GameRepository } from '@chesslab/database';
import { HttpError } from '../http-error.js';

export interface GameRoutesOptions {
  repository: GameRepository;
}

// --- DTOs de resposta (camelCase, datas como string ISO 8601) -------------

interface GameDto {
  id: string;
  playerId: string;
  opponentType: OpponentType;
  playerColor: Color | null;
  engine: EngineMetadata | null;
  initialFen: string;
  currentFen: string;
  status: GameStatus;
  result: GameOutcome | null;
  resultReason: GameOverReason | null;
  createdAt: string;
  updatedAt: string;
}

interface MoveDto {
  ply: number;
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
}

/** Unico lugar que converte `GameRecord` em `GameDto` (nenhuma rota monta isso na mao). */
function toGameDto(game: GameRecord): GameDto {
  return {
    id: game.id,
    playerId: game.playerId,
    opponentType: game.opponentType,
    playerColor: game.playerColor,
    engine: game.engine,
    initialFen: game.initialFen,
    currentFen: game.currentFen,
    status: game.status,
    result: game.result,
    resultReason: game.resultReason,
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  };
}

function toMoveDto(move: MoveRecord): MoveDto {
  return {
    ply: move.ply,
    uci: move.uci,
    san: move.san,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
  };
}

// --- Identidade do jogador (ADR-011) ---------------------------------------
//
// O header `x-player-id` IDENTIFICA o jogador, nao o AUTENTICA: qualquer
// cliente pode enviar o id de outro jogador e a API nao tem, nesta fase,
// como detectar isso. E uma limitacao aceita pelo ADR-011 — autenticacao de
// verdade e tarefa da Fase 6.

const playerIdHeaderSchema = z.string().uuid();

function getPlayerId(request: FastifyRequest): string {
  const header = request.headers['x-player-id'];
  const value = Array.isArray(header) ? header[0] : header;
  const result = playerIdHeaderSchema.safeParse(value);
  if (!result.success) {
    throw new HttpError(
      400,
      'INVALID_PLAYER_ID',
      'Header "x-player-id" ausente ou nao e um UUID valido.',
    );
  }
  return result.data;
}

// --- Traducao de erro do dominio para o envelope HTTP ----------------------

const DOMAIN_ERROR_STATUS: Record<DomainErrorCode, number> = {
  INVALID_FEN: 422,
  INVALID_ENGINE_METADATA: 422,
  INVALID_PGN: 422,
  ILLEGAL_MOVE: 422,
  GAME_NOT_IN_PROGRESS: 409,
  INVALID_PLY: 400,
  MOVE_SEQUENCE_CORRUPTED: 500,
};

/**
 * Converte um `DomainError` no `HttpError` correspondente e lanca. Mantem o
 * `code` do dominio e a mensagem em portugues que o dominio ja produziu —
 * nenhum texto novo nasce aqui. `MOVE_SEQUENCE_CORRUPTED` nao e erro do
 * cliente, e dado invalido ja persistido (bug nosso), por isso vai para o
 * log antes de responder.
 */
function throwDomainError(request: FastifyRequest, error: DomainError): never {
  if (error.code === 'MOVE_SEQUENCE_CORRUPTED') {
    request.log.error(
      { domainErrorCode: error.code, domainErrorMessage: error.message },
      'Sequencia de lances corrompida: dado invalido ja persistido.',
    );
  }
  throw new HttpError(DOMAIN_ERROR_STATUS[error.code], error.code, error.message);
}

/** Valida `data` contra `schema`; em falha, lanca 400 `VALIDATION_ERROR` com mensagem legivel. */
function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', z.prettifyError(result.error));
  }
  return result.data;
}

// --- Schemas de entrada ------------------------------------------------

const engineMetadataSchema = z.object({
  name: z.string().min(1),
  elo: z.number().int().nullable(),
  level: z.string().min(1),
});

const createGameBodySchema = z.object({
  opponentType: z.enum(['human', 'engine']),
  playerColor: z.enum(['w', 'b']).nullable().default(null),
  engine: engineMetadataSchema.nullable().default(null),
  initialFen: z.string().min(1).optional(),
});

const listGamesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

const appendMoveBodySchema = z.object({
  uci: z.string().min(1),
  expectedPly: z.number().int().min(1).optional(),
});

// `fromPly` nao tem limite inferior aqui de proposito: `fromPly=0` precisa
// cair no 400 `INVALID_PLY` que o dominio (`truncateMoves`) produz, nao num
// 400 `VALIDATION_ERROR` generico do zod.
const truncateMovesQuerySchema = z.object({
  fromPly: z.coerce.number().int(),
});

const importGameBodySchema = z.object({
  pgn: z.string().min(1),
  opponentType: z.enum(['human', 'engine']).default('human'),
  playerColor: z.enum(['w', 'b']).nullable().default(null),
  engine: engineMetadataSchema.nullable().default(null),
});

interface GameIdParams {
  id: string;
}

export const gameRoutes: FastifyPluginAsync<GameRoutesOptions> = async (
  fastify,
  opts,
) => {
  const { repository } = opts;

  fastify.post('/games', async (request, reply) => {
    const playerId = getPlayerId(request);
    const body = parseOrThrow(createGameBodySchema, request.body);

    const prepared = prepareGame({
      opponentType: body.opponentType,
      playerColor: body.playerColor,
      engine: body.engine,
      ...(body.initialFen !== undefined ? { initialFen: body.initialFen } : {}),
    });
    if (!prepared.ok) {
      throwDomainError(request, prepared.error);
    }

    await repository.upsertPlayer(playerId);
    const game = await repository.createGame(playerId, prepared.value);

    reply.status(201);
    return { game: toGameDto(game), moves: [] };
  });

  fastify.get('/games', async (request) => {
    const playerId = getPlayerId(request);
    const query = parseOrThrow(listGamesQuerySchema, request.query);

    const games = await repository.listGames(playerId, {
      limit: query.limit,
      offset: query.offset,
    });

    return { games: games.map(toGameDto) };
  });

  fastify.get<{ Params: GameIdParams }>('/games/:id', async (request, reply) => {
    const playerId = getPlayerId(request);
    const found = await repository.findGame(playerId, request.params.id);
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }

    reply.status(200);
    return { game: toGameDto(found.game), moves: found.moves.map(toMoveDto) };
  });

  fastify.post<{ Params: GameIdParams }>('/games/:id/moves', async (request, reply) => {
    const playerId = getPlayerId(request);
    const body = parseOrThrow(appendMoveBodySchema, request.body);

    const found = await repository.findGame(playerId, request.params.id);
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }
    const { game, moves } = found;

    if (body.expectedPly !== undefined && body.expectedPly !== moves.length + 1) {
      throw new HttpError(
        409,
        'PLY_CONFLICT',
        `Ply esperado pelo cliente (${body.expectedPly}) nao corresponde ao proximo ply da partida (${moves.length + 1}).`,
      );
    }

    const appended = appendMove(game, moves, body.uci);
    if (!appended.ok) {
      throwDomainError(request, appended.error);
    }

    await repository.upsertPlayer(playerId);
    const persisted = await repository.appendMove(
      game.id,
      appended.value.move,
      appended.value.state,
    );
    if (!persisted.ok) {
      throw new HttpError(
        409,
        'PLY_CONFLICT',
        'Outro lance ja foi registrado para este ply.',
      );
    }

    const refreshed = await repository.findGame(playerId, game.id);
    if (refreshed === null) {
      throw new Error('games route: partida desapareceu depois de appendMove.');
    }

    reply.status(201);
    return { move: toMoveDto(persisted.move), game: toGameDto(refreshed.game) };
  });

  fastify.delete<{ Params: GameIdParams }>('/games/:id/moves', async (request, reply) => {
    const playerId = getPlayerId(request);
    const query = parseOrThrow(truncateMovesQuerySchema, request.query);

    const found = await repository.findGame(playerId, request.params.id);
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }
    const { game, moves } = found;

    const truncated = truncateMoves(game, moves, query.fromPly);
    if (!truncated.ok) {
      throwDomainError(request, truncated.error);
    }

    await repository.upsertPlayer(playerId);
    await repository.truncateMoves(game.id, query.fromPly, truncated.value.state);

    const refreshed = await repository.findGame(playerId, game.id);
    if (refreshed === null) {
      throw new Error('games route: partida desapareceu depois de truncateMoves.');
    }

    reply.status(200);
    return { game: toGameDto(refreshed.game), moves: refreshed.moves.map(toMoveDto) };
  });

  // Sem corpo de resposta: a exclusao nao devolve estado nenhum, 204 e o
  // status correto para "deu certo, nao ha nada a mostrar". 404 tambem cobre
  // partida de outro jogador — devolver 403 revelaria que o id existe, so
  // que pertence a outra pessoa.
  fastify.delete<{ Params: GameIdParams }>('/games/:id', async (request, reply) => {
    const playerId = getPlayerId(request);
    const deleted = await repository.deleteGame(playerId, request.params.id);
    if (!deleted) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }

    reply.status(204);
    return null;
  });

  fastify.post('/games/import', async (request, reply) => {
    const playerId = getPlayerId(request);
    const body = parseOrThrow(importGameBodySchema, request.body);

    const imported = importPgn(body.pgn, {
      opponentType: body.opponentType,
      playerColor: body.playerColor,
      engine: body.engine,
    });
    if (!imported.ok) {
      throwDomainError(request, imported.error);
    }

    await repository.upsertPlayer(playerId);
    const { game, moves } = await repository.importGame(
      playerId,
      imported.value.seed,
      imported.value.moves,
    );

    reply.status(201);
    return { game: toGameDto(game), moves: moves.map(toMoveDto) };
  });

  fastify.get<{ Params: GameIdParams }>('/games/:id/pgn', async (request, reply) => {
    const playerId = getPlayerId(request);
    const found = await repository.findGame(playerId, request.params.id);
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }

    const exported = exportPgn(found.game, found.moves);
    if (!exported.ok) {
      throwDomainError(request, exported.error);
    }

    reply.status(200);
    return { pgn: exported.value };
  });
};
