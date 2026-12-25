/** O que e so do dono da sessao: perfil, avatar e estudos. */
import type { AccountRepository, GameRepository, StudyItem } from '@chesslab/database';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { requireAccount } from '../auth/session.js';
import { AVATAR_MIMES, decodeAvatar } from '../avatar.js';
import { toAccountDto, toGameDtos, toMoveDto } from '../game-views.js';
import { HttpError } from '../http-error.js';
import { parseOrThrow } from '../parse.js';
import { profilePatchSchema } from '../profile-schemas.js';

export interface MeRoutesOptions {
  repository: GameRepository & AccountRepository;
}

const avatarBodySchema = z.object({
  mime: z.enum(AVATAR_MIMES),
  dataBase64: z.string(),
});

const trainingQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

const studyBodySchema = z.object({
  itemId: z.string().regex(/^[A-Za-z0-9:_-]{1,80}$/, 'Item invalido.'),
  solved: z.boolean(),
});

function toStudyDto(item: StudyItem) {
  return {
    itemId: item.itemId,
    attempts: item.attempts,
    solvedAt: item.solvedAt?.toISOString() ?? null,
    lastAttemptAt: item.lastAttemptAt.toISOString(),
  };
}

export const meRoutes: FastifyPluginAsync<MeRoutesOptions> = async (fastify, opts) => {
  const { repository } = opts;

  async function getPlayerId(request: FastifyRequest): Promise<string> {
    return (await requireAccount(repository, request)).id;
  }

  async function account(playerId: string) {
    return { account: toAccountDto((await repository.findProfile(playerId))!) };
  }

  fastify.patch('/me', async (request) => {
    const playerId = await getPlayerId(request);
    const patch = parseOrThrow(profilePatchSchema, request.body);
    await repository.updateProfile(playerId, patch);
    return account(playerId);
  });

  fastify.put('/me/avatar', async (request) => {
    const playerId = await getPlayerId(request);
    const { mime, dataBase64 } = parseOrThrow(avatarBodySchema, request.body);
    const data = decodeAvatar(mime, dataBase64);
    if (data === null) {
      throw new HttpError(
        422,
        'INVALID_IMAGE',
        'Envie uma imagem PNG, JPEG ou WebP de ate 100 KB.',
      );
    }
    await repository.saveAvatar(playerId, { mime, data });
    return account(playerId);
  });

  fastify.delete('/me/avatar', async (request) => {
    const playerId = await getPlayerId(request);
    await repository.deleteAvatar(playerId);
    return account(playerId);
  });

  fastify.get('/me/training-games', async (request) => {
    const playerId = await getPlayerId(request);
    const query = parseOrThrow(trainingQuerySchema, request.query);
    const games = await repository.listGames(playerId, {
      ...query,
      finished: true,
      analyzed: true,
    });
    const ids = games.map((game) => game.id);
    const moves = await repository.findMoves(ids);
    const positions = await repository.findPositions(playerId, ids);
    const dtos = await toGameDtos(repository, playerId, games);
    return {
      games: dtos.map((game) => ({
        game,
        moves: (moves.get(game.id) ?? []).map(toMoveDto),
        positions: positions.get(game.id),
      })),
    };
  });

  fastify.get('/me/study', async (request) => {
    const playerId = await getPlayerId(request);
    return { items: (await repository.listStudyProgress(playerId)).map(toStudyDto) };
  });

  fastify.post('/me/study', async (request) => {
    const playerId = await getPlayerId(request);
    const { itemId, solved } = parseOrThrow(studyBodySchema, request.body);
    const item = await repository.recordStudyAttempt(playerId, itemId, solved);
    return { item: toStudyDto(item) };
  });
};
