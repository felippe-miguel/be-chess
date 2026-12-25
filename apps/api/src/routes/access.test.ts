/** Cadastro por convite, troca de senha e limites por IP (ADR-051). */
import { randomUUID } from 'node:crypto';

import { InMemoryGameRepository } from '@chesslab/database';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { runAdmin } from '../admin-commands.js';
import { buildApp } from '../app.js';

const PASSWORD = 'senha-de-teste';

let app: FastifyInstance;
let repository: InMemoryGameRepository;

async function start(env: Record<string, string> = {}): Promise<void> {
  for (const [name, value] of Object.entries(env)) {
    vi.stubEnv(name, value);
  }
  repository = new InMemoryGameRepository();
  app = await buildApp({ repository });
}

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  await app.close();
});

function post(url: string, payload: object, headers: Record<string, string> = {}) {
  return app.inject({ method: 'POST', url: `/api/v1${url}`, headers, payload });
}

function register(inviteCode?: string, email = `${randomUUID()}@teste.local`) {
  return post('/auth/register', {
    email,
    password: PASSWORD,
    ...(inviteCode === undefined ? {} : { inviteCode }),
  });
}

const cookieOf = (response: { headers: Record<string, unknown> }) =>
  String(response.headers['set-cookie']).split(';')[0]!;

async function signupInvite(args: string[] = []): Promise<string> {
  const link = await runAdmin(
    ['create-invite', ...args],
    repository,
    'https://chess.example.com/',
  );
  expect(link).toMatch(/^https:\/\/chess\.example\.com\/#\/cadastro\/[\w-]{12}$/);
  return link.split('/').at(-1)!;
}

describe('cadastro aberto', () => {
  it('e o default e dispensa convite', async () => {
    await start();
    const config = await app.inject({ method: 'GET', url: '/api/v1/auth/config' });
    expect(config.json()).toEqual({ registration: 'open' });
    expect((await register()).statusCode).toBe(201);
  });
});

describe('cadastro por convite', () => {
  it('recusa sem convite ou com codigo invalido', async () => {
    await start({ REGISTRATION: 'invite' });
    const config = await app.inject({ method: 'GET', url: '/api/v1/auth/config' });
    expect(config.json()).toEqual({ registration: 'invite' });

    for (const code of [undefined, '', 'nao-existe']) {
      const response = await register(code);
      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe('INVITE_REQUIRED');
    }
  });

  it('o convite vale uma vez, e e-mail repetido nao o gasta', async () => {
    await start({ REGISTRATION: 'invite' });
    expect((await register(await signupInvite(), 'ana@teste.local')).statusCode).toBe(
      201,
    );

    const code = await signupInvite();
    expect((await register(code, 'ana@teste.local')).json().error.code).toBe(
      'EMAIL_TAKEN',
    );
    expect((await register(code)).statusCode).toBe(201);
    expect((await register(code)).statusCode).toBe(403);
  });

  it('duas requisicoes simultaneas: so uma passa', async () => {
    await start({ REGISTRATION: 'invite' });
    const code = await signupInvite();
    const statuses = (await Promise.all([register(code), register(code)])).map(
      (response) => response.statusCode,
    );
    expect(statuses.sort()).toEqual([201, 403]);
  });

  it('convite vencido nao vale', async () => {
    await start({ REGISTRATION: 'invite' });
    const code = await signupInvite(['--days', '1']);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 25 * 60 * 60 * 1000);
    expect((await register(code)).statusCode).toBe(403);
  });

  it('o convite de uma partida que espera adversario tambem cadastra, sem ser gasto', async () => {
    await start({ REGISTRATION: 'invite' });
    const host = cookieOf(await register(await signupInvite()));
    const created = await post(
      '/games',
      { opponentType: 'online', playerColor: 'w' },
      { cookie: host },
    );
    const code = created.json().game.inviteCode as string;

    const guest = await register(code);
    expect(guest.statusCode).toBe(201);
    expect((await register(code)).statusCode).toBe(201);

    await post(`/invites/${code}/accept`, {}, { cookie: cookieOf(guest) });
    expect((await register(code)).statusCode).toBe(403);
  });
});

