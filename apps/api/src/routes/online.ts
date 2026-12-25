/** Endpoints que so existem entre duas contas: convite, empate, fim e eventos. */
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  abortGame,
  claimAbandonment,
  drawAction,
  oppositeColor,
  participantColor,
  prepareRematch,
  type DomainResult,
  type GameRecord,
  type GameStateFields,
  type PlayerId,
} from '@chesslab/game-domain';

import {
  gameAccess,
  throwDomainError,
  type FoundGame,
  type GameIdParams,
  type GameRoutesOptions,
} from '../game-access.js';
import { loadPlayers, toSnapshot } from '../game-views.js';
import { HttpError } from '../http-error.js';
import { parseOrThrow } from '../parse.js';
import { createRateLimiter } from '../rate-limit.js';

const HEARTBEAT_MS = 20_000;

const drawBodySchema = z.object({ action: z.enum(['offer', 'accept', 'decline']) });

interface CodeParams {
  code: string;
}

export const onlineRoutes: FastifyPluginAsync<GameRoutesOptions> = async (
  fastify,
  opts,
) => {
  const { repository, hub, getPlayerId, requireGame, snapshotOf, retrying } =
    gameAccess(opts);
  // Consulta e aceite somados, por IP: segura a adivinhacao de codigo.
  const limitInvites = createRateLimiter(60, 60_000);

  function inviteNotFound(): HttpError {
    return new HttpError(404, 'INVITE_NOT_FOUND', 'Convite nao encontrado.');
  }

  function isParticipant(game: GameRecord, playerId: PlayerId): boolean {
    return game.playerId === playerId || game.opponentId === playerId;
  }

  /** O convite vale para quem chegar primeiro; depois, so para os participantes. */
  async function requireInvite(code: string, playerId: PlayerId): Promise<GameRecord> {
    const game = await repository.findInvite(code);
    if (game === null || (game.status !== 'waiting' && !isParticipant(game, playerId))) {
      throw inviteNotFound();
    }
    return game;
  }

  fastify.get<{ Params: CodeParams }>('/invites/:code', async (request) => {
    limitInvites(request.ip);
    const playerId = await getPlayerId(request);
    const game = await requireInvite(request.params.code, playerId);
    const player = await loadPlayers(repository, [game.playerId]);
    return {
      gameId: game.id,
      inviter: player(game.playerId),
      inviteeColor: oppositeColor(game.playerColor!),
      timeControl: game.timeControl,
    };
  });

  fastify.post<{ Params: CodeParams }>('/invites/:code/accept', async (request) => {
    limitInvites(request.ip);
    const playerId = await getPlayerId(request);
    const game = await requireInvite(request.params.code, playerId);
    if (game.playerId === playerId) {
      throw new HttpError(409, 'OWN_INVITE', 'Este convite e seu: envie para alguem.');
    }
    if (game.opponentId !== playerId) {
      if (await repository.acceptInvite(game.id, playerId)) {
        hub.publish(game.id);
      } else if ((await repository.findGame(playerId, game.id)) === null) {
        // Outro aceitou antes ou o criador cancelou.
        throw inviteNotFound();
      }
    }
    return snapshotOf(playerId, game.id, new Date());
  });

  /** Encerramento sem lance: decide no dominio e grava condicionalmente. */
  async function end(
    request: FastifyRequest<{ Params: GameIdParams }>,
    decide: (
      found: FoundGame,
      playerId: PlayerId,
      now: Date,
    ) => DomainResult<GameStateFields>,
  ) {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const { id } = request.params;
    await retrying(playerId, id, async (found) => {
      const decided = decide(found, playerId, now);
      if (!decided.ok) {
        throwDomainError(request, decided.error);
      }
      return (await repository.updateState(id, decided.value, found.game)) || null;
    });
    hub.publish(id);
    return snapshotOf(playerId, id, now);
  }

  fastify.post<{ Params: GameIdParams }>('/games/:id/abort', (request) =>
    end(request, ({ game, moves }, _playerId, now) => abortGame(game, moves.length, now)),
  );

  fastify.post<{ Params: GameIdParams }>('/games/:id/claim-abandonment', (request) =>
    end(request, ({ game }, playerId, now) =>
      // Fora do online o dominio recusa antes de olhar a cor.
      claimAbandonment(game, participantColor(game, playerId) ?? 'w', now),
    ),
  );

  fastify.post<{ Params: GameIdParams }>('/games/:id/draw', async (request) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const { id } = request.params;
    const { action } = parseOrThrow(drawBodySchema, request.body);
    await retrying(playerId, id, async ({ game }) => {
      const color = participantColor(game, playerId) ?? 'w';
      const decided = drawAction(game, color, action, now);
      if (!decided.ok) {
        throwDomainError(request, decided.error);
      }
      const outcome = decided.value;
      const written =
        'state' in outcome
          ? await repository.updateState(id, outcome.state, game)
          : await repository.setDrawOffer(id, game, outcome.drawOfferedBy);
      return written || null;
    });
    hub.publish(id);
    return snapshotOf(playerId, id, now);
  });

  fastify.post<{ Params: GameIdParams }>('/games/:id/rematch', async (request) => {
    const now = new Date();
    const playerId = await getPlayerId(request);
    const { id } = request.params;

    const rematchId = await retrying(playerId, id, async ({ game }) => {
      const seed = prepareRematch(game, playerId);
      if (!seed.ok) {
        throwDomainError(request, seed.error);
      }
      if (game.rematchGameId === null) {
        // Sem codigo de convite: so o adversario desta partida pode aceitar.
        const created = await repository.createRematch(id, playerId, seed.value);
        if (created !== null) {
          hub.publish(id);
        }
        return created?.id ?? null;
      }

      const next = game.rematchGameId;
      if ((await repository.findGame(playerId, next)) !== null) {
        return next;
      }
      // Quem nao pediu aceita; a partida anterior ja provou que e participante.
      if (await repository.acceptInvite(next, playerId)) {
        hub.publish(next);
        hub.publish(id);
        return next;
      }
      if ((await repository.findGame(playerId, next)) !== null) {
        return next;
      }
      throw new HttpError(
        409,
        'REMATCH_NOT_ALLOWED',
        'A revanche nao esta mais disponivel.',
      );
    });

    return snapshotOf(playerId, rematchId, now);
  });

  fastify.get<{ Params: GameIdParams }>('/games/:id/events', async (request, reply) => {
    const playerId = await getPlayerId(request);
    const { id } = request.params;
    const { game } = await requireGame(playerId, id);
    if (game.opponentType !== 'online') {
      throw new HttpError(404, 'GAME_NOT_FOUND', 'Partida nao encontrada.');
    }
    // Criador e cor nunca mudam; o outro lado e qualquer participante diferente.
    const creator = game.playerId;
    const creatorSide = game.playerColor!;

    reply.hijack();
    const response = reply.raw;
    // O cliente pode ter desistido durante as consultas acima.
    if (response.destroyed || request.raw.socket.destroyed) {
      return reply;
    }
    response.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>),
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
      // Sem keep-alive, o desligamento nao espera o socket ficar ocioso.
      connection: 'close',
    });

    const write = (chunk: string): void => {
      if (!response.writableEnded && !response.destroyed) {
        response.write(chunk);
      }
    };
    const send = (event: string, data: unknown): void =>
      write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    // Em fila: um snapshot lido antes nunca chega depois de um mais novo.
    let queue = Promise.resolve();
    const changed = (): void => {
      queue = queue
        .then(async () => {
          const found = await repository.findGame(playerId, id);
          if (found === null) {
            response.end();
            return;
          }
          send('snapshot', await toSnapshot(repository, playerId, found, new Date()));
        })
        .catch((error: unknown) => {
          request.log.error({ err: error }, 'Falha ao montar o snapshot do SSE.');
          response.end();
        });
    };

    const heartbeat = setInterval(() => write(': ping\n\n'), HEARTBEAT_MS);
    let unsubscribe = (): void => {};
    response.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });

    // Assina antes de ler o snapshot, para nao perder evento entre os dois.
    unsubscribe = hub.subscribe(id, {
      playerId,
      changed,
      presence: (online) => {
        const creatorOnline = online.has(creator);
        const otherOnline = [...online].some((other) => other !== creator);
        send('presence', {
          white: creatorSide === 'w' ? creatorOnline : otherOnline,
          black: creatorSide === 'b' ? creatorOnline : otherOnline,
        });
      },
      close: () => response.end(),
    });
    changed();
    return reply;
  });
};
