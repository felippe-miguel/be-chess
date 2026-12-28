/** Perfis, visibilidade entre contas, rating e estudos, via `inject()` (ADR-014). */
import { randomUUID } from 'node:crypto';

import { InMemoryGameRepository } from '@bechess/database';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';

interface Session {
  cookie: string;
  id: string;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const BLITZ = { initialMs: 180_000, incrementMs: 2_000 };

describe('perfis e partidas de outros jogadores', () => {
  let app: FastifyInstance;
  let ana: Session;
  let bia: Session;
  let eva: Session;

  async function signIn(displayName?: string): Promise<Session> {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        email: `${randomUUID()}@teste.local`,
        password: 'senha-de-teste',
        ...(displayName === undefined ? {} : { displayName }),
      },
    });
    expect(response.statusCode).toBe(201);
    return {
      cookie: String(response.headers['set-cookie']).split(';')[0]!,
      id: response.json().account.id,
    };
  }

  beforeEach(async () => {
    app = await buildApp({ repository: new InMemoryGameRepository() });
    ana = await signIn('Ana');
    bia = await signIn('Bia');
    eva = await signIn();
  });

  afterEach(async () => {
    await app.close();
  });

  function call(session: Session, method: Method, path: string, payload?: object) {
    return app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { cookie: session.cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  }

  const get = async (session: Session, path: string) =>
    (await call(session, 'GET', path)).json();

  /** Ana de brancas contra Bia, com relogio. */
  async function start(): Promise<string> {
    const created = await call(ana, 'POST', '/games', {
      opponentType: 'online',
      playerColor: 'w',
      timeControl: BLITZ,
    });
    const { id, inviteCode } = created.json().game;
    await call(bia, 'POST', `/invites/${inviteCode}/accept`);
    return id;
  }

  async function play(id: string) {
    await call(ana, 'POST', `/games/${id}/moves`, { uci: 'e2e4' });
    await call(bia, 'POST', `/games/${id}/moves`, { uci: 'e7e5' });
  }

  /** Bia desiste: vitoria de Ana. */
  async function finished(): Promise<string> {
    const id = await start();
    await play(id);
    await call(bia, 'POST', `/games/${id}/resign`);
    return id;
  }

  const analysis = (accuracy: object) => ({
    accuracy: { white: 90, black: 40, ...accuracy },
    positions: [],
  });

  it('conta: nome no registro, PATCH parcial e validacoes', async () => {
    const me = (await get(ana, '/auth/me')).account;
    expect(me).toMatchObject({
      name: 'Ana',
      displayName: 'Ana',
      bio: null,
      avatarUrl: null,
      importNames: [],
      boardTheme: null,
      pieceSet: null,
      classificationMode: null,
    });
    expect((await get(eva, '/auth/me')).account.name).toBe(
      `Jogador ${eva.id.slice(0, 4)}`,
    );

    const patched = await call(ana, 'PATCH', '/me', {
      bio: 'ola',
      importNames: ['ana99'],
      pieceSet: 'neo-2',
    });
    expect(patched.json().account).toMatchObject({
      displayName: 'Ana',
      bio: 'ola',
      importNames: ['ana99'],
      pieceSet: 'neo-2',
    });
    const cleared = await call(ana, 'PATCH', '/me', { bio: '' });
    expect(cleared.json().account).toMatchObject({ bio: null, pieceSet: 'neo-2' });

    for (const body of [
      { displayName: 'a' },
      { displayName: ' Ana' },
      { displayName: 'A\nna' },
      { bio: 'x'.repeat(301) },
      { bio: 'a\0' },
      { importNames: ['1', '2', '3', '4', '5', '6'] },
      { importNames: [''] },
      { boardTheme: 'Madeira!' },
      { classificationMode: 'expert' },
      { classificationMode: null },
    ]) {
      expect((await call(ana, 'PATCH', '/me', body)).statusCode).toBe(400);
    }
  });

  it('conta: o modo de analise e salvo e so o dono o ve', async () => {
    const patched = await call(ana, 'PATCH', '/me', { classificationMode: 'classic' });
    expect(patched.json().account.classificationMode).toBe('classic');
    expect((await get(ana, '/auth/me')).account.classificationMode).toBe('classic');
    expect((await get(eva, `/players/${ana.id}`)).player).not.toHaveProperty(
      'classificationMode',
    );
  });

  it('avatar: grava, serve e apaga; recusa conteudo invalido ou grande', async () => {
    const put = (mime: string, data: Buffer) =>
      call(ana, 'PUT', '/me/avatar', { mime, dataBase64: data.toString('base64') });

    const saved = (await put('image/png', PNG)).json().account;
    expect(saved.avatarUrl).toMatch(
      new RegExp(`^/api/v1/players/${ana.id}/avatar\\?v=\\d+$`),
    );
    const image = await app.inject({
      url: saved.avatarUrl,
      headers: { cookie: bia.cookie },
    });
    expect(image.statusCode).toBe(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.headers['x-content-type-options']).toBe('nosniff');
    expect(image.headers['cache-control']).toContain('private');
    expect(image.rawPayload).toEqual(PNG);
    expect((await app.inject({ url: saved.avatarUrl })).statusCode).toBe(401);

    const webp = Buffer.from('RIFF0000WEBPxx');
    expect((await put('image/webp', webp)).statusCode).toBe(200);
    for (const [mime, data] of [
      ['image/jpeg', PNG],
      ['image/png', Buffer.from('<svg/>')],
      ['image/png', Buffer.concat([PNG, Buffer.alloc(100 * 1024)])],
    ] as const) {
      const response = await put(mime, data);
      expect(response.statusCode).toBe(422);
      expect(response.json().error.code).toBe('INVALID_IMAGE');
    }

    const removed = await call(ana, 'DELETE', '/me/avatar');
    expect(removed.json().account.avatarUrl).toBeNull();
    expect((await call(bia, 'GET', `/players/${ana.id}/avatar`)).statusCode).toBe(404);
  });

  it('busca e perfil de outro jogador nao carregam e-mail', async () => {
    const id = await finished();
    await call(ana, 'PUT', `/games/${id}/analysis`, analysis({}));

    expect((await get(eva, '/players?q=an')).players).toEqual([
      {
        id: ana.id,
        name: 'Ana',
        bio: null,
        avatarUrl: null,
        importNames: [],
        createdAt: expect.any(String),
        ratings: { bullet: null, blitz: { rating: 1220, games: 1 }, rapid: null },
      },
    ]);
    expect((await get(eva, '/players')).players).toHaveLength(3);
    expect((await call(eva, 'GET', '/players?limit=51')).statusCode).toBe(400);

    for (const path of [
      '/players',
      `/players/${ana.id}`,
      `/players/${ana.id}/games`,
      `/players/${ana.id}/versus/${bia.id}`,
      '/ranking?speed=blitz',
      `/games/${id}`,
      `/games/${id}/analysis`,
      `/games/${id}/pgn`,
    ]) {
      const response = await call(eva, 'GET', path);
      expect(response.statusCode, path).toBe(200);
      expect(response.body, path).not.toContain('@teste.local');
      expect((await app.inject({ url: `/api/v1${path}` })).statusCode, path).toBe(401);
    }

    for (const missing of [randomUUID(), 'nao-e-uuid']) {
      const response = await call(eva, 'GET', `/players/${missing}`);
      expect(response.json().error.code).toBe('PLAYER_NOT_FOUND');
    }
  });

  it('terceiro nao le partida em andamento nem escreve em partida alheia', async () => {
    const id = await start();
    await play(id);
    const reads = ['', '/analysis', '/pgn'];
    for (const path of reads) {
      expect((await call(eva, 'GET', `/games/${id}${path}`)).statusCode).toBe(404);
    }
    expect((await get(eva, `/players/${ana.id}/games`)).games).toEqual([]);

    await call(bia, 'POST', `/games/${id}/resign`);
    for (const path of reads) {
      expect((await call(eva, 'GET', `/games/${id}${path}`)).statusCode).toBe(200);
    }
    expect((await get(eva, `/games/${id}`)).game).toMatchObject({
      viewerRole: 'spectator',
      playerColor: null,
      inviteCode: null,
      whitePlayer: { id: ana.id, name: 'Ana', avatarUrl: null },
    });
    expect((await get(bia, `/games/${id}`)).game).toMatchObject({
      viewerRole: 'participant',
      playerColor: 'b',
    });
    expect((await get(eva, '/games')).games).toEqual([]);

    for (const [method, path, body] of [
      ['POST', '/moves', { uci: 'g1f3' }],
      ['DELETE', '/moves?fromPly=1', undefined],
      ['DELETE', '', undefined],
      ['PUT', '/analysis', analysis({})],
      ['POST', '/resign', undefined],
      ['POST', '/timeout', undefined],
      ['POST', '/draw', { action: 'offer' }],
      ['POST', '/abort', undefined],
      ['POST', '/claim-abandonment', undefined],
      ['POST', '/rematch', undefined],
      ['GET', '/events', undefined],
    ] as const) {
      const response = await call(eva, method, `/games/${id}${path}`, body);
      expect(response.statusCode, `${method} ${path}`).toBe(404);
    }
    expect((await get(ana, `/games/${id}`)).moves).toHaveLength(2);
  });

  it('partida solo encerrada: terceiro le com a cor do dono; em andamento, 404', async () => {
    const created = await call(ana, 'POST', '/games', {
      opponentType: 'engine',
      playerColor: 'b',
      engine: { name: 'Stockfish', elo: null, level: 'max' },
    });
    const { id } = created.json().game;
    expect((await call(eva, 'GET', `/games/${id}`)).statusCode).toBe(404);
    await call(ana, 'POST', `/games/${id}/resign`);
    expect((await get(eva, `/games/${id}`)).game).toMatchObject({
      viewerRole: 'spectator',
      playerColor: 'b',
    });
    expect((await call(eva, 'DELETE', `/games/${id}`)).statusCode).toBe(404);
    expect((await get(eva, `/players/${ana.id}`)).ratingHistory).toEqual([]);
  });

  it('listagens alheias usam a cor e a precisao do jogador visitado', async () => {
    const id = await finished();
    const running = await start();
    await call(ana, 'PUT', `/games/${id}/analysis`, analysis({ white: 90 }));

    const only = async (path: string) => {
      const { games } = await get(eva, path);
      expect(games.map((game: { id: string }) => game.id)).toEqual([id]);
      return games[0];
    };
    // Bia nao tem analise: vale a de Ana.
    expect(await only(`/players/${bia.id}/games`)).toMatchObject({
      playerColor: 'b',
      viewerRole: 'spectator',
      accuracy: { white: 90 },
    });
    await call(bia, 'PUT', `/games/${id}/analysis`, analysis({ white: 70 }));
    expect((await only(`/players/${bia.id}/games`)).accuracy.white).toBe(70);
    expect((await only(`/players/${ana.id}/games`)).accuracy.white).toBe(90);
    expect(await only(`/players/${bia.id}/versus/${ana.id}`)).toMatchObject({
      playerColor: 'b',
    });
    expect((await get(eva, `/players/${ana.id}/versus/${eva.id}`)).games).toEqual([]);
    expect((await get(eva, `/players/${ana.id}/games?offset=1`)).games).toEqual([]);
    // O proprio dono tambem so ve as encerradas aqui.
    const own = (await get(ana, `/players/${ana.id}/games`)).games;
    expect(own.map((game: { id: string }) => game.id)).not.toContain(running);
  });

  it('importada entre duas contas traz o jogador dos dois lados', async () => {
    await call(ana, 'PATCH', '/me', { importNames: ['ana99'] });
    await call(bia, 'PATCH', '/me', { importNames: ['bia99'] });
    await call(bia, 'PUT', '/me/avatar', {
      mime: 'image/png',
      dataBase64: PNG.toString('base64'),
    });
    const pgn = '[White "ana99"]\n[Black "bia99"]\n[Result "1-0"]\n\n1. e4 e5 1-0';
    expect((await call(ana, 'POST', '/games/import', { pgn })).statusCode).toBe(201);

    for (const session of [ana, bia]) {
      expect((await get(session, '/games')).games[0]).toMatchObject({
        whitePlayer: { id: ana.id },
        blackPlayer: { id: bia.id, avatarUrl: expect.any(String) },
        playerColor: session === ana ? 'w' : 'b',
      });
    }
  });

  it('rating, historico e ranking', async () => {
    const id = await finished();
    // Menos de 2 lances nao conta.
    const short = await start();
    await call(bia, 'POST', `/games/${short}/resign`);

    expect((await get(eva, `/players/${ana.id}`)).ratingHistory).toEqual([
      { gameId: id, speed: 'blitz', rating: 1220, delta: 20, at: expect.any(String) },
    ]);
    expect((await get(eva, '/ranking?speed=blitz')).ranking).toEqual([
      { player: { id: ana.id, name: 'Ana', avatarUrl: null }, rating: 1220, games: 1 },
      { player: { id: bia.id, name: 'Bia', avatarUrl: null }, rating: 1180, games: 1 },
    ]);
    expect((await get(eva, '/ranking?speed=rapid')).ranking).toEqual([]);
    expect((await call(eva, 'GET', '/ranking')).statusCode).toBe(400);
  });

  it('resumo da analise: campos novos sao guardados e validados', async () => {
    const id = await finished();
    const phases = { opening: 90, middlegame: null, endgame: null };
    const summary = {
      phases: { white: phases, black: phases },
      mistakes: { white: { hanging: 1 }, black: {} },
      opening: { eco: 'C20', name: 'Abertura do peao do rei' },
    };
    const path = `/games/${id}/analysis`;
    expect((await call(ana, 'PUT', path, analysis(summary))).statusCode).toBe(204);
    expect((await get(eva, path)).analyses[0].accuracy).toMatchObject(summary);

    for (const bad of [
      { phases: { white: { ...phases, opening: 101 }, black: phases } },
      { mistakes: { white: { ['x'.repeat(31)]: 1 }, black: {} } },
      { opening: { eco: 'C200', name: 'x' } },
    ]) {
      expect((await call(ana, 'PUT', path, analysis(bad))).statusCode).toBe(400);
    }
  });

  it('treino: so as minhas encerradas com analise', async () => {
    const id = await finished();
    await finished();
    await call(bia, 'PUT', `/games/${id}/analysis`, analysis({}));

    const { games } = await get(ana, '/me/training-games');
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({
      game: { id, playerColor: 'w' },
      moves: [{ uci: 'e2e4' }, { uci: 'e7e5' }],
      positions: [],
    });
    expect((await get(eva, '/me/training-games')).games).toEqual([]);
    expect((await call(ana, 'GET', '/me/training-games?limit=21')).statusCode).toBe(400);
  });

  it('progresso de estudo e por jogador', async () => {
    const post = (solved: boolean, itemId = 'mate:1') =>
      call(ana, 'POST', '/me/study', { itemId, solved });

    expect((await post(false)).json().item).toMatchObject({
      attempts: 1,
      solvedAt: null,
    });
    const { solvedAt } = (await post(true)).json().item;
    expect((await post(false)).json().item).toMatchObject({ attempts: 3, solvedAt });
    expect((await get(ana, '/me/study')).items).toHaveLength(1);
    expect((await get(eva, '/me/study')).items).toEqual([]);
    expect((await post(true, 'com espaco')).statusCode).toBe(400);
  });
});
