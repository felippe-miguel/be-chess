/** Registro, login, logout e sessao corrente (ADR-039). */
import type { AccountRepository } from '@chesslab/database';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

import { hashPassword, verifyPassword } from '../auth/password.js';
import { endSession, requireAccount, startSession } from '../auth/session.js';
import { toAccountDto } from '../game-views.js';
import { HttpError } from '../http-error.js';
import { parseOrThrow } from '../parse.js';
import { displayNameSchema } from '../profile-schemas.js';

export interface AuthRoutesOptions {
  repository: AccountRepository;
}

const emailSchema = z.string().trim().toLowerCase().pipe(z.email('E-mail invalido.'));

const registerBodySchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(8, 'A senha precisa de pelo menos 8 caracteres.')
    .max(200, 'A senha pode ter no maximo 200 caracteres.'),
  displayName: displayNameSchema.optional(),
});

// Sem as regras de tamanho: senha errada e 401, nao erro de formato.
const loginBodySchema = z.object({ email: emailSchema, password: z.string().max(200) });

const anonymousIdSchema = z.uuid();

// Limite de tentativas por e-mail, e nao por IP: atras do proxy o IP vem de um
// cabecalho que o cliente pode forjar (ADR-045).
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (
  fastify,
  opts,
) => {
  const { repository } = opts;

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
        'Muitas tentativas de login. Espere 15 minutos e tente de novo.',
      );
    }
    attempts.set(email, { ...entry, count: entry.count + 1 });
  }

  async function accountDto(id: string) {
    return toAccountDto((await repository.findProfile(id))!);
  }

  fastify.post('/auth/register', async (request, reply) => {
    const body = parseOrThrow(registerBodySchema, request.body);
    // O `x-player-id` nao identifica ninguem: so aponta as partidas anonimas
    // deste navegador para a conta nova (ADR-039).
    const anonymousId = anonymousIdSchema.safeParse(request.headers['x-player-id']);

    const account = await repository.registerAccount(
      body.email,
      await hashPassword(body.password),
      anonymousId.success ? anonymousId.data : null,
      body.displayName ?? null,
    );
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

  fastify.get('/auth/me', async (request) => {
    const { id } = await requireAccount(repository, request);
    return { account: await accountDto(id) };
  });
};
