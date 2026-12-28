import { randomUUID } from 'node:crypto';

import { InMemoryGameRepository } from '@bechess/database';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../app.js';

const CREDENTIALS = { email: 'ana@teste.local', password: 'senha-de-teste' };

describe('auth routes', () => {
  let app: FastifyInstance;
  let repository: InMemoryGameRepository;

  beforeEach(async () => {
    repository = new InMemoryGameRepository();
    app = await buildApp({ repository });
  });

  afterEach(async () => {
    await app.close();
  });

  function post(
    url: string,
    payload?: Record<string, string>,
    headers: Record<string, string> = {},
  ) {
    return app.inject({
      method: 'POST',
      url: `/api/v1${url}`,
      headers,
      ...(payload === undefined ? {} : { payload }),
    });
  }

  function me(cookie: string) {
    return app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } });
  }

  const cookieOf = (response: { headers: Record<string, unknown> }) =>
    String(response.headers['set-cookie']).split(';')[0]!;

  it('registra, abre sessao e nunca devolve a senha', async () => {
    const response = await post('/auth/register', CREDENTIALS);

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      account: {
        id: expect.any(String),
        email: CREDENTIALS.email,
        name: expect.stringMatching(/^Jogador /),
        displayName: null,
        bio: null,
        avatarUrl: null,
        importNames: [],
        boardTheme: null,
        pieceSet: null,
        classificationMode: null,
      },
    });
    const header = String(response.headers['set-cookie']);
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Lax');
    expect(header).not.toContain('Secure');
    expect((await me(cookieOf(response))).json()).toEqual(response.json());
  });

  it('marca o cookie como Secure atras de HTTPS', async () => {
    const response = await post('/auth/register', CREDENTIALS, {
      'x-forwarded-proto': 'https',
    });
    expect(String(response.headers['set-cookie'])).toContain('; Secure');
  });

  it('409 para e-mail ja usado, ignorando caixa e espacos', async () => {
    await post('/auth/register', CREDENTIALS);
    const response = await post('/auth/register', {
      ...CREDENTIALS,
      email: '  ANA@teste.local ',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('EMAIL_TAKEN');
  });

  it('400 para e-mail invalido ou senha curta', async () => {
    const badEmail = await post('/auth/register', { ...CREDENTIALS, email: 'ana' });
    const shortPassword = await post('/auth/register', {
      ...CREDENTIALS,
      password: '1234567',
    });
    expect(badEmail.statusCode).toBe(400);
    expect(shortPassword.statusCode).toBe(400);
  });

  it('429 depois de 5 senhas erradas, ate a janela passar', async () => {
    await post('/auth/register', CREDENTIALS);
    const wrong = { ...CREDENTIALS, password: 'senha-errada' };
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await post('/auth/login', wrong)).statusCode).toBe(401);
    }

    const blocked = await post('/auth/login', CREDENTIALS);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('TOO_MANY_ATTEMPTS');

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 16 * 60 * 1000);
    expect((await post('/auth/login', CREDENTIALS)).statusCode).toBe(200);
    vi.useRealTimers();
  });

  it('login certo zera a contagem de tentativas', async () => {
    await post('/auth/register', CREDENTIALS);
    const wrong = { ...CREDENTIALS, password: 'senha-errada' };
    for (let round = 0; round < 2; round += 1) {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await post('/auth/login', wrong);
      }
      expect((await post('/auth/login', CREDENTIALS)).statusCode).toBe(200);
    }
  });

  it('login com a senha certa abre outra sessao', async () => {
    const registered = await post('/auth/register', CREDENTIALS);
    const response = await post('/auth/login', CREDENTIALS);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(registered.json());
    expect(cookieOf(response)).not.toBe(cookieOf(registered));
    expect((await me(cookieOf(response))).statusCode).toBe(200);
  });

  it('senha errada e e-mail desconhecido respondem igual', async () => {
    await post('/auth/register', CREDENTIALS);
    const wrong = await post('/auth/login', { ...CREDENTIALS, password: 'outra-senha' });
    const unknown = await post('/auth/login', {
      ...CREDENTIALS,
      email: 'bia@teste.local',
    });

    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
    expect(wrong.json().error.code).toBe('INVALID_CREDENTIALS');
    expect(wrong.headers['set-cookie']).toBeUndefined();
  });

  it('logout encerra a sessao no servidor', async () => {
    const cookie = cookieOf(await post('/auth/register', CREDENTIALS));
    const response = await post('/auth/logout', undefined, { cookie });

    expect(response.statusCode).toBe(204);
    expect(String(response.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await me(cookie)).statusCode).toBe(401);
  });

  it('o registro traz as partidas anonimas do navegador', async () => {
    const anonymousId = randomUUID();
    await repository.upsertPlayer(anonymousId);

    const response = await post('/auth/register', CREDENTIALS, {
      'x-player-id': anonymousId,
    });

    expect(response.json().account.id).toBe(anonymousId);
  });
});
