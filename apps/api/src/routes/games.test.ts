/**
 * Testes de integracao dos endpoints de partida, via `app.inject()` contra
 * um `InMemoryGameRepository` (ADR-014) — nenhum teste aqui depende de
 * Postgres.
 */
import { randomUUID } from 'node:crypto';

import { InMemoryGameRepository } from '@bechess/database';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../app.js';

interface TimeControlDto {
  initialMs: number;
  incrementMs: number;
}

interface ClockDto {
  whiteMs: number;
  blackMs: number;
  running: string | null;
  runningSince: string | null;
}

interface GameDto {
  id: string;
  playerId: string;
  opponentType: string;
  playerColor: string | null;
  engine: { name: string; elo: number | null; level: string } | null;
  initialFen: string;
  currentFen: string;
  status: string;
  result: string | null;
  resultReason: string | null;
  timeControl: TimeControlDto | null;
  clock: ClockDto | null;
  createdAt: string;
  updatedAt: string;
}

interface MoveDto {
  ply: number;
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  clockRemainingMs: number | null;
}

/** Registra uma conta nova e devolve o cookie da sessao dela. */
async function signIn(app: FastifyInstance): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: `${randomUUID()}@teste.local`, password: 'senha-de-teste' },
  });
  expect(response.statusCode).toBe(201);
  return String(response.headers['set-cookie']).split(';')[0]!;
}

interface ErrorEnvelope {
  error: { code: string; message: string };
}

interface GameWithServerNow {
  game: GameDto;
  moves: MoveDto[];
  serverNow: string;
}

