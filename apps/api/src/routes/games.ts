/**
 * Endpoints de partida (M3, fatia 4). Toda validacao de xadrez — FEN, lance
 * legal, PGN — passa por `@bechess/game-domain`; esta rota so faz HTTP:
 * valida o formato de entrada com zod, traduz `DomainError` para o envelope
 * de erro e monta os DTOs de resposta a partir dos `GameRecord`/`MoveRecord`
 * que o repositorio devolve.
 */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import {
  appendMove,
  claimTimeout,
  exportPgn,
  importPgn,
  participantColor,
  prepareGame,
  resignGame,
  truncateMoves,
} from '@bechess/game-domain';
import {
  gameAccess,
  throwDomainError,
  type FoundGame,
  type GameIdParams,
  type GameRoutesOptions,
} from '../game-access.js';
import {
  loadPlayers,
  seats,
  toListedGames,
  toMoveDto,
  toSnapshot,
} from '../game-views.js';
import { HttpError } from '../http-error.js';
import { newInviteCode } from '../invite-code.js';
import { parseOrThrow } from '../parse.js';
import { createRateLimiter } from '../rate-limit.js';

// --- Schemas de entrada ------------------------------------------------

const engineMetadataSchema = z.object({
  name: z.string().min(1),
  elo: z.number().int().nullable(),
  level: z.string().min(1),
});

// So o formato: os limites sao regra do dominio (422).
const timeControlSchema = z.object({
  initialMs: z.number(),
  incrementMs: z.number(),
});

const createGameBodySchema = z.object({
  opponentType: z.enum(['human', 'engine', 'online']),
  playerColor: z.enum(['w', 'b']).nullable().default(null),
  engine: engineMetadataSchema.nullable().default(null),
  initialFen: z.string().min(1).optional(),
  timeControl: timeControlSchema.nullable().default(null),
});

