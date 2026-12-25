/** Registro, login, logout, senha e sessao corrente (ADR-039). */
import type { AccountRepository, GameRepository } from '@chesslab/database';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

import { hashPassword, verifyPassword } from '../auth/password.js';
import {
  endSession,
  hashToken,
  readSessionToken,
  requireAccount,
  startSession,
} from '../auth/session.js';
import { toAccountDto } from '../game-views.js';
import { HttpError } from '../http-error.js';
import { parseOrThrow } from '../parse.js';
import { displayNameSchema } from '../profile-schemas.js';
import { createRateLimiter } from '../rate-limit.js';

export interface AuthRoutesOptions {
  repository: AccountRepository & GameRepository;
  registration: 'open' | 'invite';
}

const emailSchema = z.string().trim().toLowerCase().pipe(z.email('E-mail invalido.'));

const newPasswordSchema = z
  .string()
  .min(8, 'A senha precisa de pelo menos 8 caracteres.')
  .max(200, 'A senha pode ter no maximo 200 caracteres.');

const registerBodySchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: displayNameSchema.optional(),
  inviteCode: z.string().max(100).optional(),
});

const passwordBodySchema = z.object({
  currentPassword: z.string().max(200),
  newPassword: newPasswordSchema,
});

// Sem as regras de tamanho: senha errada e 401, nao erro de formato.
const loginBodySchema = z.object({ email: emailSchema, password: z.string().max(200) });

const anonymousIdSchema = z.uuid();

// Limite de tentativas de senha por e-mail, e nao por IP (ADR-045).
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (
  fastify,
  opts,
) => {
  const { repository, registration } = opts;
  // Por IP, folgado o bastante para uma casa inteira atras do mesmo endereco.
  const limitRegistration = createRateLimiter(20, 60 * 60 * 1000);

  // Comparado quando o e-mail nao existe, para o tempo de resposta nao contar
  // quais e-mails tem conta.
  const dummyHash = await hashPassword('conta-inexistente');

  const attempts = new Map<string, { count: number; resetAt: number }>();

  // Conta antes de conferir a senha: uma rajada em paralelo nao passa do teto.
  function countAttempt(email: string): void {
    const now = Date.now();
    for (const [key, entry] of attempts) {
      if (entry.resetAt <= now) {
        attempts.delete(key);
      }
    }
    const entry = attempts.get(email) ?? { count: 0, resetAt: now + ATTEMPT_WINDOW_MS };
    if (entry.count >= MAX_ATTEMPTS) {
      throw new HttpError(
        429,
        'TOO_MANY_ATTEMPTS',
        'Muitas tentativas. Espere 15 minutos e tente de novo.',
      );
    }
    attempts.set(email, { ...entry, count: entry.count + 1 });
  }

  async function accountDto(id: string) {
    return toAccountDto((await repository.findProfile(id))!);
  }

  function inviteRequired(): HttpError {
    return new HttpError(
      403,
      'INVITE_REQUIRED',
      'O cadastro precisa de um convite valido.',
    );
  }

  /**
   * Hash do convite de cadastro a gastar; `undefined` quando nao ha o que
   * gastar (cadastro aberto, ou convite de uma partida que ainda espera).
   */
  async function inviteToSpend(code: string | undefined): Promise<string | undefined> {
    if (registration === 'open') {
      return undefined;
    }
    if (code === undefined || code === '') {
      throw inviteRequired();
    }
    const game = await repository.findInvite(code);
    return game?.status === 'waiting' ? undefined : hashToken(code);
  }

  fastify.get('/auth/config', async () => ({ registration }));

  fastify.post('/auth/register', async (request, reply) => {
    limitRegistration(request.ip);
    const body = parseOrThrow(registerBodySchema, request.body);
    // O `x-player-id` nao identifica ninguem: so aponta as partidas anonimas
    // deste navegador para a conta nova (ADR-039).
    const anonymousId = anonymousIdSchema.safeParse(request.headers['x-player-id']);

    const inviteHash = await inviteToSpend(body.inviteCode);

    const account = await repository.registerAccount(
      body.email,
      await hashPassword(body.password),
      anonymousId.success ? anonymousId.data : null,
      body.displayName ?? null,
      inviteHash,
    );
    if (account === 'invalid_invite') {
      throw inviteRequired();
    }
    if (account === null) {
      throw new HttpError(409, 'EMAIL_TAKEN', 'Ja existe uma conta com este e-mail.');
    }

    await startSession(repository, request, reply, account.id);
    reply.status(201);
    return { account: await accountDto(account.id) };
  });

  fastify.post('/auth/login', async (request, reply) => {
    const body = parseOrThrow(loginBodySchema, request.body);
    countAttempt(body.email);
    const found = await repository.findAccountByEmail(body.email);
    const matches = await verifyPassword(body.password, found?.passwordHash ?? dummyHash);
    if (found === null || !matches) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
    }

    attempts.delete(body.email);
    await startSession(repository, request, reply, found.id);
    return { account: await accountDto(found.id) };
  });

  fastify.post('/auth/logout', async (request, reply) => {
    await endSession(repository, request, reply);
    reply.status(204);
    return null;
  });

  fastify.post('/auth/password', async (request, reply) => {
    const { id, email } = await requireAccount(repository, request);
    const body = parseOrThrow(passwordBodySchema, request.body);
    // Chave propria: errar aqui nao trava o login do dono.
    const key = `password:${id}`;
    countAttempt(key);
    const found = await repository.findAccountByEmail(email);
    if (!(await verifyPassword(body.currentPassword, found!.passwordHash))) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Senha atual incorreta.');
    }

    attempts.delete(key);
    await repository.updatePassword(
      id,
      await hashPassword(body.newPassword),
      hashToken(readSessionToken(request)!),
    );
    reply.status(204);
    return null;
  });

  fastify.get('/auth/me', async (request) => {
    const { id } = await requireAccount(repository, request);
    return { account: await accountDto(id) };
  });
};
