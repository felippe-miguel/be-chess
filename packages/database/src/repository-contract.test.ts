/**
 * Suite de contrato do `GameRepository` (ADR-014): roda sempre contra o
 * duble em memoria e, quando `DATABASE_TEST_URL` estiver definida, tambem
 * contra o Postgres real via `DrizzleGameRepository`. Sem essa variavel, o
 * bloco da Drizzle e pulado (`describe.skip`), nunca falha — a maquina de
 * desenvolvimento pode nao ter Docker.
 */
import { randomUUID } from 'node:crypto';

import { STARTING_FEN } from '@chesslab/chess-core';
import type { GameSeed, MoveRecord } from '@chesslab/game-domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { closeDb, createDb } from './client.js';
import { DrizzleGameRepository } from './drizzle-game-repository.js';
import { InMemoryGameRepository } from './in-memory-game-repository.js';
import type { GameRepository } from './repository.js';

const FEN_AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function buildSeed(overrides: Partial<GameSeed> = {}): GameSeed {
  return {
    opponentType: 'human',
    playerColor: null,
    engine: null,
    initialFen: STARTING_FEN,
    currentFen: STARTING_FEN,
    status: 'in_progress',
    result: null,
    resultReason: null,
    ...overrides,
  };
}

function buildMove(overrides: Partial<MoveRecord> = {}): MoveRecord {
  return {
    ply: 1,
    uci: 'e2e4',
    san: 'e4',
    fenBefore: STARTING_FEN,
    fenAfter: FEN_AFTER_E4,
    ...overrides,
  };
}

/**
 * Declara a suite de contrato para uma implementacao de `GameRepository`.
 * `createRepository` nulo significa "pular esta implementacao agora" — usado
 * quando a infraestrutura necessaria (Postgres) nao esta disponivel.
 */