export const listGamesQuerySchema = z.object({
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

const phaseSchema = z.object({
  opening: accuracySchema.nullable(),
  middlegame: accuracySchema.nullable(),
  endgame: accuracySchema.nullable(),
});

const tallySchema = z.record(z.string().max(30), z.number().int().min(0));

const saveAnalysisBodySchema = z.object({
  accuracy: z
    .object({
      white: accuracySchema,
      black: accuracySchema,
      counts: z.object({ white: countsSchema, black: countsSchema }).optional(),
      phases: z.object({ white: phaseSchema, black: phaseSchema }).optional(),
      mistakes: z.object({ white: tallySchema, black: tallySchema }).optional(),
      insights: z.object({ white: tallySchema, black: tallySchema }).optional(),
      opening: z
        .object({ eco: z.string().max(3), name: z.string().max(120) })
        .nullable()
        .optional(),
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

export const gameRoutes: FastifyPluginAsync<GameRoutesOptions> = async (
  fastify,
  opts,
) => {
  const {
    repository,
    hub,
    getPlayerId,
    requireGame,
    requireViewable,
    snapshotOf,
    retrying,
  } = gameAccess(opts);
  // Partida nova ou importada, por IP.
  const limitCreation = createRateLimiter(60, 10 * 60_000);

  fastify.post('/games', async (request, reply) => {
    limitCreation(request.ip);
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

    const game = await repository.createGame(playerId, {
      ...prepared.value,
      inviteCode: body.opponentType === 'online' ? newInviteCode() : null,
    });

    reply.status(201);
    return toSnapshot(repository, playerId, { game, moves: [] }, now);
  });

  fastify.get('/games', async (request) => {
    const playerId = await getPlayerId(request);
    const query = parseOrThrow(listGamesQuerySchema, request.query);

    const games = await repository.listGames(playerId, {
      limit: query.limit,
      offset: query.offset,
    });

    return { games: await toListedGames(repository, playerId, games) };
  });

  fastify.get<{ Params: GameIdParams }>('/games/:id', async (request) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const found = await requireViewable(playerId, request.params.id);
    return toSnapshot(repository, playerId, found, now);
  });

  fastify.post<{ Params: GameIdParams }>('/games/:id/moves', async (request, reply) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const { id } = request.params;
    const body = parseOrThrow(appendMoveBodySchema, request.body);

    const result = await retrying(playerId, id, async ({ game, moves }) => {
      if (body.expectedPly !== undefined && body.expectedPly !== moves.length + 1) {
        throw new HttpError(
          409,
          'PLY_CONFLICT',
          `Ply esperado pelo cliente (${body.expectedPly}) nao corresponde ao proximo ply da partida (${moves.length + 1}).`,
        );
      }

      const appended = appendMove(game, moves, body.uci, {
        now,
        by: participantColor(game, playerId),
      });
      if (appended.ok) {
        const persisted = await repository.appendMove(
          id,
          appended.value.move,
          appended.value.state,
        );
        return persisted.ok ? { move: persisted.move } : null;
      }
      if (appended.error.code !== 'GAME_TIMED_OUT') {
        throwDomainError(request, appended.error);
      }

      // A bandeira caiu: o servidor encerra e devolve o estado junto do erro,
      // para o cliente reconciliar sem uma segunda requisicao.
      const claimed = claimTimeout(game, now);
      if (!claimed.ok) {
        throwDomainError(request, claimed.error);
      }
      return (await repository.updateState(id, claimed.value, game))
        ? { timedOut: appended.error.message }
        : null;
    });

    hub.publish(id);
    const snapshot = await snapshotOf(playerId, id, now);
    if ('timedOut' in result) {
      reply.status(409);
      return {
        error: { code: 'GAME_TIMED_OUT', message: result.timedOut },
        ...snapshot,
      };
    }

    reply.status(201);
    return {
      move: toMoveDto(result.move),
      game: snapshot.game,
      serverNow: snapshot.serverNow,
    };
  });

  fastify.delete<{ Params: GameIdParams }>('/games/:id/moves', async (request) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const query = parseOrThrow(truncateMovesQuerySchema, request.query);
    const { game, moves } = await requireGame(playerId, request.params.id);

    const truncated = truncateMoves(game, moves, query.fromPly);
    if (!truncated.ok) {
      throwDomainError(request, truncated.error);
    }

    await repository.truncateMoves(game.id, query.fromPly, truncated.value.state);
    return snapshotOf(playerId, game.id, now);
  });

  // 404 tambem cobre partida de outro jogador: 403 revelaria que o id existe.
  fastify.delete<{ Params: GameIdParams }>('/games/:id', async (request, reply) => {
    const playerId = await getPlayerId(request);
    const { id } = request.params;
    await requireGame(playerId, id);
    if (!(await repository.deleteGame(playerId, id))) {
      throw new HttpError(
        409,
        'GAME_SHARED',
        'A partida e dos dois jogadores e nao pode ser apagada.',
      );
    }
    hub.publish(id);

    reply.status(204);
    return null;
  });

  /** Analise de partida online so depois do fim, para nao soprar lances. */
  function requireAnalyzable({ game }: FoundGame): void {
    if (game.opponentType === 'online' && game.status !== 'finished') {
      throw new HttpError(
        409,
        'GAME_IN_PROGRESS',
        'A analise so abre quando a partida terminar.',
      );
    }
  }

  fastify.get<{ Params: GameIdParams }>('/games/:id/analysis', async (request) => {
    const playerId = await getPlayerId(request);
    requireAnalyzable(await requireViewable(playerId, request.params.id));
    const stored = await repository.findAnalyses(request.params.id);
    const player = await loadPlayers(
      repository,
      stored.map((analysis) => analysis.playerId),
    );
    return {
      analyses: stored
        .sort((a) => (a.playerId === playerId ? -1 : 1))
        .map((analysis) => ({
          player: player(analysis.playerId),
          positions: analysis.positions,
          accuracy: analysis.accuracy,
          updatedAt: analysis.updatedAt.toISOString(),
        })),
    };
  });

  fastify.put<{ Params: GameIdParams }>('/games/:id/analysis', async (request, reply) => {
    const playerId = await getPlayerId(request);
    requireAnalyzable(await requireGame(playerId, request.params.id));
    const body = parseOrThrow(saveAnalysisBodySchema, request.body);
    await repository.saveAnalysis(
      request.params.id,
      playerId,
      body.positions,
      body.accuracy,
    );
    reply.status(204);
    return null;
  });

  fastify.post('/games/import', async (request, reply) => {
    limitCreation(request.ip);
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

    const created = await repository.importGame(
      playerId,
      imported.value.seed,
      imported.value.moves,
    );

    reply.status(201);
    return toSnapshot(repository, playerId, created, now);
  });

  // Reivindicacao de queda de bandeira (ADR-017): o cliente so avisa que o
  // relogio dele zerou; quem decide e o servidor, via `claimTimeout`.
  fastify.post<{ Params: GameIdParams }>('/games/:id/timeout', async (request) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const { id } = request.params;

    await retrying(playerId, id, async ({ game }) => {
      const claimed = claimTimeout(game, now);
      if (!claimed.ok) {
        throwDomainError(request, claimed.error);
      }
      return (await repository.updateState(id, claimed.value, game)) || null;
    });

    hub.publish(id);
    return snapshotOf(playerId, id, now);
  });

  fastify.post<{ Params: GameIdParams }>('/games/:id/resign', async (request) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const { id } = request.params;

    await retrying(playerId, id, async ({ game }) => {
      const resigned = resignGame(game, now, participantColor(game, playerId));
      if (!resigned.ok) {
        throwDomainError(request, resigned.error);
      }
      return (await repository.updateState(id, resigned.value, game)) || null;
    });

    hub.publish(id);
    return snapshotOf(playerId, id, now);
  });

  fastify.get<{ Params: GameIdParams }>('/games/:id/pgn', async (request) => {
    const playerId = await getPlayerId(request);
    const found = await requireViewable(playerId, request.params.id);

    const { w, b } = seats(found.game);
    const player = await loadPlayers(repository, [w, b]);
    const exported = exportPgn(found.game, found.moves, undefined, {
      w: w === null ? null : player(w).name,
      b: b === null ? null : player(b).name,
    });
    if (!exported.ok) {
      throwDomainError(request, exported.error);
    }

    return { pgn: exported.value };
  });
};
