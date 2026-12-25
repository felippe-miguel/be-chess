/**
 * Sessao por cookie (ADR-039): o navegador guarda um token aleatorio, o banco
 * guarda o SHA-256 dele. Nao ha segredo para configurar no deploy.
 */
import { createHash, randomBytes } from 'node:crypto';

import type { Account, AccountRepository } from '@chesslab/database';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { HttpError } from '../http-error.js';

const COOKIE_NAME = 'chesslab_session';
const TTL_SECONDS = 30 * 24 * 60 * 60;

/** SHA-256 de um segredo aleatorio: token de sessao e codigo de convite. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

export function readSessionToken(request: FastifyRequest): string | null {
  for (const part of request.headers.cookie?.split(';') ?? []) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE_NAME && value !== undefined && value.length > 0) {
      return value;
    }
  }
  return null;
}

// `Secure` so quando a requisicao chegou por HTTPS: o navegador descarta um
// cookie `Secure` recebido por HTTP, que e como o homelab serve hoje.
function sessionCookie(request: FastifyRequest, value: string, maxAge: number): string {
  const secure = request.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${COOKIE_NAME}=${value}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function startSession(
  repository: AccountRepository,
  request: FastifyRequest,
  reply: FastifyReply,
  accountId: string,
): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + TTL_SECONDS * 1000);
  await repository.createSession(hashToken(token), accountId, expiresAt);
  reply.header('set-cookie', sessionCookie(request, token, TTL_SECONDS));
}

export async function endSession(
  repository: AccountRepository,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const token = readSessionToken(request);
  if (token !== null) {
    await repository.deleteSession(hashToken(token));
  }
  reply.header('set-cookie', sessionCookie(request, '', 0));
}

/** Conta da sessao, ou 401. */
export async function requireAccount(
  repository: AccountRepository,
  request: FastifyRequest,
): Promise<Account> {
  const token = readSessionToken(request);
  const account =
    token === null
      ? null
      : await repository.findSessionAccount(hashToken(token), new Date());
  if (account === null) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Entre na sua conta para continuar.');
  }
  return account;
}
