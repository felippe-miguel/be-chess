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
  claimTimeout,
  exportPgn,
  importPgn,
  prepareGame,
  resignGame,
  truncateMoves,
  type DomainError,
  type DomainErrorCode,
  type EngineMetadata,
  type GameEndReason,
  type GameRecord,
  type GameStatus,
  type MoveRecord,
  type OpponentType,
} from '@chesslab/game-domain';
import type { Color, GameOutcome } from '@chesslab/chess-core';
import type { AccountRepository, GameRepository } from '@chesslab/database';
import { requireAccount } from '../auth/session.js';
import { HttpError } from '../http-error.js';
import { parseOrThrow } from '../parse.js';

export interface GameRoutesOptions {
  repository: GameRepository & AccountRepository;
}

// --- DTOs de resposta (camelCase, datas como string ISO 8601) -------------

interface TimeControlDto {
  initialMs: number;
  incrementMs: number;
}

interface ClockDto {
  whiteMs: number;
  blackMs: number;
  running: Color | null;
  /** ISO 8601, ou null quando o relogio esta parado. */
  runningSince: string | null;
}

interface GameDto {
  id: string;
  playerId: string;
  opponentType: OpponentType;
  playerColor: Color | null;
  engine: EngineMetadata | null;
  whiteName: string | null;
  blackName: string | null;
  whiteElo: number | null;
  blackElo: number | null;
  sourcePgn: string | null;
  initialFen: string;
  currentFen: string;
  status: GameStatus;
  result: GameOutcome | null;
  resultReason: GameEndReason | null;
  timeControl: TimeControlDto | null;
  clock: ClockDto | null;
  createdAt: string;
  updatedAt: string;
}

interface MoveDto {
  ply: number;
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  clockRemainingMs: number | null;
}

