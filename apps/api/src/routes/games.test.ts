/**
 * Testes de integracao dos endpoints de partida, via `app.inject()` contra
 * um `InMemoryGameRepository` (ADR-014) — nenhum teste aqui depende de
 * Postgres.
 */
import { randomUUID } from 'node:crypto';

import { InMemoryGameRepository } from '@chesslab/database';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.js';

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
  createdAt: string;
  updatedAt: string;
}

interface MoveDto {
  ply: number;
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
}

interface ErrorEnvelope {
  error: { code: string; message: string };
}

describe('games routes', () => {
  let app: FastifyInstance;
  let playerId: string;

  beforeEach(async () => {
    app = await buildApp({ repository: new InMemoryGameRepository() });
    playerId = randomUUID();
  });

  afterEach(async () => {
    await app.close();
  });

  function headers(id: string = playerId): Record<string, string> {
    return { 'x-player-id': id };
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

  // --- identidade do jogador ------------------------------------------

  it('devolve 400 INVALID_PLAYER_ID quando o header x-player-id esta ausente', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/games' });
    expect(response.statusCode).toBe(400);
    expect((response.json() as ErrorEnvelope).error.code).toBe('INVALID_PLAYER_ID');
  });

  it('devolve 400 INVALID_PLAYER_ID quando o header x-player-id nao e um UUID', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/games',
      headers: headers('nao-e-um-uuid'),
    });
    expect(response.statusCode).toBe(400);
    expect((response.json() as ErrorEnvelope).error.code).toBe('INVALID_PLAYER_ID');
  });

  // --- escopo por jogador ------------------------------------------------

  it('404 ao buscar a partida de outro jogador, e ela nao aparece no GET /games do primeiro', async () => {
    const game = await createHotSeatGame();
    const otherPlayerId = randomUUID();

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/games/${game.id}`,
      headers: headers(otherPlayerId),
    });
    expect(getResponse.statusCode).toBe(404);
    expect((getResponse.json() as ErrorEnvelope).error.code).toBe('GAME_NOT_FOUND');

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/games',
      headers: headers(otherPlayerId),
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
    const otherPlayerId = randomUUID();

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}`,
      headers: headers(otherPlayerId),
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

  it('DELETE /games/:id sem header x-player-id devolve 400 INVALID_PLAYER_ID', async () => {
    const game = await createHotSeatGame();

    const response = await app.inject({
      method: 'DELETE',
      url: `/api/v1/games/${game.id}`,
    });
    expect(response.statusCode).toBe(400);
    expect((response.json() as ErrorEnvelope).error.code).toBe('INVALID_PLAYER_ID');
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
