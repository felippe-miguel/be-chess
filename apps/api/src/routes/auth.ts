/** Registro, login, logout e sessao corrente (ADR-039). */
import type { AccountRepository } from '@chesslab/database';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

import { hashPassword, verifyPassword } from '../auth/password.js';
import { endSession, requireAccount, startSession } from '../auth/session.js';
import { HttpError } from '../http-error.js';
import { parseOrThrow } from '../parse.js';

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
});

// Sem as regras de tamanho: senha errada e 401, nao erro de formato.
const loginBodySchema = z.object({ email: emailSchema, password: z.string().max(200) });

const anonymousIdSchema = z.uuid();

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (
  fastify,
  opts,
) => {
  const { repository } = opts;

  // Comparado quando o e-mail nao existe, para o tempo de resposta nao contar
  // quais e-mails tem conta.
  const dummyHash = await hashPassword('conta-inexistente');

  fastify.post('/auth/register', async (request, reply) => {
    const body = parseOrThrow(registerBodySchema, request.body);
    // O `x-player-id` nao identifica ninguem: so aponta as partidas anonimas
    // deste navegador para a conta nova (ADR-039).
    const anonymousId = anonymousIdSchema.safeParse(request.headers['x-player-id']);

    const account = await repository.registerAccount(
      body.email,
      await hashPassword(body.password),
      anonymousId.success ? anonymousId.data : null,
    );
    if (account === null) {
      throw new HttpError(409, 'EMAIL_TAKEN', 'Ja existe uma conta com este e-mail.');
    }

    await startSession(repository, request, reply, account.id);
    reply.status(201);
    return { account };
  });

  fastify.post('/auth/login', async (request, reply) => {
    const body = parseOrThrow(loginBodySchema, request.body);
    const found = await repository.findAccountByEmail(body.email);
    const matches = await verifyPassword(body.password, found?.passwordHash ?? dummyHash);
    if (found === null || !matches) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
    }

    await startSession(repository, request, reply, found.id);
    return { account: { id: found.id, email: found.email } };
  });

  fastify.post('/auth/logout', async (request, reply) => {
    await endSession(repository, request, reply);
    reply.status(204);
    return null;
  });

  fastify.get('/auth/me', async (request) => {
    return { account: await requireAccount(repository, request) };
  });
};
