/** Partidas entre duas contas, via `inject()` e repositorio em memoria (ADR-014). */
import { randomUUID } from 'node:crypto';
import { get as httpGet } from 'node:http';

import { InMemoryGameRepository } from '@chesslab/database';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../app.js';

interface Session {
  cookie: string;
  id: string;
}

describe('partidas online', () => {
  let app: FastifyInstance;
  let ana: Session;
  let bia: Session;
  let eva: Session;

  async function signIn(): Promise<Session> {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: `${randomUUID()}@teste.local`, password: 'senha-de-teste' },
    });
    return {
      cookie: String(response.headers['set-cookie']).split(';')[0]!,
      id: response.json().account.id,
    };
  }

  beforeEach(async () => {
    app = await buildApp({ repository: new InMemoryGameRepository() });
    ana = await signIn();
    bia = await signIn();
    eva = await signIn();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
  });

  function call(
    session: Session,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    payload?: object,
  ) {
    return app.inject({
      method,
      url: `/api/v1${path}`,
      headers: { cookie: session.cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  }

  async function create(body: object = {}) {
    const response = await call(ana, 'POST', '/games', {
      opponentType: 'online',
      playerColor: 'w',
      ...body,
    });
    expect(response.statusCode).toBe(201);
    return response.json().game;
  }

  async function start(body: object = {}) {
    const game = await create(body);
    const accepted = await call(bia, 'POST', `/invites/${game.inviteCode}/accept`);
    expect(accepted.statusCode).toBe(200);
    return game.id as string;
  }

  const move = (session: Session, id: string, uci: string) =>
    call(session, 'POST', `/games/${id}/moves`, { uci });
  const act = (session: Session, id: string, action: string) =>
    call(session, 'POST', `/games/${id}/draw`, { action });
  const code = (response: { json(): { error: { code: string } } }) =>
    response.json().error.code;

  it('convite: so o criador ve o codigo, o primeiro a aceitar entra', async () => {
    const game = await create();
    expect(game).toMatchObject({
      status: 'waiting',
      playerColor: 'w',
      blackPlayer: null,
      whitePlayer: { id: ana.id, name: `Jogador ${ana.id.slice(0, 4)}` },
    });
    expect(code(await move(ana, game.id, 'e2e4'))).toBe('GAME_NOT_IN_PROGRESS');
    expect((await call(bia, 'GET', `/games/${game.id}`)).statusCode).toBe(404);

    const invite = `/invites/${game.inviteCode}`;
    expect((await call(bia, 'GET', invite)).json()).toMatchObject({
      gameId: game.id,
      inviteeColor: 'b',
      inviter: { id: ana.id },
      timeControl: null,
    });
    expect(code(await call(ana, 'POST', `${invite}/accept`))).toBe('OWN_INVITE');

    const [first, second] = await Promise.all([
      call(bia, 'POST', `${invite}/accept`),
      call(eva, 'POST', `${invite}/accept`),
    ]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 404]);
    const [winner, loser] = first.statusCode === 200 ? [bia, eva] : [eva, bia];

    const joined = (await call(winner, 'POST', `${invite}/accept`)).json().game;
    expect(joined).toMatchObject({
      status: 'in_progress',
      playerColor: 'b',
      inviteCode: null,
    });
    expect(code(await call(loser, 'GET', invite))).toBe('INVITE_NOT_FOUND');
    expect((await call(ana, 'GET', invite)).statusCode).toBe(200);
    expect((await call(winner, 'GET', '/games')).json().games).toHaveLength(1);
    expect(JSON.stringify(joined)).not.toContain('@teste.local');
  });

  it('cada um so joga na sua vez, sem desfazer nem apagar; terceiros nao veem', async () => {
    const id = await start();

    expect(code(await move(bia, id, 'e7e5'))).toBe('NOT_YOUR_TURN');
    expect((await move(ana, id, 'e2e4')).statusCode).toBe(201);
    expect(code(await move(ana, id, 'd2d4'))).toBe('NOT_YOUR_TURN');
    expect((await move(bia, id, 'e7e5')).statusCode).toBe(201);

    expect(code(await call(ana, 'DELETE', `/games/${id}/moves?fromPly=1`))).toBe(
      'UNDO_NOT_ALLOWED',
    );
    expect(code(await call(ana, 'DELETE', `/games/${id}`))).toBe('GAME_SHARED');
    for (const [method, path] of [
      ['GET', ''],
      ['POST', '/resign'],
      ['POST', '/abort'],
      ['POST', '/rematch'],
      ['GET', '/analysis'],
      ['GET', '/events'],
      ['DELETE', ''],
    ] as const) {
      expect((await call(eva, method, `/games/${id}${path}`)).statusCode).toBe(404);
    }

    const { pgn } = (await call(bia, 'GET', `/games/${id}/pgn`)).json();
    expect(pgn).toContain(`[White "Jogador ${ana.id.slice(0, 4)}"]`);
    expect(pgn).toContain(`[Black "Jogador ${bia.id.slice(0, 4)}"]`);
  });

  it('desistencia derruba quem pediu; lance simultaneo nao reabre a partida', async () => {
    const id = await start();
    const [, resigned] = await Promise.all([
      move(ana, id, 'e2e4'),
      call(bia, 'POST', `/games/${id}/resign`),
    ]);
    expect(resigned.json().game).toMatchObject({
      status: 'finished',
      result: '1-0',
      resultReason: 'resignation',
    });

    const after = (await call(ana, 'GET', `/games/${id}`)).json();
    expect(after.game.status).toBe('finished');
    expect(after.game.currentFen).toBe(
      after.moves.at(-1)?.fenAfter ?? after.game.initialFen,
    );
  });

  it('empate: oferta, recusa, limpeza pelo lance do outro e aceite', async () => {
    const id = await start();

    expect(code(await act(ana, id, 'accept'))).toBe('NO_DRAW_OFFER');
    expect((await act(ana, id, 'offer')).json().game.drawOfferedBy).toBe('w');
    expect(code(await act(ana, id, 'offer'))).toBe('DRAW_ALREADY_OFFERED');
    expect(code(await act(ana, id, 'accept'))).toBe('NO_DRAW_OFFER');
    expect((await act(bia, id, 'decline')).json().game.drawOfferedBy).toBeNull();

    await act(ana, id, 'offer');
    expect((await move(ana, id, 'e2e4')).json().game.drawOfferedBy).toBe('w');
    expect((await move(bia, id, 'e7e5')).json().game.drawOfferedBy).toBeNull();

    await act(bia, id, 'offer');
    // Oferecer com a oferta do outro pendente e aceitar.
    expect((await act(ana, id, 'offer')).json().game).toMatchObject({
      status: 'finished',
      result: '1/2-1/2',
      resultReason: 'agreement',
      drawOfferedBy: null,
    });
  });

  it('abortar: antes do segundo lance, ou cancelando o convite', async () => {
    const waiting = await create();
    const cancelled = await call(ana, 'POST', `/games/${waiting.id}/abort`);
    expect(cancelled.json().game).toMatchObject({ status: 'abandoned', result: null });
    expect(code(await call(bia, 'POST', `/invites/${waiting.inviteCode}/accept`))).toBe(
      'INVITE_NOT_FOUND',
    );
    expect((await call(ana, 'GET', '/games')).json().games).toEqual([]);

    const id = await start();
    await move(ana, id, 'e2e4');
    expect((await call(bia, 'POST', `/games/${id}/abort`)).statusCode).toBe(200);
    expect((await call(bia, 'DELETE', `/games/${id}`)).statusCode).toBe(204);

    const late = await start();
    await move(ana, late, 'e2e4');
    await move(bia, late, 'e7e5');
    expect(code(await call(ana, 'POST', `/games/${late}/abort`))).toBe(
      'ABORT_NOT_ALLOWED',
    );
  });

  it('bandeira sem material para o mate e empate', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.now();
    vi.setSystemTime(t0);
    // Brancas so com rei e cavalo; as pretas e que estouram o tempo.
    const id = await start({
      initialFen: '4k2r/8/8/8/8/8/8/4K1N1 w - - 0 1',
      timeControl: { initialMs: 15_000, incrementMs: 0 },
    });
    await move(ana, id, 'g1f3');
    vi.setSystemTime(t0 + 60_000);

    const response = await call(ana, 'POST', `/games/${id}/timeout`);
    expect(response.json().game).toMatchObject({
      result: '1/2-1/2',
      resultReason: 'timeout',
    });
  });

  it('abandono: so sem relogio, na vez do outro e depois de 3 dias', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.now();
    vi.setSystemTime(t0);
    const id = await start();
    await move(ana, id, 'e2e4');
    const claim = (session: Session) =>
      call(session, 'POST', `/games/${id}/claim-abandonment`);

    vi.setSystemTime(t0 + 71 * 3_600_000);
    expect(code(await claim(ana))).toBe('ABANDONMENT_NOT_ALLOWED');
    await act(ana, id, 'offer');

    vi.setSystemTime(t0 + 72 * 3_600_000);
    expect(code(await claim(bia))).toBe('ABANDONMENT_NOT_ALLOWED');
    expect((await claim(ana)).json().game).toMatchObject({
      result: '1-0',
      resultReason: 'abandonment',
    });
  });

  it('revanche: uma so, com cores trocadas, e o outro pedido aceita', async () => {
    const id = await start({ timeControl: { initialMs: 60_000, incrementMs: 1_000 } });
    const rematch = (session: Session) => call(session, 'POST', `/games/${id}/rematch`);
    expect(code(await rematch(ana))).toBe('REMATCH_NOT_ALLOWED');
    await call(ana, 'POST', `/games/${id}/resign`);

    const first = (await rematch(bia)).json().game;
    expect(first).toMatchObject({
      status: 'waiting',
      playerColor: 'w',
      timeControl: { initialMs: 60_000, incrementMs: 1_000 },
    });
    expect((await rematch(bia)).json().game.id).toBe(first.id);
    expect((await call(ana, 'GET', `/games/${id}`)).json().game.rematchGameId).toBe(
      first.id,
    );

    const accepted = (await rematch(ana)).json().game;
    expect(accepted).toMatchObject({
      id: first.id,
      status: 'in_progress',
      playerColor: 'b',
    });
  });

  it('revanche cancelada libera outro pedido e nunca expoe convite', async () => {
    const id = await start();
    await call(ana, 'POST', `/games/${id}/resign`);
    const first = (await call(bia, 'POST', `/games/${id}/rematch`)).json().game;
    expect(first.inviteCode).toBeNull();

    await call(bia, 'POST', `/games/${first.id}/abort`);
    const second = (await call(ana, 'POST', `/games/${id}/rematch`)).json().game;
    expect(second.id).not.toBe(first.id);
    expect(second.status).toBe('waiting');
  });

  it('revanche pedida pelos dois ao mesmo tempo cria uma partida so', async () => {
    const id = await start();
    await call(ana, 'POST', `/games/${id}/resign`);

    const [mine, theirs] = await Promise.all(
      [ana, bia].map((session) => call(session, 'POST', `/games/${id}/rematch`)),
    );
    expect(mine!.json().game.id).toBe(theirs!.json().game.id);
    expect((await call(ana, 'GET', '/games')).json().games).toHaveLength(2);
  });

  it('analise: so depois do fim, uma por jogador, a de quem pede primeiro', async () => {
    const id = await start();
    const url = `/games/${id}/analysis`;
    const save = (session: Session, white: number) =>
      call(session, 'PUT', url, { positions: [], accuracy: { white, black: 50 } });
    expect(code(await call(ana, 'GET', url))).toBe('GAME_IN_PROGRESS');
    expect(code(await save(ana, 90))).toBe('GAME_IN_PROGRESS');
    await call(ana, 'POST', `/games/${id}/resign`);

    await save(bia, 70);
    const accuracyOfAna = async () =>
      (await call(ana, 'GET', '/games')).json().games[0].accuracy.white;
    expect(await accuracyOfAna()).toBe(70);

    await save(ana, 90);
    expect(await accuracyOfAna()).toBe(90);
    for (const [session, expected] of [
      [ana, [ana.id, bia.id]],
      [bia, [bia.id, ana.id]],
    ] as const) {
      const { analyses } = (await call(session, 'GET', url)).json();
      expect(analyses.map((entry: { player: Session }) => entry.player.id)).toEqual(
        expected,
      );
    }
  });

  it('tempo fora dos limites devolve 422', async () => {
    for (const timeControl of [
      { initialMs: 14_000, incrementMs: 0 },
      { initialMs: 10_800_001, incrementMs: 0 },
      { initialMs: 60_000, incrementMs: 180_001 },
    ]) {
      const response = await call(ana, 'POST', '/games', {
        opponentType: 'online',
        playerColor: 'w',
        timeControl,
      });
      expect(response.statusCode).toBe(422);
      expect(code(response)).toBe('INVALID_TIME_CONTROL');
    }
  });

  it('SSE: snapshot e presenca ao conectar, novo snapshot no lance, e o close nao trava', async () => {
    const id = await start();
    const address = await app.listen({ host: '127.0.0.1', port: 0 });

    let received = '';
    const stream = await new Promise<import('node:http').IncomingMessage>(
      (resolve, reject) => {
        httpGet(
          `${address}/api/v1/games/${id}/events`,
          { headers: { cookie: bia.cookie } },
          resolve,
        ).on('error', reject);
      },
    );
    stream.setEncoding('utf8');
    stream.on('data', (chunk: string) => (received += chunk));
    const ended = new Promise((resolve) => stream.on('end', resolve));

    expect(stream.headers['content-type']).toContain('text/event-stream');
    expect(stream.headers['x-accel-buffering']).toBe('no');
    await vi.waitFor(() => {
      expect(received).toContain('event: snapshot');
      expect(received).toContain('event: presence\ndata: {"white":false,"black":true}');
    });

    await move(ana, id, 'e2e4');
    await vi.waitFor(() => expect(received).toContain('"uci":"e2e4"'));

    await app.close();
    await ended;
  });
});