/** Unico lugar que converte `GameRecord` em `GameDto` (nenhuma rota monta isso na mao). */
function toGameDto(game: GameRecord): GameDto {
  return {
    id: game.id,
    playerId: game.playerId,
    opponentType: game.opponentType,
    playerColor: game.playerColor,
    engine: game.engine,
    whiteName: game.whiteName,
    blackName: game.blackName,
    whiteElo: game.whiteElo,
    blackElo: game.blackElo,
    sourcePgn: game.sourcePgn,
    initialFen: game.initialFen,
    currentFen: game.currentFen,
    status: game.status,
    result: game.result,
    resultReason: game.resultReason,
    timeControl: game.timeControl,
    clock:
      game.clock === null
        ? null
        : {
            whiteMs: game.clock.whiteMs,
            blackMs: game.clock.blackMs,
            running: game.clock.running,
            runningSince: game.clock.runningSince?.toISOString() ?? null,
          },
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
    clockRemainingMs: move.clockRemainingMs,
  };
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
  INVALID_TIME_CONTROL: 422,
  GAME_TIMED_OUT: 409,
  NO_FLAG_FALL: 409,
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

// --- Schemas de entrada ------------------------------------------------

const engineMetadataSchema = z.object({
  name: z.string().min(1),
  elo: z.number().int().nullable(),
  level: z.string().min(1),
});

const timeControlSchema = z.object({
  initialMs: z.number().int().positive(),
  incrementMs: z.number().int().min(0),
});

const createGameBodySchema = z.object({
  opponentType: z.enum(['human', 'engine']),
  playerColor: z.enum(['w', 'b']).nullable().default(null),
  engine: engineMetadataSchema.nullable().default(null),
  initialFen: z.string().min(1).optional(),
  timeControl: timeControlSchema.nullable().default(null),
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

// Espelha `PositionAnalysis` do front; os tetos so limitam o tamanho (ADR-044).
const uciSchema = z.string().max(5);
const sanSchema = z.string().max(10);

const accuracySchema = z.number().min(0).max(100);

const countsSchema = z.record(z.string().max(20), z.number().int().min(0));

const saveAnalysisBodySchema = z.object({
  accuracy: z
    .object({
      white: accuracySchema,
      black: accuracySchema,
      counts: z.object({ white: countsSchema, black: countsSchema }).optional(),
    })
    .nullable()
    .default(null),
  positions: z
    .array(
      z.object({
        ply: z.number().int().min(0),
        fen: z.string().max(100),
        cpWhitePov: z.number(),
        bestMove: uciSchema.nullable(),
        depth: z.number().int().min(0),
        candidates: z
          .array(
            z.object({
              rank: z.number().int().min(1),
              uci: uciSchema,
              san: sanSchema,
              cpWhitePov: z.number(),
              continuationSan: z.array(sanSchema).max(40),
            }),
          )
          .max(5),
      }),
    )
    .max(1000),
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

  // Toda rota daqui exige sessao, e a partida so existe para o dono (ADR-039).
  async function getPlayerId(request: FastifyRequest): Promise<string> {
    return (await requireAccount(repository, request)).id;
  }

  fastify.post('/games', async (request, reply) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const body = parseOrThrow(createGameBodySchema, request.body);

    const prepared = prepareGame({
      opponentType: body.opponentType,
      playerColor: body.playerColor,
      engine: body.engine,
      timeControl: body.timeControl,
      ...(body.initialFen !== undefined ? { initialFen: body.initialFen } : {}),
    });
    if (!prepared.ok) {
      throwDomainError(request, prepared.error);
    }

    const game = await repository.createGame(playerId, prepared.value);

    reply.status(201);
    return { game: toGameDto(game), moves: [], serverNow: now.toISOString() };
  });

  fastify.get('/games', async (request) => {
    const playerId = await getPlayerId(request);
    const query = parseOrThrow(listGamesQuerySchema, request.query);

    const games = await repository.listGames(playerId, {
      limit: query.limit,
      offset: query.offset,
    });

    const accuracies = await repository.findAccuracies(games.map((game) => game.id));

    return {
      games: games.map((game) => ({
        ...toGameDto(game),
        accuracy: accuracies.get(game.id) ?? null,
      })),
    };
  });

  fastify.get<{ Params: GameIdParams }>('/games/:id', async (request, reply) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const found = await repository.findGame(playerId, request.params.id);
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }

    reply.status(200);
    return {
      game: toGameDto(found.game),
      moves: found.moves.map(toMoveDto),
      serverNow: now.toISOString(),
    };
  });

  fastify.post<{ Params: GameIdParams }>('/games/:id/moves', async (request, reply) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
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

    const appended = appendMove(game, moves, body.uci, { now });
    if (!appended.ok) {
      // GAME_TIMED_OUT: o lance chegou depois da bandeira cair. O servidor
      // acabou de descobrir que a partida terminou, entao nao basta devolver
      // o erro — ele precisa encerra-la de fato (claimTimeout + persistir) e
      // devolver o estado atualizado no mesmo corpo, para o cliente
      // reconciliar sem uma segunda requisicao. Por isso respondemos direto
      // aqui, sem passar por `throwDomainError`/pelo handler global de erro,
      // que so sabe anexar `{ code, message }` ao envelope.
      if (appended.error.code === 'GAME_TIMED_OUT') {
        const claimed = claimTimeout(game, now);
        if (!claimed.ok) {
          // Dominio e rota discordando sobre a bandeira: bug nosso, nao erro
          // do cliente. Loga e cai no fallback sem o estado atualizado.
          request.log.error(
            {
              domainErrorCode: claimed.error.code,
              domainErrorMessage: claimed.error.message,
            },
            'appendMove viu GAME_TIMED_OUT mas claimTimeout nao confirmou a queda de bandeira.',
          );
          reply.status(409);
          return { error: { code: 'GAME_TIMED_OUT', message: appended.error.message } };
        }

        await repository.updateState(game.id, claimed.value);
        const refreshedAfterTimeout = await repository.findGame(playerId, game.id);
        if (refreshedAfterTimeout === null) {
          throw new Error('games route: partida desapareceu depois de claimTimeout.');
        }

        reply.status(409);
        return {
          error: { code: 'GAME_TIMED_OUT', message: appended.error.message },
          game: toGameDto(refreshedAfterTimeout.game),
          moves: refreshedAfterTimeout.moves.map(toMoveDto),
          serverNow: now.toISOString(),
        };
      }

      throwDomainError(request, appended.error);
    }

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
    return {
      move: toMoveDto(persisted.move),
      game: toGameDto(refreshed.game),
      serverNow: now.toISOString(),
    };
  });

  fastify.delete<{ Params: GameIdParams }>('/games/:id/moves', async (request, reply) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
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

    await repository.truncateMoves(game.id, query.fromPly, truncated.value.state);

    const refreshed = await repository.findGame(playerId, game.id);
    if (refreshed === null) {
      throw new Error('games route: partida desapareceu depois de truncateMoves.');
    }

    reply.status(200);
    return {
      game: toGameDto(refreshed.game),
      moves: refreshed.moves.map(toMoveDto),
      serverNow: now.toISOString(),
    };
  });

  // Sem corpo de resposta: a exclusao nao devolve estado nenhum, 204 e o
  // status correto para "deu certo, nao ha nada a mostrar". 404 tambem cobre
  // partida de outro jogador — devolver 403 revelaria que o id existe, so
  // que pertence a outra pessoa.
  fastify.delete<{ Params: GameIdParams }>('/games/:id', async (request, reply) => {
    const playerId = await getPlayerId(request);
    const deleted = await repository.deleteGame(playerId, request.params.id);
    if (!deleted) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }

    reply.status(204);
    return null;
  });

  async function requireGame(request: FastifyRequest, id: string): Promise<void> {
    const playerId = await getPlayerId(request);
    if ((await repository.findGame(playerId, id)) === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }
  }

  fastify.get<{ Params: GameIdParams }>('/games/:id/analysis', async (request) => {
    await requireGame(request, request.params.id);
    return { positions: (await repository.findAnalysis(request.params.id)) ?? [] };
  });

  fastify.put<{ Params: GameIdParams }>('/games/:id/analysis', async (request, reply) => {
    await requireGame(request, request.params.id);
    const body = parseOrThrow(saveAnalysisBodySchema, request.body);
    await repository.saveAnalysis(request.params.id, body.positions, body.accuracy);
    reply.status(204);
    return null;
  });

  fastify.post('/games/import', async (request, reply) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const body = parseOrThrow(importGameBodySchema, request.body);

    const imported = importPgn(body.pgn, {
      opponentType: body.opponentType,
      playerColor: body.playerColor,
      engine: body.engine,
    });
    if (!imported.ok) {
      throwDomainError(request, imported.error);
    }

    const { game, moves } = await repository.importGame(
      playerId,
      imported.value.seed,
      imported.value.moves,
    );

    reply.status(201);
    return {
      game: toGameDto(game),
      moves: moves.map(toMoveDto),
      serverNow: now.toISOString(),
    };
  });

  // Reivindicacao de queda de bandeira (ADR-017): sem corpo de requisicao, o
  // cliente so avisa que o relogio dele zerou. Quem decide se a bandeira
  // realmente caiu e o servidor, via `claimTimeout`. Idempotente: uma
  // segunda reivindicacao cai em GAME_NOT_IN_PROGRESS porque a primeira ja
  // deixou o status `finished`.
  fastify.post<{ Params: GameIdParams }>('/games/:id/timeout', async (request, reply) => {
    const now = new Date();
    const playerId = await getPlayerId(request);

    const found = await repository.findGame(playerId, request.params.id);
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }
    const { game } = found;

    const claimed = claimTimeout(game, now);
    if (!claimed.ok) {
      throwDomainError(request, claimed.error);
    }

    await repository.updateState(game.id, claimed.value);
    const refreshed = await repository.findGame(playerId, game.id);
    if (refreshed === null) {
      throw new Error('games route: partida desapareceu depois de claimTimeout.');
    }

    reply.status(200);
    return {
      game: toGameDto(refreshed.game),
      moves: refreshed.moves.map(toMoveDto),
      serverNow: now.toISOString(),
    };
  });

  fastify.post<{ Params: GameIdParams }>('/games/:id/resign', async (request) => {
    const now = new Date();
    const playerId = await getPlayerId(request);

    const found = await repository.findGame(playerId, request.params.id);
    if (found === null) {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }

    const resigned = resignGame(found.game, now);
    if (!resigned.ok) {
      throwDomainError(request, resigned.error);
    }

    await repository.updateState(found.game.id, resigned.value);
    const refreshed = await repository.findGame(playerId, found.game.id);
    if (refreshed === null) {
      throw new Error('games route: partida desapareceu depois de resignGame.');
    }

    return {
      game: toGameDto(refreshed.game),
      moves: refreshed.moves.map(toMoveDto),
      serverNow: now.toISOString(),
    };
  });

  fastify.get<{ Params: GameIdParams }>('/games/:id/pgn', async (request, reply) => {
    const playerId = await getPlayerId(request);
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