describe('troca de senha', () => {
  const EMAIL = 'ana@teste.local';
  const NEW_PASSWORD = 'outra-senha-1';

  const me = async (cookie: string) =>
    (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } }))
      .statusCode;
  const login = (password: string) => post('/auth/login', { email: EMAIL, password });
  const change = (cookie: string, currentPassword: string) =>
    post('/auth/password', { currentPassword, newPassword: NEW_PASSWORD }, { cookie });

  it('troca, mantem a sessao atual e encerra as outras', async () => {
    await start();
    const current = cookieOf(await register(undefined, EMAIL));
    const other = cookieOf(await login(PASSWORD));

    const wrong = await change(current, 'errada');
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().error.code).toBe('INVALID_CREDENTIALS');

    expect((await change(current, PASSWORD)).statusCode).toBe(204);
    expect(await me(current)).toBe(200);
    expect(await me(other)).toBe(401);
    expect((await login(PASSWORD)).statusCode).toBe(401);
    expect((await login(NEW_PASSWORD)).statusCode).toBe(200);
  });

  it('exige sessao e limita as tentativas, sem travar o login', async () => {
    await start();
    expect((await change('', PASSWORD)).statusCode).toBe(401);
    const cookie = cookieOf(await register(undefined, EMAIL));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await change(cookie, 'errada')).statusCode).toBe(401);
    }
    expect((await change(cookie, PASSWORD)).statusCode).toBe(429);
    expect((await login(PASSWORD)).statusCode).toBe(200);
  });

  it('reset-password da CLI gera senha temporaria e encerra tudo', async () => {
    await start();
    const cookie = cookieOf(await register(undefined, EMAIL));
    const output = await runAdmin(
      ['reset-password', ' ANA@teste.local '],
      repository,
      'http://localhost',
    );
    const temporary = output.split(': ')[1]!;

    expect(await me(cookie)).toBe(401);
    expect((await login(PASSWORD)).statusCode).toBe(401);
    expect((await login(temporary)).statusCode).toBe(200);
  });

  it('a CLI recusa comando, prazo e e-mail errados', async () => {
    await start();
    const run = (...args: string[]) => runAdmin(args, repository, 'http://localhost');
    await expect(run()).rejects.toThrow('uso:');
    await expect(run('create-invite', '--days', '0')).rejects.toThrow('--days');
    await expect(run('reset-password', 'x@teste.local')).rejects.toThrow('Nenhuma conta');
  });
});

describe('limite por IP', () => {
  const lookup = (forwardedFor?: string) =>
    app.inject({
      method: 'GET',
      url: '/api/v1/invites/nao-existe',
      headers: forwardedFor === undefined ? {} : { 'x-forwarded-for': forwardedFor },
    });

  async function exhaust(forwardedFor: string): Promise<void> {
    // Sem sessao a rota responde 401, e o pedido conta do mesmo jeito.
    for (let request = 0; request < 60; request += 1) {
      expect((await lookup(forwardedFor)).statusCode).toBe(401);
    }
  }

  it('sem proxy confiavel, X-Forwarded-For e ignorado', async () => {
    await start();
    await exhaust('203.0.113.1');
    const blocked = await lookup('203.0.113.2');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('TOO_MANY_REQUESTS');
  });

  it('com um proxy, vale o ultimo endereco da lista', async () => {
    await start({ TRUST_PROXY_HOPS: '1' });
    await exhaust('203.0.113.1');
    // O que o cliente poe antes nao muda quem ele e.
    expect((await lookup('198.51.100.9, 203.0.113.1')).statusCode).toBe(429);
    expect((await lookup('203.0.113.2')).statusCode).toBe(401);
  });

  it('com dois proxies (Caddy e nginx), pula o endereco do de fora', async () => {
    await start({ TRUST_PROXY_HOPS: '2' });
    await exhaust('203.0.113.1, 10.0.0.2');
    expect((await lookup('203.0.113.1, 10.0.0.3')).statusCode).toBe(429);
    expect((await lookup('203.0.113.2, 10.0.0.2')).statusCode).toBe(401);
  });

  it('cadastro e criacao de partida tambem tem teto', async () => {
    await start({ REGISTRATION: 'invite' });
    const host = cookieOf(await register(await signupInvite()));
    for (let request = 1; request < 20; request += 1) {
      expect((await register()).statusCode).toBe(403);
    }
    expect((await register()).statusCode).toBe(429);

    const create = () => post('/games', { opponentType: 'human' }, { cookie: host });
    for (let request = 0; request < 60; request += 1) {
      expect((await create()).statusCode).toBe(201);
    }
    expect((await create()).statusCode).toBe(429);
  });
});