export function defineGameRepositoryContract(
  label: string,
  createRepository: (() => GameRepository | Promise<GameRepository>) | null,
  teardown?: () => Promise<void>,
): void {
  const describeFn = createRepository === null ? describe.skip : describe;

  describeFn(`GameRepository — contrato (${label})`, () => {
    let repository: GameRepository;

    beforeAll(async () => {
      repository = await (
        createRepository as () => GameRepository | Promise<GameRepository>
      )();
    });

    afterAll(async () => {
      await teardown?.();
    });

    it('cria uma partida e a rele em seguida', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const created = await repository.createGame(playerId, buildSeed());

      const found = await repository.findGame(playerId, created.id);
      expect(found).not.toBeNull();
      expect(found?.game).toEqual(created);
      expect(found?.moves).toEqual([]);
    });

    it('listGames so devolve as partidas do jogador', async () => {
      const playerId = randomUUID();
      const otherId = randomUUID();
      await repository.upsertPlayer(playerId);
      await repository.upsertPlayer(otherId);
      const mine = await repository.createGame(playerId, buildSeed());
      await repository.createGame(otherId, buildSeed());

      const list = await repository.listGames(playerId);
      expect(list.map((game) => game.id)).toEqual([mine.id]);
    });

    it('findGame de outro jogador devolve null', async () => {
      const playerId = randomUUID();
      const otherId = randomUUID();
      await repository.upsertPlayer(playerId);
      await repository.upsertPlayer(otherId);
      const game = await repository.createGame(playerId, buildSeed());

      const found = await repository.findGame(otherId, game.id);
      expect(found).toBeNull();
    });

    it('appendMove em sequencia 1, 2, 3', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());
      const runningState = {
        currentFen: 'fen-generico',
        status: 'in_progress' as const,
        result: null,
        resultReason: null,
      };

      const first = await repository.appendMove(
        game.id,
        buildMove({ ply: 1 }),
        runningState,
      );
      expect(first).toEqual({ ok: true, move: buildMove({ ply: 1 }) });

      const second = await repository.appendMove(
        game.id,
        buildMove({ ply: 2, uci: 'e7e5', san: 'e5' }),
        runningState,
      );
      expect(second.ok).toBe(true);

      const third = await repository.appendMove(
        game.id,
        buildMove({ ply: 3, uci: 'g1f3', san: 'Nf3' }),
        runningState,
      );
      expect(third.ok).toBe(true);

      const found = await repository.findGame(playerId, game.id);
      expect(found?.moves.map((move) => move.ply)).toEqual([1, 2, 3]);
    });

    it('appendMove repetindo um ply resulta em ply_conflict', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());
      const state = {
        currentFen: FEN_AFTER_E4,
        status: 'in_progress' as const,
        result: null,
        resultReason: null,
      };

      await repository.appendMove(game.id, buildMove({ ply: 1 }), state);
      const conflict = await repository.appendMove(
        game.id,
        buildMove({ ply: 1, uci: 'd2d4', san: 'd4' }),
        state,
      );

      expect(conflict).toEqual({ ok: false, reason: 'ply_conflict' });
    });

    it('appendMove atualiza o estado da partida junto', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());

      await repository.appendMove(game.id, buildMove({ ply: 1 }), {
        currentFen: FEN_AFTER_E4,
        status: 'finished',
        result: '1-0',
        resultReason: 'checkmate',
      });

      const found = await repository.findGame(playerId, game.id);
      expect(found?.game.currentFen).toBe(FEN_AFTER_E4);
      expect(found?.game.status).toBe('finished');
      expect(found?.game.result).toBe('1-0');
      expect(found?.game.resultReason).toBe('checkmate');
    });

    it('truncateMoves remove do ply em diante e atualiza o estado', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());
      const runningState = {
        currentFen: 'fen-intermediario',
        status: 'in_progress' as const,
        result: null,
        resultReason: null,
      };

      await repository.appendMove(game.id, buildMove({ ply: 1 }), runningState);
      await repository.appendMove(
        game.id,
        buildMove({ ply: 2, uci: 'e7e5', san: 'e5' }),
        runningState,
      );
      await repository.appendMove(
        game.id,
        buildMove({ ply: 3, uci: 'g1f3', san: 'Nf3' }),
        {
          currentFen: 'fen-mate',
          status: 'finished',
          result: '1-0',
          resultReason: 'checkmate',
        },
      );

      await repository.truncateMoves(game.id, 3, {
        currentFen: 'fen-apos-desfazer',
        status: 'in_progress',
        result: null,
        resultReason: null,
      });

      const found = await repository.findGame(playerId, game.id);
      expect(found?.moves.map((move) => move.ply)).toEqual([1, 2]);
      expect(found?.game.status).toBe('in_progress');
      expect(found?.game.result).toBeNull();
      expect(found?.game.currentFen).toBe('fen-apos-desfazer');
    });

    it('importGame insere a partida e todos os lances numa transacao so', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const moves = [
        buildMove({ ply: 1 }),
        buildMove({ ply: 2, uci: 'e7e5', san: 'e5' }),
      ];

      const { game, moves: importedMoves } = await repository.importGame(
        playerId,
        buildSeed(),
        moves,
      );

      expect(importedMoves.map((move) => move.ply)).toEqual([1, 2]);
      const found = await repository.findGame(playerId, game.id);
      expect(found?.moves.map((move) => move.uci)).toEqual(['e2e4', 'e7e5']);
    });

    it('partida contra engine faz round-trip do metadado de engine aninhado', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const seed = buildSeed({
        opponentType: 'engine',
        playerColor: 'w',
        engine: { name: 'Stockfish', elo: 1800, level: 'intermediate' },
      });

      const game = await repository.createGame(playerId, seed);
      expect(game.engine).toEqual({
        name: 'Stockfish',
        elo: 1800,
        level: 'intermediate',
      });

      const found = await repository.findGame(playerId, game.id);
      expect(found?.game.engine).toEqual({
        name: 'Stockfish',
        elo: 1800,
        level: 'intermediate',
      });
      expect(found?.game.playerColor).toBe('w');
    });

    it('partida hot-seat volta com engine null e playerColor null', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());

      const found = await repository.findGame(playerId, game.id);
      expect(found?.game.engine).toBeNull();
      expect(found?.game.playerColor).toBeNull();
    });

    it('deleteGame remove a partida: findGame devolve null e listGames nao a traz mais', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());

      const deleted = await repository.deleteGame(playerId, game.id);
      expect(deleted).toBe(true);

      const found = await repository.findGame(playerId, game.id);
      expect(found).toBeNull();
      const list = await repository.listGames(playerId);
      expect(list.map((g) => g.id)).not.toContain(game.id);
    });

    it('deleteGame remove tambem os lances da partida', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());
      await repository.appendMove(game.id, buildMove({ ply: 1 }), {
        currentFen: FEN_AFTER_E4,
        status: 'in_progress',
        result: null,
        resultReason: null,
      });

      const deleted = await repository.deleteGame(playerId, game.id);
      expect(deleted).toBe(true);

      // Recria uma partida nova so para confirmar que a deletada nao
      // reaparece por engano (no caso Drizzle, isso tambem exercita o
      // cascade de game_moves).
      await repository.createGame(playerId, buildSeed());
      const found = await repository.findGame(playerId, game.id);
      expect(found).toBeNull();
    });

    it('deleteGame com id desconhecido devolve false', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);

      const deleted = await repository.deleteGame(playerId, randomUUID());
      expect(deleted).toBe(false);
    });

    it('deleteGame de uma partida de outro jogador devolve false e nao apaga nada', async () => {
      const playerId = randomUUID();
      const otherId = randomUUID();
      await repository.upsertPlayer(playerId);
      await repository.upsertPlayer(otherId);
      const game = await repository.createGame(playerId, buildSeed());

      const deleted = await repository.deleteGame(otherId, game.id);
      expect(deleted).toBe(false);

      const found = await repository.findGame(playerId, game.id);
      expect(found).not.toBeNull();
    });
  });
}

defineGameRepositoryContract('em memoria', () => new InMemoryGameRepository());

const databaseTestUrl = process.env.DATABASE_TEST_URL;
if (databaseTestUrl !== undefined && databaseTestUrl.length > 0) {
  const db = createDb(databaseTestUrl);
  defineGameRepositoryContract(
    'drizzle (postgres)',
    () => new DrizzleGameRepository(db),
    () => closeDb(db),
  );
} else {
  defineGameRepositoryContract('drizzle (postgres)', null);
}
