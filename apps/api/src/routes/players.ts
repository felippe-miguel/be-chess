/** O que qualquer conta ve das outras (ADR-052): nunca e-mail, so partida encerrada. */
import type {
  AccountRepository,
  GameRepository,
  PlayerProfile,
} from '@chesslab/database';
import { computeRatings } from '@chesslab/game-domain';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { requireAccount } from '../auth/session.js';
import { toListedGames, toPlayerDto, toPlayerRef } from '../game-views.js';
import { HttpError } from '../http-error.js';
import { parseOrThrow } from '../parse.js';
import { textSchema } from '../profile-schemas.js';
import { listGamesQuerySchema } from './games.js';

export interface PlayerRoutesOptions {
  repository: GameRepository & AccountRepository;
}

interface PlayerParams {
  id: string;
}

interface VersusParams extends PlayerParams {
  otherId: string;
}

const RANKING_SIZE = 100;
const VERSUS_LIMIT = 500;

const searchQuerySchema = z.object({
  q: textSchema.default(''),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const rankingQuerySchema = z.object({ speed: z.enum(['bullet', 'blitz', 'rapid']) });

const uuidSchema = z.uuid();

function playerNotFound(): HttpError {
  return new HttpError(404, 'PLAYER_NOT_FOUND', 'Jogador nao encontrado.');
}

export const playerRoutes: FastifyPluginAsync<PlayerRoutesOptions> = async (
  fastify,
  opts,
) => {
  const { repository } = opts;

  async function getViewerId(request: FastifyRequest): Promise<string> {
    return (await requireAccount(repository, request)).id;
  }

  /** So contas tem perfil; jogador anonimo nao existe para os outros. */
  async function requirePlayer(id: string): Promise<PlayerProfile> {
    // Id fora do formato nem chega ao banco, que responderia com erro.
    const profile = uuidSchema.safeParse(id).success
      ? (await repository.findPlayers([id])).get(id)
      : undefined;
    if (profile === undefined || !profile.hasAccount) {
      throw playerNotFound();
    }
    return profile;
  }

  const replayRatings = async () => computeRatings(await repository.listRatedGames());

  fastify.get('/players', async (request) => {
    await getViewerId(request);
    const { q, limit } = parseOrThrow(searchQuerySchema, request.query);
    const found = await repository.searchPlayers(q, limit);
    const { ratings } = await replayRatings();
    return {
      players: found.map((profile) => toPlayerDto(profile, ratings.get(profile.id))),
    };
  });

  fastify.get<{ Params: PlayerParams }>('/players/:id', async (request) => {
    await getViewerId(request);
    const profile = await requirePlayer(request.params.id);
    const { ratings, history } = await replayRatings();
    return {
      player: toPlayerDto(profile, ratings.get(profile.id)),
      ratingHistory: (history.get(profile.id) ?? []).map((point) => ({
        ...point,
        at: point.at.toISOString(),
      })),
    };
  });

  fastify.get<{ Params: PlayerParams }>('/players/:id/avatar', async (request, reply) => {
    await getViewerId(request);
    const { id } = await requirePlayer(request.params.id);
    const avatar = await repository.findAvatar(id);
    if (avatar === null) {
      throw new HttpError(404, 'AVATAR_NOT_FOUND', 'Jogador sem avatar.');
    }
    // A URL muda a cada troca (`?v=`), entao o cache pode ser longo.
    reply
      .type(avatar.mime)
      .header('x-content-type-options', 'nosniff')
      .header('cache-control', 'private, max-age=31536000, immutable');
    return reply.send(avatar.data);
  });

  fastify.get<{ Params: PlayerParams }>('/players/:id/games', async (request) => {
    const viewerId = await getViewerId(request);
    const { id } = await requirePlayer(request.params.id);
    const query = parseOrThrow(listGamesQuerySchema, request.query);
    const games = await repository.listGames(id, { ...query, finished: true });
    return { games: await toListedGames(repository, viewerId, games, id) };
  });

  fastify.get<{ Params: VersusParams }>(
    '/players/:id/versus/:otherId',
    async (request) => {
      const viewerId = await getViewerId(request);
      const { id } = await requirePlayer(request.params.id);
      const { id: otherId } = await requirePlayer(request.params.otherId);
      const games =
        id === otherId
          ? []
          : await repository.listGames(id, {
              against: otherId,
              finished: true,
              limit: VERSUS_LIMIT,
            });
      return { games: await toListedGames(repository, viewerId, games, id) };
    },
  );

  fastify.get('/ranking', async (request) => {
    await getViewerId(request);
    const { speed } = parseOrThrow(rankingQuerySchema, request.query);
    const { ratings } = await replayRatings();
    const rated = [...ratings].flatMap(([id, bySpeed]) => {
      const entry = bySpeed[speed];
      return entry === null ? [] : [{ id, ...entry }];
    });
    const profiles = await repository.findPlayers(rated.map((entry) => entry.id));
    return {
      ranking: rated
        .filter((entry) => profiles.get(entry.id)?.hasAccount)
        .sort((a, b) => b.rating - a.rating || b.games - a.games)
        .slice(0, RANKING_SIZE)
        .map(({ id, rating, games }) => ({
          player: toPlayerRef(id, profiles.get(id)),
          rating,
          games,
        })),
    };
  });
};