describe('games routes', () => {
  let app: FastifyInstance;
  let cookie: string;

  beforeEach(async () => {
    app = await buildApp({ repository: new InMemoryGameRepository() });
    cookie = await signIn(app);
  });

  afterEach(async () => {
    await app.close();
  });

  function headers(session: string = cookie): Record<string, string> {
    return { cookie: session };
  }

  async function createHotSeatGame(): Promise<GameDto> {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      headers: headers(),
      payload: { opponentType: 'human' },
    });
    expect(response.statusCode).toBe(201);
    return (response.json() as { game: GameDto; moves: MoveDto[] }).game;
  }

  // --- caminho feliz -------------------------------------------------

  it('cria uma partida hot-seat, aplica 3 lances e os devolve na ordem certa', async () => {
    const game = await createHotSeatGame();
    expect(game.opponentType).toBe('human');
    expect(game.status).toBe('in_progress');
    expect(game.playerColor).toBeNull();
    expect(game.engine).toBeNull();

    const moves = ['e2e4', 'e7e5', 'g1f3'];
    let lastGame: GameDto | undefined;
    for (const uci of moves) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/games/${game.id}/moves`,
        headers: headers(),
        payload: { uci },
      });
      expect(response.statusCode).toBe(201);
      lastGame = (response.json() as { move: MoveDto; game: GameDto }).game;
    }

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect(getResponse.statusCode).toBe(200);
    const body = getResponse.json() as { game: GameDto; moves: MoveDto[] };
    expect(body.moves).toHaveLength(3);
    expect(body.moves.map((move) => move.uci)).toEqual(moves);
    expect(body.moves.map((move) => move.ply)).toEqual([1, 2, 3]);
    expect(body.game.currentFen).toBe(lastGame?.currentFen);
    expect(body.game.currentFen).toBe(body.moves[2]?.fenAfter);
  });

  it('cria uma partida contra a engine e devolve o metadado de engine aninhado', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      headers: headers(),
      payload: {
        opponentType: 'engine',
        playerColor: 'w',
        engine: { name: 'stockfish', elo: 1500, level: 'intermediate' },
      },
    });
    expect(response.statusCode).toBe(201);
    const { game } = response.json() as { game: GameDto; moves: MoveDto[] };
    expect(game.playerColor).toBe('w');
    expect(game.engine).toEqual({ name: 'stockfish', elo: 1500, level: 'intermediate' });

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    const body = getResponse.json() as { game: GameDto; moves: MoveDto[] };
    expect(body.game.engine).toEqual({
      name: 'stockfish',
      elo: 1500,
      level: 'intermediate',
    });
  });

  // --- sessao ----------------------------------------------------------

  it('devolve 401 sem cookie de sessao, mesmo com o antigo x-player-id', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/games',
      headers: { 'x-player-id': randomUUID() },
    });
    expect(response.statusCode).toBe(401);
    expect((response.json() as ErrorEnvelope).error.code).toBe('UNAUTHENTICATED');
  });

  it('devolve 401 com um token de sessao inventado', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/games',
      headers: { cookie: 'bechess_session=inventado' },
    });
    expect(response.statusCode).toBe(401);
  });

  // --- escopo por jogador ------------------------------------------------

  it('404 ao buscar a partida de outro jogador, e ela nao aparece no GET /games do primeiro', async () => {
    const game = await createHotSeatGame();
    const otherCookie = await signIn(app);

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(otherCookie),
    });
    expect(getResponse.statusCode).toBe(404);
    expect((getResponse.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_FOUND');

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/games',
      headers: headers(otherCookie),
    });
    const listBody = listResponse.json() as { games: GameDto[] };
    expect(listBody.games).toHaveLength(0);
  });

  // --- lance ilegal --------------------------------------------------

  it('lance ilegal devolve 422 ILLEGAL_MOVE e nao persiste nada', async () => {
    const game = await createHotSeatGame();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/moves`,
      headers: headers(),
      payload: { uci: 'e2e5' },
    });
    expect(response.statusCode).toBe(422);
    expect((response.json() as ErrorEnvelope).error.code).toBe('ILLEGAL_MOVE');

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    const body = getResponse.json() as { game: GameDto; moves: MoveDto[] };
    expect(body.moves).toHaveLength(0);
    expect(body.game.currentFen).toBe(game.currentFen);
  });

  // --- partida terminada -----------------------------------------------

  it('lance em partida terminada (xeque-mate) devolve 409 GAME_NOT_IN_PROGRESS', async () => {
    const game = await createHotSeatGame();
    const mateMoves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];

    let lastGame: GameDto | undefined;
    for (const uci of mateMoves) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/games/${game.id}/moves`,
        headers: headers(),
        payload: { uci },
      });
      expect(response.statusCode).toBe(201);
      lastGame = (response.json() as { move: MoveDto; game: GameDto }).game;
    }
    expect(lastGame?.status).toBe('finished');
    expect(lastGame?.result).toBe('0-1');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/moves`,
      headers: headers(),
      payload: { uci: 'a2a3' },
    });
    expect(response.statusCode).toBe(409);
    expect((response.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_IN_PROGRESS');
  });

  // --- expectedPly / corrida -------------------------------------------

  it('expectedPly errado devolve 409 PLY_CONFLICT sem aplicar o lance', async () => {
    const game = await createHotSeatGame();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/moves`,
      headers: headers(),
      payload: { uci: 'e2e4', expectedPly: 5 },
    });
    expect(response.statusCode).toBe(409);
    expect((response.json() as ErrorEnvelope).error.code).toBe('PLY_CONFLICT');
  });

  it('repetir o mesmo expectedPly (corrida) devolve 409 PLY_CONFLICT na segunda chamada', async () => {
    const game = await createHotSeatGame();

    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/moves`,
      headers: headers(),
      payload: { uci: 'e2e4', expectedPly: 1 },
    });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/moves`,
      headers: headers(),
      payload: { uci: 'd2d4', expectedPly: 1 },
    });
    expect(second.statusCode).toBe(409);
    expect((second.json() as ErrorEnvelope).error.code).toBe('PLY_CONFLICT');
  });

  // --- desfazer / truncar ------------------------------------------------

  it('DELETE /games/:id/moves?fromPly=2 remove do ply 2 em diante e recalcula o estado', async () => {
    const game = await createHotSeatGame();
    for (const uci of ['e2e4', 'e7e5', 'g1f3']) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/v1/games/${game.id}/moves`,
        headers: headers(),
        payload: { uci },
      });
      expect(response.statusCode).toBe(201);
    }

    const response = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}/moves?fromPly=2`,
      headers: headers(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as { game: GameDto; moves: MoveDto[] };
    expect(body.moves).toHaveLength(1);
    expect(body.moves[0]?.uci).toBe('e2e4');
    expect(body.game.currentFen).toBe(body.moves[0]?.fenAfter);
  });

  it('DELETE /games/:id/moves?fromPly=0 devolve 400 INVALID_PLY', async () => {
    const game = await createHotSeatGame();
    const response = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}/moves?fromPly=0`,
      headers: headers(),
    });
    expect(response.statusCode).toBe(400);
    expect((response.json() as ErrorEnvelope).error.code).toBe('INVALID_PLY');
  });

  // --- importacao de PGN ------------------------------------------------

  it('importa um PGN valido e o round-trip via GET /games/:id/pgn devolve um PGN equivalente', async () => {
    const pgn = '1. e4 e5 2. Nf3 Nc6 *';
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      headers: headers(),
      payload: { pgn },
    });
    expect(response.statusCode).toBe(201);
    const { game, moves } = response.json() as { game: GameDto; moves: MoveDto[] };
    expect(moves).toHaveLength(4);

    const pgnResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}/pgn`,
      headers: headers(),
    });
    expect(pgnResponse.statusCode).toBe(200);
    const { pgn: exportedPgn } = pgnResponse.json() as { pgn: string };
    expect(exportedPgn).toContain('e4');
    expect(exportedPgn).toContain('Nc6');
  });

  it('partida importada ja decidida guarda nomes e resultado, e recusa lance novo', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      headers: headers(),
      payload: {
        pgn: '[White "alice"]\n[Black "bob"]\n[Result "0-1"]\n\n1. e4 e5 0-1',
      },
    });
    expect(response.statusCode).toBe(201);
    const { game } = response.json() as { game: GameDto };
    expect(game).toMatchObject({
      whiteName: 'alice',
      blackName: 'bob',
      status: 'finished',
      result: '0-1',
      resultReason: null,
    });

    const move = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/moves`,
      headers: headers(),
      payload: { uci: 'g1f3' },
    });
    expect(move.statusCode).toBe(409);
    expect((move.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_IN_PROGRESS');
  });

  it('importar um PGN invalido devolve 422 INVALID_PGN', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/games/import',
      headers: headers(),
      payload: { pgn: 'isto nao e um pgn valido' },
    });
    expect(response.statusCode).toBe(422);
    expect((response.json() as ErrorEnvelope).error.code).toBe('INVALID_PGN');
  });

  it('GET /games/:id/pgn devolve 404 GAME_NOT_FOUND para um id desconhecido', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/games/in-memory-game-999/pgn',
      headers: headers(),
    });
    expect(response.statusCode).toBe(404);
    expect((response.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_FOUND');
  });

  // --- listagem: limit/offset e ordenacao ------------------------------

  it('GET /games respeita limit/offset e devolve a mais recente primeiro', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const game = await createHotSeatGame();
      ids.push(game.id);
    }

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/games?limit=2&offset=1',
      headers: headers(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as { games: GameDto[] };
    expect(body.games).toHaveLength(2);
    // Mais recente primeiro: offset=1 pula a ultima criada (ids[2]).
    expect(body.games.map((game) => game.id)).toEqual([ids[1], ids[0]]);
  });

  // --- exclusao de partida ----------------------------------------------

  it('DELETE /games/:id de partida propria devolve 204 e a partida deixa de existir', async () => {
    const game = await createHotSeatGame();

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect(deleteResponse.statusCode).toBe(204);
    expect(deleteResponse.body).toBe('');

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect(getResponse.statusCode).toBe(404);
    expect((getResponse.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_FOUND');

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/games',
      headers: headers(),
    });
    const listBody = listResponse.json() as { games: GameDto[] };
    expect(listBody.games.map((g) => g.id)).not.toContain(game.id);
  });

  it('DELETE /games/:id tambem exclui os lances da partida', async () => {
    const game = await createHotSeatGame();
    const moveResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/moves`,
      headers: headers(),
      payload: { uci: 'e2e4' },
    });
    expect(moveResponse.statusCode).toBe(201);

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect(deleteResponse.statusCode).toBe(204);

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect(getResponse.statusCode).toBe(404);
  });

  it('DELETE /games/:id com id desconhecido devolve 404 GAME_NOT_FOUND', async () => {
    const response = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${randomUUID()}`,
      headers: headers(),
    });
    expect(response.statusCode).toBe(404);
    expect((response.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_FOUND');
  });

  it('DELETE /games/:id de partida de outro jogador devolve 404 e a partida continua acessivel para o dono', async () => {
    const game = await createHotSeatGame();
    const otherCookie = await signIn(app);

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}`,
      headers: headers(otherCookie),
    });
    expect(deleteResponse.statusCode).toBe(404);
    expect((deleteResponse.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_FOUND');

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect(getResponse.statusCode).toBe(200);
  });

  it('DELETE /games/:id sem sessao devolve 401', async () => {
    const game = await createHotSeatGame();

    const response = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}`,
    });
    expect(response.statusCode).toBe(401);
    expect((response.json() as ErrorEnvelope).error.code).toBe('UNAUTHENTICATED');
  });

  it('DELETE /games/:id de partida em andamento (in_progress) tambem exclui', async () => {
    const game = await createHotSeatGame();
    expect(game.status).toBe('in_progress');

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect(deleteResponse.statusCode).toBe(204);
  });

  it('limit=0 e limit=101 devolvem 400 VALIDATION_ERROR', async () => {
    const zero = await app.inject({
      method: 'GET',
      url: '/api/v1/games?limit=0',
      headers: headers(),
    });
    expect(zero.statusCode).toBe(400);
    expect((zero.json() as ErrorEnvelope).error.code).toBe('VALIDATION_ERROR');

    const tooMany = await app.inject({
      method: 'GET',
      url: '/api/v1/games?limit=101',
      headers: headers(),
    });
    expect(tooMany.statusCode).toBe(400);
    expect((tooMany.json() as ErrorEnvelope).error.code).toBe('VALIDATION_ERROR');
  });
});

