import { describe, expect, it, vi } from 'vitest';

import { ApiError, createApiClient } from './api.js';
import type { GameDto, GameWithMoves } from './api.js';

const PLAYER_ID = '11111111-1111-1111-1111-111111111111';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const SERVER_NOW = '2026-01-01T00:00:00.000Z';

function makeGame(overrides: Partial<GameDto> = {}): GameDto {
  return {
    id: 'game-1',
    playerId: PLAYER_ID,
    opponentType: 'human',
    playerColor: null,
    engine: null,
    whiteName: null,
    blackName: null,
    whiteElo: null,
    blackElo: null,
    sourcePgn: null,
    initialFen: 'startpos',
    currentFen: 'startpos',
    status: 'in_progress',
    result: null,
    resultReason: null,
    timeControl: null,
    clock: null,
    whitePlayer: null,
    blackPlayer: null,
    inviteCode: null,
    drawOfferedBy: null,
    rematchGameId: null,
    viewerRole: 'participant',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('createApiClient', () => {
  const account = {
    id: PLAYER_ID,
    email: 'ana@teste.local',
    name: 'Ana',
    displayName: 'Ana',
    bio: null,
    avatarUrl: null,
    importNames: [],
    boardTheme: null,
    pieceSet: null,
    classificationMode: null,
  };
  const credentials = { email: account.email, password: 'senha-de-teste' };

  it('atualiza o perfil e envia a foto', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { account }));
    const client = createApiClient({ legacyPlayerId: null, fetchImpl });

    await client.updateProfile({ bio: '', boardTheme: 'green' });
    await client.setAvatar('image/webp', 'AAAA');

    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url, init]) => [url, init.method, init.body])).toEqual([
      ['/api/v1/me', 'PATCH', JSON.stringify({ bio: '', boardTheme: 'green' })],
      [
        '/api/v1/me/avatar',
        'PUT',
        JSON.stringify({ mime: 'image/webp', dataBase64: 'AAAA' }),
      ],
    ]);
  });

  it('monta as rotas de jogadores e ranking', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { players: [], games: [], ranking: [] }),
    );
    const client = createApiClient({ legacyPlayerId: null, fetchImpl });

    await client.searchPlayers('a b', 10);
    await client.listPlayerGames('x', { limit: 100, offset: 100 });
    await client.listVersus('a', 'b');
    await client.ranking('blitz');

    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url]) => url)).toEqual([
      '/api/v1/players?q=a+b&limit=10',
      '/api/v1/players/x/games?limit=100&offset=100',
      '/api/v1/players/a/versus/b',
      '/api/v1/ranking?speed=blitz',
    ]);
  });

  it('jogador inexistente vira null', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(404, { error: { code: 'PLAYER_NOT_FOUND', message: 'x' } }),
    );
    const client = createApiClient({ legacyPlayerId: null, fetchImpl });

    expect(await client.findPlayer('x')).toBeNull();
  });

  it('registra uma tentativa de estudo', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { item: { itemId: 'm:1' } }));
    const client = createApiClient({ legacyPlayerId: null, fetchImpl });

    expect(await client.recordStudyAttempt('m:1', true)).toEqual({ itemId: 'm:1' });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect([url, init.method, init.body]).toEqual([
      '/api/v1/me/study',
      'POST',
      JSON.stringify({ itemId: 'm:1', solved: true }),
    ]);
  });

  it('register sends the legacy anonymous id, login does not', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { account }));
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    expect(await client.register(credentials)).toEqual(account);
    await client.login(credentials);

    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]?.[0]).toBe('/api/v1/auth/register');
    expect(calls[0]?.[1].headers).toHaveProperty('x-player-id', PLAYER_ID);
    expect(calls[1]?.[0]).toBe('/api/v1/auth/login');
    expect(calls[1]?.[1].headers).not.toHaveProperty('x-player-id');
  });

  it('me returns null without a session', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } }),
    );
    const client = createApiClient({ legacyPlayerId: null, fetchImpl });

    expect(await client.me()).toBeNull();
  });

  it('sends the content-type header on a request with a body', async () => {
    const game = makeGame();
    const body: GameWithMoves = { game, moves: [], serverNow: SERVER_NOW };
    const fetchImpl = vi.fn(async () => jsonResponse(201, body));
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await client.createGame({ opponentType: 'human' });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/games');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-player-id']).toBeUndefined();
    expect(headers['content-type']).toBe('application/json');
    expect(init.body).toBe(JSON.stringify({ opponentType: 'human' }));
  });

  it('sends no identity or content-type header on a GET request', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { games: [] }));
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await client.listGames();

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/games');
    expect(init.method).toBe('GET');
    const headers = init.headers as Record<string, string>;
    expect(headers).toEqual({});
  });

  it('includes limit and offset as query params', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { games: [] }));
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await client.listGames({ limit: 10, offset: 5 });

    const [url] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/games?limit=10&offset=5');
  });

  it('appendMove posts uci and expectedPly', async () => {
    const game = makeGame();
    const move = {
      ply: 1,
      uci: 'e2e4',
      san: 'e4',
      fenBefore: 'a',
      fenAfter: 'b',
      clockRemainingMs: null,
    };
    const fetchImpl = vi.fn(async () =>
      jsonResponse(201, { move, game, serverNow: SERVER_NOW }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    const result = await client.appendMove('game-1', { uci: 'e2e4', expectedPly: 1 });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/games/game-1/moves');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ uci: 'e2e4', expectedPly: 1 }));
    expect(result.move).toEqual(move);
  });

  it('truncateMoves issues a DELETE with fromPly as a query param', async () => {
    const game = makeGame();
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { game, moves: [], serverNow: SERVER_NOW }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await client.truncateMoves('game-1', 3);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/games/game-1/moves?fromPly=3');
    expect(init.method).toBe('DELETE');
  });

  it('exportPgn returns the pgn string from the response', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { pgn: '1. e4 e5' }));
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    const pgn = await client.exportPgn('game-1');

    expect(pgn).toBe('1. e4 e5');
  });

  it('importPgn posts the pgn body', async () => {
    const game = makeGame();
    const fetchImpl = vi.fn(async () =>
      jsonResponse(201, { game, moves: [], serverNow: SERVER_NOW }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await client.importPgn({ pgn: '1. e4 e5' });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/games/import');
    expect(init.body).toBe(JSON.stringify({ pgn: '1. e4 e5' }));
  });

  it('findGame translates a 404 into null', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(404, {
        error: { code: 'GAME_NOT_FOUND', message: 'Partida nao encontrada.' },
      }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    const result = await client.findGame('missing-game');

    expect(result).toBeNull();
  });

  it('findGame still throws for non-404 errors', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(500, { error: { code: 'INTERNAL', message: 'Erro interno.' } }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await expect(client.findGame('game-1')).rejects.toBeInstanceOf(ApiError);
  });

  it('throws ApiError with code and status for a non-ok response', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(409, { error: { code: 'PLY_CONFLICT', message: 'Conflito de ply.' } }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    try {
      await client.appendMove('game-1', { uci: 'e2e4', expectedPly: 1 });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe('PLY_CONFLICT');
      expect((error as ApiError).status).toBe(409);
    }
  });

  it('falls back to a generic ApiError when the error body is not the expected envelope', async () => {
    const fetchImpl = vi.fn(async () => new Response('not json', { status: 500 }));
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await expect(client.listGames()).rejects.toMatchObject({
      status: 500,
    });
  });

  it('deleteGame issues a DELETE with no body', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await client.deleteGame('game-1');

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/games/game-1');
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });

  it('deleteGame resolves on a 404 (already gone is the desired state)', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(404, {
        error: { code: 'GAME_NOT_FOUND', message: 'Partida nao encontrada.' },
      }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await expect(client.deleteGame('missing-game')).resolves.toBeUndefined();
  });

  it('deleteGame still throws for non-404 errors', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(500, { error: { code: 'INTERNAL', message: 'Erro interno.' } }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await expect(client.deleteGame('game-1')).rejects.toBeInstanceOf(ApiError);
  });

  it('propagates a network failure (rejected fetch) as a distinguishable error', async () => {
    const networkError = new Error('network down');
    const fetchImpl = vi.fn(async () => {
      throw networkError;
    });
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await expect(client.listGames()).rejects.toBe(networkError);
  });

  it('claimTimeout posts to /timeout and returns the updated game on success', async () => {
    const game = makeGame({ status: 'finished', resultReason: 'timeout' });
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { game, moves: [], serverNow: SERVER_NOW }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    const result = await client.claimTimeout('game-1');

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/games/game-1/timeout');
    expect(init.method).toBe('POST');
    expect(result).toEqual({ game, moves: [], serverNow: SERVER_NOW });
  });

  it('claimTimeout translates a 409 NO_FLAG_FALL into null', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(409, {
        error: { code: 'NO_FLAG_FALL', message: 'Ainda havia tempo.' },
      }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    const result = await client.claimTimeout('game-1');

    expect(result).toBeNull();
  });

  it('claimTimeout still throws for other error codes', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(500, { error: { code: 'INTERNAL', message: 'Erro interno.' } }),
    );
    const client = createApiClient({ legacyPlayerId: PLAYER_ID, fetchImpl });

    await expect(client.claimTimeout('game-1')).rejects.toBeInstanceOf(ApiError);
  });

  it('findAnalysis returns one entry per player', async () => {
    const analyses = [
      {
        player: { id: PLAYER_ID, name: 'Ana' },
        positions: [],
        accuracy: null,
        updatedAt: SERVER_NOW,
      },
    ];
    const fetchImpl = vi.fn(async () => jsonResponse(200, { analyses }));
    const client = createApiClient({ legacyPlayerId: null, fetchImpl });

    expect(await client.findAnalysis('game-1')).toEqual(analyses);
  });

  it('findInvite translates a 404 into null', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(404, { error: { code: 'INVITE_NOT_FOUND', message: 'x' } }),
    );
    const client = createApiClient({ legacyPlayerId: null, fetchImpl });

    expect(await client.findInvite('abc')).toBeNull();
  });

  it('posts the online actions to their routes', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { game: makeGame(), moves: [], serverNow: SERVER_NOW }),
    );
    const client = createApiClient({ legacyPlayerId: null, fetchImpl });

    await client.acceptInvite('abc');
    await client.draw('game-1', 'offer');
    await client.abort('game-1');
    await client.claimAbandonment('game-1');
    await client.rematch('game-1');

    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url, init]) => `${String(init.method)} ${url}`)).toEqual([
      'POST /api/v1/invites/abc/accept',
      'POST /api/v1/games/game-1/draw',
      'POST /api/v1/games/game-1/abort',
      'POST /api/v1/games/game-1/claim-abandonment',
      'POST /api/v1/games/game-1/rematch',
    ]);
    expect(calls[1]?.[1].body).toBe(JSON.stringify({ action: 'offer' }));
  });
});