// --- relogio de xadrez (M4, fatia C) -------------------------------------
//
// A rota chama `new Date()` internamente para capturar o `now` de cada
// requisicao, entao esses testes precisam controlar a passagem do tempo sem
// depender de `sleep()` real. Usamos fake timers do vitest, mas so para
// `Date` (`toFake: ['Date']`): assim `vi.setSystemTime` controla o relogio
// que a rota le, sem mexer em setTimeout/setImmediate/microtasks, que o
// Fastify usa internamente em `app.inject()` — fakear tambem os timers
// trava a resolucao das promises do inject.
describe('games routes — analise salva', () => {
  let app: FastifyInstance;
  let cookie: string;
  let url: string;

  const position = {
    ply: 0,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    cpWhitePov: 30,
    bestMove: 'e2e4',
    depth: 12,
    candidates: [
      { rank: 1, uci: 'e2e4', san: 'e4', cpWhitePov: 30, continuationSan: ['e4', 'e5'] },
    ],
  };

  beforeEach(async () => {
    app = await buildApp({ repository: new InMemoryGameRepository() });
    cookie = await signIn(app);
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      headers: { cookie },
      payload: { opponentType: 'human' },
    });
    url = `/api/v1/games/${created.json().game.id}/analysis`;
  });

  afterEach(async () => {
    await app.close();
  });

  const get = (session = cookie) =>
    app.inject({ method: 'GET', url, headers: { cookie: session } });
  const put = (positions: unknown[], session = cookie) =>
    app.inject({
      method: 'PUT',
      url,
      headers: { cookie: session },
      payload: { positions },
    });

  it('vazia ate gravar, e devolve o que foi gravado', async () => {
    expect((await get()).json()).toEqual({ analyses: [] });
    expect((await put([position])).statusCode).toBe(204);
    expect((await get()).json().analyses).toMatchObject([{ positions: [position] }]);
  });

  it('a listagem traz a precisao da analise completa', async () => {
    const list = () =>
      app.inject({ method: 'GET', url: '/api/v1/games', headers: { cookie } });
    expect((await list()).json().games[0].accuracy).toBeNull();

    const counts = { white: { best: 3 }, black: { blunder: 1 } };
    const accuracy = { white: 88.2, black: 71, counts };
    await app.inject({
      method: 'PUT',
      url,
      headers: { cookie },
      payload: { positions: [position], accuracy },
    });

    expect((await list()).json().games[0].accuracy).toEqual(accuracy);
  });

  it('guarda as etiquetas de cada lado, que sao opcionais', async () => {
    const save = (accuracy: unknown) =>
      app.inject({
        method: 'PUT',
        url,
        headers: { cookie },
        payload: { positions: [position], accuracy },
      });
    const listed = async () =>
      (
        await app.inject({ method: 'GET', url: '/api/v1/games', headers: { cookie } })
      ).json().games[0].accuracy;
    const accuracy = {
      white: 88,
      black: 71,
      insights: { white: { developed: 3 }, black: { 'hanging-piece': 1 } },
    };

    expect((await save(accuracy)).statusCode).toBe(204);
    expect(await listed()).toEqual(accuracy);
    expect((await save({ white: 88, black: 71 })).statusCode).toBe(204);
    expect(await listed()).toEqual({ white: 88, black: 71 });
    const negative = { white: { developed: -1 }, black: {} };
    expect((await save({ ...accuracy, insights: negative })).statusCode).toBe(400);
  });

  it('400 para posicao fora do formato', async () => {
    expect((await put([{ ply: 0 }])).statusCode).toBe(400);
  });

  it('404 para a partida de outra conta', async () => {
    const other = await signIn(app);
    expect((await get(other)).statusCode).toBe(404);
    expect((await put([position], other)).statusCode).toBe(404);
  });
});

describe('games routes — relogio de xadrez', () => {
  let app: FastifyInstance;
  let cookie: string;

  const T0 = new Date('2026-01-01T00:00:00.000Z');

  beforeEach(async () => {
    app = await buildApp({ repository: new InMemoryGameRepository() });
    cookie = await signIn(app);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
  });

  function headers(session: string = cookie): Record<string, string> {
    return { cookie: session };
  }

  async function createGameWithTimeControl(
    timeControl: TimeControlDto | null,
  ): Promise<GameDto> {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      headers: headers(),
      payload: { opponentType: 'human', timeControl },
    });
    expect(response.statusCode).toBe(201);
    return (response.json() as GameWithServerNow).game;
  }

  async function postMove(gameId: string, uci: string) {
    return app.inject({
      method: 'POST',
      url: `/api/v1/games/${gameId}/moves`,
      headers: headers(),
      payload: { uci },
    });
  }

  it('cria partida com timeControl: clock nasce com os dois lados em initialMs e parado', async () => {
    const game = await createGameWithTimeControl({
      initialMs: 60_000,
      incrementMs: 2_000,
    });
    expect(game.timeControl).toEqual({ initialMs: 60_000, incrementMs: 2_000 });
    expect(game.clock).toEqual({
      whiteMs: 60_000,
      blackMs: 60_000,
      running: null,
      runningSince: null,
    });
  });

  it('cria partida sem timeControl: timeControl e clock null, resto funciona como antes (regressao)', async () => {
    const game = await createGameWithTimeControl(null);
    expect(game.timeControl).toBeNull();
    expect(game.clock).toBeNull();

    const moveResponse = await postMove(game.id, 'e2e4');
    expect(moveResponse.statusCode).toBe(201);
    const body = moveResponse.json() as {
      move: MoveDto;
      game: GameDto;
      serverNow: string;
    };
    expect(body.move.clockRemainingMs).toBeNull();
    expect(body.game.clock).toBeNull();
  });

  it('timeControl invalido (initialMs 0, incrementMs negativo, nao inteiro) devolve 422 INVALID_TIME_CONTROL', async () => {
    const zero = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      headers: headers(),
      payload: { opponentType: 'human', timeControl: { initialMs: 0, incrementMs: 0 } },
    });
    expect(zero.statusCode).toBe(422);
    expect((zero.json() as ErrorEnvelope).error.code).toBe('INVALID_TIME_CONTROL');

    const negativeIncrement = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      headers: headers(),
      payload: {
        opponentType: 'human',
        timeControl: { initialMs: 60_000, incrementMs: -1 },
      },
    });
    expect(negativeIncrement.statusCode).toBe(422);
    expect((negativeIncrement.json() as ErrorEnvelope).error.code).toBe(
      'INVALID_TIME_CONTROL',
    );

    const notInteger = await app.inject({
      method: 'POST',
      url: '/api/v1/games',
      headers: headers(),
      payload: {
        opponentType: 'human',
        timeControl: { initialMs: 60_000.5, incrementMs: 0 },
      },
    });
    expect(notInteger.statusCode).toBe(422);
    expect((notInteger.json() as ErrorEnvelope).error.code).toBe('INVALID_TIME_CONTROL');
  });

  it('primeiro lance nao debita ninguem e passa o relogio ao adversario', async () => {
    const game = await createGameWithTimeControl({ initialMs: 60_000, incrementMs: 0 });

    vi.setSystemTime(new Date(T0.getTime() + 5_000));
    const response = await postMove(game.id, 'e2e4');
    expect(response.statusCode).toBe(201);
    const body = response.json() as { move: MoveDto; game: GameDto; serverNow: string };

    expect(body.game.clock?.whiteMs).toBe(60_000);
    expect(body.game.clock?.blackMs).toBe(60_000);
    expect(body.game.clock?.running).toBe('b');
    // Ninguem foi debitado no primeiro lance: clockRemainingMs reflete o
    // initialMs intacto de quem jogou.
    expect(body.move.clockRemainingMs).toBe(60_000);
  });

  it('segundo lance debita o adversario e soma o incremento', async () => {
    const game = await createGameWithTimeControl({
      initialMs: 60_000,
      incrementMs: 2_000,
    });

    vi.setSystemTime(new Date(T0.getTime() + 1_000));
    const first = await postMove(game.id, 'e2e4');
    expect(first.statusCode).toBe(201);

    vi.setSystemTime(new Date(T0.getTime() + 1_000 + 4_000));
    const second = await postMove(game.id, 'e7e5');
    expect(second.statusCode).toBe(201);
    const body = second.json() as { move: MoveDto; game: GameDto; serverNow: string };

    // Pretas correram 4s desde o primeiro lance e ganharam 2s de incremento.
    expect(body.move.clockRemainingMs).toBe(60_000 - 4_000 + 2_000);
    expect(body.game.clock?.blackMs).toBe(60_000 - 4_000 + 2_000);
    expect(body.game.clock?.whiteMs).toBe(60_000);
    expect(body.game.clock?.running).toBe('w');
  });

  it('serverNow esta presente e e uma data valida em todas as respostas que incluem game', async () => {
    const game = await createGameWithTimeControl({ initialMs: 60_000, incrementMs: 0 });

    const createResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    const getBody = createResponse.json() as GameWithServerNow;
    expect(Number.isNaN(Date.parse(getBody.serverNow))).toBe(false);

    const moveResponse = await postMove(game.id, 'e2e4');
    const moveBody = moveResponse.json() as { serverNow: string };
    expect(Number.isNaN(Date.parse(moveBody.serverNow))).toBe(false);
  });

  // --- POST /:id/resign ---------------------------------------------------

  it('POST /:id/resign encerra para quem tem a vez, uma vez so e so para o dono', async () => {
    const game = await createGameWithTimeControl({ initialMs: 60_000, incrementMs: 0 });
    await postMove(game.id, 'e2e4');
    const resign = (session?: string) =>
      app.inject({
        method: 'POST',
        url: `/api/v1/games/${game.id}/resign`,
        headers: headers(session),
      });

    expect((await resign(await signIn(app))).statusCode).toBe(404);

    const response = await resign();
    expect(response.statusCode).toBe(200);
    const body = response.json() as GameWithServerNow;
    expect(body.game).toMatchObject({
      status: 'finished',
      result: '1-0',
      resultReason: 'resignation',
    });
    expect(body.game.clock?.running).toBeNull();

    expect((await resign()).statusCode).toBe(409);
  });

  // --- POST /:id/timeout --------------------------------------------------

  it('POST /:id/timeout sem queda de bandeira devolve 409 NO_FLAG_FALL e a partida continua in_progress', async () => {
    const game = await createGameWithTimeControl({ initialMs: 60_000, incrementMs: 0 });
    await postMove(game.id, 'e2e4');

    vi.setSystemTime(new Date(T0.getTime() + 5_000));
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/timeout`,
      headers: headers(),
    });
    expect(response.statusCode).toBe(409);
    expect((response.json() as ErrorEnvelope).error.code).toBe('NO_FLAG_FALL');

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect((getResponse.json() as GameWithServerNow).game.status).toBe('in_progress');
  });

  it('POST /:id/timeout em partida de outro jogador devolve 404 GAME_NOT_FOUND', async () => {
    const game = await createGameWithTimeControl({ initialMs: 60_000, incrementMs: 0 });
    const otherCookie = await signIn(app);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/timeout`,
      headers: headers(otherCookie),
    });
    expect(response.statusCode).toBe(404);
    expect((response.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_FOUND');
  });

  it('POST /:id/timeout com bandeira caida devolve 200, finished, resultado e relogio parado', async () => {
    const game = await createGameWithTimeControl({ initialMs: 15_000, incrementMs: 0 });
    // Primeiro lance das brancas poe o relogio das pretas correndo.
    const moveResponse = await postMove(game.id, 'e2e4');
    expect(moveResponse.statusCode).toBe(201);

    // Pretas (quem esta correndo) estouram os 15s de initialMs.
    vi.setSystemTime(new Date(T0.getTime() + 16_000));
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/timeout`,
      headers: headers(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json() as GameWithServerNow;
    expect(body.game.status).toBe('finished');
    // Pretas caidas de bandeira ⇒ brancas vencem.
    expect(body.game.result).toBe('1-0');
    expect(body.game.resultReason).toBe('timeout');
    expect(body.game.clock?.running).toBeNull();
    expect(body.game.clock?.runningSince).toBeNull();
    expect(body.game.clock?.blackMs).toBe(0);
  });

  it('reivindicacao repetida devolve 409 na segunda chamada, sem corromper o estado', async () => {
    const game = await createGameWithTimeControl({ initialMs: 15_000, incrementMs: 0 });
    await postMove(game.id, 'e2e4');

    vi.setSystemTime(new Date(T0.getTime() + 16_000));
    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/timeout`,
      headers: headers(),
    });
    expect(first.statusCode).toBe(200);
    const firstBody = first.json() as GameWithServerNow;

    const second = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/timeout`,
      headers: headers(),
    });
    expect(second.statusCode).toBe(409);
    expect((second.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_IN_PROGRESS');

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    const getBody = getResponse.json() as GameWithServerNow;
    expect(getBody.game.status).toBe('finished');
    expect(getBody.game.result).toBe(firstBody.game.result);
    expect(getBody.game.clock).toEqual(firstBody.game.clock);
  });

  // --- lance depois da bandeira --------------------------------------------

  it('lance depois da bandeira cair devolve 409 GAME_TIMED_OUT com a partida ja encerrada no corpo', async () => {
    const game = await createGameWithTimeControl({ initialMs: 15_000, incrementMs: 0 });
    await postMove(game.id, 'e2e4'); // relogio das pretas comeca a correr

    // Pretas estouram os 15s antes de conseguir jogar.
    vi.setSystemTime(new Date(T0.getTime() + 16_000));
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/games/${game.id}/moves`,
      headers: headers(),
      payload: { uci: 'e7e5' },
    });
    expect(response.statusCode).toBe(409);
    const body = response.json() as {
      error: { code: string; message: string };
      game: GameDto;
      moves: MoveDto[];
      serverNow: string;
    };
    expect(body.error.code).toBe('GAME_TIMED_OUT');
    expect(body.game.status).toBe('finished');
    expect(body.game.resultReason).toBe('timeout');
    expect(body.game.result).toBe('1-0');
    expect(body.moves).toHaveLength(1);

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(),
    });
    expect((getResponse.json() as GameWithServerNow).game.status).toBe('finished');
  });
});
