/**
 * Suite de contrato do `GameRepository` (ADR-014): roda sempre contra o
 * duble em memoria e, quando `DATABASE_TEST_URL` estiver definida, tambem
 * contra o Postgres real via `DrizzleGameRepository`. Sem essa variavel, o
 * bloco da Drizzle e pulado (`describe.skip`), nunca falha — a maquina de
 * desenvolvimento pode nao ter Docker.
 */
import { randomUUID } from 'node:crypto';

import { STARTING_FEN } from '@bechess/chess-core';
import type {
  ClockState,
  GameRecord,
  GameSeed,
  GameStateFields,
  MoveRecord,
  TimeControl,
} from '@bechess/game-domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { closeDb, createDb } from './client.js';
import { DrizzleGameRepository } from './drizzle-game-repository.js';
import { InMemoryGameRepository } from './in-memory-game-repository.js';
import type {
  AccountRepository,
  GameRepository,
  ListGamesOptions,
} from './repository.js';

type Repository = GameRepository & AccountRepository;

const FEN_AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

/** Controle de tempo generico usado pelos testes de partida com relogio. */
const BLITZ: TimeControl = { initialMs: 180_000, incrementMs: 2_000 };

function buildSeed(overrides: Partial<GameSeed> = {}): GameSeed {
  return {
    opponentType: 'human',
    playerColor: null,
    engine: null,
    whiteName: null,
    blackName: null,
    whiteElo: null,
    blackElo: null,
    sourcePgn: null,
    initialFen: STARTING_FEN,
    currentFen: STARTING_FEN,
    status: 'in_progress',
    result: null,
    resultReason: null,
    timeControl: null,
    clock: null,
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
    clockRemainingMs: null,
    ...overrides,
  };
}

/** Estado generico "em andamento, sem relogio", para testes que nao exercitam o relogio. */
function buildState(overrides: Partial<GameStateFields> = {}): GameStateFields {
  return {
    currentFen: FEN_AFTER_E4,
    status: 'in_progress',
    result: null,
    resultReason: null,
    clock: null,
    ...overrides,
  };
}

/** `registerAccount` sem convite: nunca devolve `invalid_invite`. */
async function createAccount(
  repository: Repository,
  ...args: Parameters<Repository['registerAccount']>
) {
  const account = await repository.registerAccount(...args);
  if (account === 'invalid_invite') {
    throw new Error('convite inesperado');
  }
  return account;
}

/**
 * Declara a suite de contrato para uma implementacao de `GameRepository`.
 * `createRepository` nulo significa "pular esta implementacao agora" — usado
 * quando a infraestrutura necessaria (Postgres) nao esta disponivel.
 */
export function defineGameRepositoryContract(
  label: string,
  createRepository: (() => Repository | Promise<Repository>) | null,
  teardown?: () => Promise<void>,
): void {
  const describeFn = createRepository === null ? describe.skip : describe;

  describeFn(`GameRepository — contrato (${label})`, () => {
    let repository: Repository;

    beforeAll(async () => {
      repository = await (createRepository as () => Repository | Promise<Repository>)();
    });

    afterAll(async () => {
      await teardown?.();
    });

    // E-mail unico por teste: o banco real guarda o que os testes anteriores gravaram.
    const newEmail = () => `${randomUUID()}@teste.local`;

    it('registra uma conta, recusa o e-mail repetido e a encontra', async () => {
      const email = newEmail();
      const account = await createAccount(repository, email, 'hash-1', null);
      expect(account?.email).toBe(email);

      expect(await createAccount(repository, email, 'hash-2', null)).toBeNull();
      expect(await repository.findAccountByEmail(email)).toEqual({
        ...account,
        passwordHash: 'hash-1',
      });
      expect(await repository.findAccountByEmail(newEmail())).toBeNull();
    });

    it('o registro adota o jogador anonimo com as partidas, e so uma vez', async () => {
      const anonymousId = randomUUID();
      await repository.upsertPlayer(anonymousId);
      const game = await repository.createGame(anonymousId, buildSeed());

      const owner = await createAccount(repository, newEmail(), 'h', anonymousId);
      expect(owner?.id).toBe(anonymousId);
      expect(await repository.findGame(anonymousId, game.id)).not.toBeNull();

      const second = await createAccount(repository, newEmail(), 'h', anonymousId);
      expect(second?.id).not.toBe(anonymousId);
    });

    it('id anonimo desconhecido nao e adotado', async () => {
      const unknown = randomUUID();
      const account = await createAccount(repository, newEmail(), 'h', unknown);
      expect(account?.id).not.toBe(unknown);
    });

    it('sessao vale ate vencer ou ser apagada', async () => {
      const account = await createAccount(repository, newEmail(), 'h', null);
      const token = randomUUID();
      const expiresAt = new Date('2030-01-01T00:00:00Z');
      await repository.createSession(token, account!.id, expiresAt);

      const before = new Date('2029-12-31T00:00:00Z');
      expect(await repository.findSessionAccount(token, before)).toEqual(account);
      expect(await repository.findSessionAccount(token, expiresAt)).toBeNull();
      expect(await repository.findSessionAccount(randomUUID(), before)).toBeNull();

      await repository.deleteSession(token);
      expect(await repository.findSessionAccount(token, before)).toBeNull();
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
      // Mantem a posicao para os lances seguintes encaixarem em `fenBefore`.
      const runningState = buildState({ currentFen: STARTING_FEN });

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
      const state = buildState();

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

      await repository.appendMove(
        game.id,
        buildMove({ ply: 1 }),
        buildState({ status: 'finished', result: '1-0', resultReason: 'checkmate' }),
      );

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
      const runningState = buildState({ currentFen: STARTING_FEN });

      await repository.appendMove(game.id, buildMove({ ply: 1 }), runningState);
      await repository.appendMove(
        game.id,
        buildMove({ ply: 2, uci: 'e7e5', san: 'e5' }),
        runningState,
      );
      await repository.appendMove(
        game.id,
        buildMove({ ply: 3, uci: 'g1f3', san: 'Nf3' }),
        buildState({
          currentFen: 'fen-mate',
          status: 'finished',
          result: '1-0',
          resultReason: 'checkmate',
        }),
      );

      await repository.truncateMoves(
        game.id,
        3,
        buildState({ currentFen: 'fen-apos-desfazer' }),
      );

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
        buildSeed({ whiteName: 'alice', blackName: 'bob' }),
        moves,
      );

      expect(importedMoves.map((move) => move.ply)).toEqual([1, 2]);
      const found = await repository.findGame(playerId, game.id);
      expect(found?.game.whiteName).toBe('alice');
      expect(found?.game.blackName).toBe('bob');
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
      await repository.appendMove(game.id, buildMove({ ply: 1 }), buildState());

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

    it('cria uma partida com relogio e re-le timeControl e clock identicos', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const runningSince = new Date('2026-01-01T12:00:00.123Z');
      const clock: ClockState = {
        whiteMs: 150_000,
        blackMs: 170_000,
        running: 'w',
        runningSince,
      };

      const game = await repository.createGame(
        playerId,
        buildSeed({ timeControl: BLITZ, clock }),
      );

      expect(game.timeControl).toEqual(BLITZ);
      expect(game.clock).toEqual(clock);
      expect(game.clock?.runningSince?.getTime()).toBe(runningSince.getTime());

      const found = await repository.findGame(playerId, game.id);
      expect(found?.game.timeControl).toEqual(BLITZ);
      expect(found?.game.clock).toEqual(clock);
      expect(found?.game.clock?.runningSince?.getTime()).toBe(runningSince.getTime());
    });

    it('cria uma partida sem relogio: timeControl, clock e clockRemainingMs ficam null', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());
      await repository.appendMove(game.id, buildMove({ ply: 1 }), buildState());

      const found = await repository.findGame(playerId, game.id);
      expect(found?.game.timeControl).toBeNull();
      expect(found?.game.clock).toBeNull();
      expect(found?.moves[0]?.clockRemainingMs).toBeNull();
    });

    it('appendMove persiste clockRemainingMs do lance e o clock novo da partida juntos', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(
        playerId,
        buildSeed({
          timeControl: BLITZ,
          clock: {
            whiteMs: BLITZ.initialMs,
            blackMs: BLITZ.initialMs,
            running: null,
            runningSince: null,
          },
        }),
      );
      const runningSince = new Date('2026-01-01T12:00:05.000Z');
      const clockAfterMove: ClockState = {
        whiteMs: BLITZ.initialMs,
        blackMs: BLITZ.initialMs,
        running: 'b',
        runningSince,
      };

      await repository.appendMove(
        game.id,
        buildMove({ ply: 1, clockRemainingMs: 178_500 }),
        buildState({ clock: clockAfterMove }),
      );

      const found = await repository.findGame(playerId, game.id);
      expect(found?.moves[0]?.clockRemainingMs).toBe(178_500);
      expect(found?.game.clock).toEqual(clockAfterMove);
      expect(found?.game.clock?.runningSince?.getTime()).toBe(runningSince.getTime());
    });

    it('updateState encerra por tempo sem tocar nos lances', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(
        playerId,
        buildSeed({
          timeControl: BLITZ,
          clock: {
            whiteMs: BLITZ.initialMs,
            blackMs: BLITZ.initialMs,
            running: 'w',
            runningSince: new Date(),
          },
        }),
      );
      await repository.appendMove(
        game.id,
        buildMove({ ply: 1, clockRemainingMs: 178_500 }),
        buildState({
          clock: {
            whiteMs: 178_500,
            blackMs: BLITZ.initialMs,
            running: 'b',
            runningSince: new Date(),
          },
        }),
      );

      const stoppedClock: ClockState = {
        whiteMs: 178_500,
        blackMs: 0,
        running: null,
        runningSince: null,
      };
      await repository.updateState(
        game.id,
        buildState({
          status: 'finished',
          result: '1-0',
          resultReason: 'timeout',
          clock: stoppedClock,
        }),
        { status: 'in_progress', currentFen: FEN_AFTER_E4 },
      );

      const found = await repository.findGame(playerId, game.id);
      expect(found?.game.status).toBe('finished');
      expect(found?.game.resultReason).toBe('timeout');
      expect(found?.game.clock).toEqual(stoppedClock);
      // Nenhum lance foi criado ou removido por updateState.
      expect(found?.moves.map((move) => move.ply)).toEqual([1]);
    });

    it('truncateMoves devolve o relogio ao estado do ultimo lance mantido', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(
        playerId,
        buildSeed({
          timeControl: BLITZ,
          clock: {
            whiteMs: BLITZ.initialMs,
            blackMs: BLITZ.initialMs,
            running: 'w',
            runningSince: new Date(),
          },
        }),
      );
      const clockAfterPly1: ClockState = {
        whiteMs: 178_500,
        blackMs: BLITZ.initialMs,
        running: 'b',
        runningSince: new Date('2026-01-01T12:00:05.000Z'),
      };
      await repository.appendMove(
        game.id,
        buildMove({ ply: 1, clockRemainingMs: 178_500 }),
        buildState({ clock: clockAfterPly1 }),
      );
      await repository.appendMove(
        game.id,
        buildMove({
          ply: 2,
          uci: 'e7e5',
          san: 'e5',
          fenBefore: FEN_AFTER_E4,
          clockRemainingMs: 175_000,
        }),
        buildState({
          clock: {
            whiteMs: 178_500,
            blackMs: 175_000,
            running: 'w',
            runningSince: new Date(),
          },
        }),
      );

      await repository.truncateMoves(game.id, 2, buildState({ clock: clockAfterPly1 }));

      const found = await repository.findGame(playerId, game.id);
      expect(found?.moves.map((move) => move.ply)).toEqual([1]);
      expect(found?.game.clock).toEqual(clockAfterPly1);
    });

    it('grava, substitui e devolve a analise de cada jogador', async () => {
      const [playerId, otherId, game] = await onlineGame();
      expect(await repository.findAnalyses(game.id)).toEqual([]);

      await repository.saveAnalysis(game.id, playerId, [{ ply: 0 }], null);
      expect(await repository.findAccuracies(playerId, [game.id])).toEqual(new Map());

      const theirs = { white: 50, black: 60 };
      await repository.saveAnalysis(game.id, otherId, [{ ply: 0 }], theirs);
      // Sem precisao propria, vale a do outro.
      expect(await repository.findAccuracies(playerId, [game.id])).toEqual(
        new Map([[game.id, theirs]]),
      );

      const mine = { white: 91.5, black: 70 };
      await repository.saveAnalysis(game.id, playerId, [{ ply: 1 }], mine);
      expect(await repository.findAccuracies(playerId, [game.id])).toEqual(
        new Map([[game.id, mine]]),
      );
      expect(await repository.findAccuracies(otherId, [game.id])).toEqual(
        new Map([[game.id, theirs]]),
      );

      const stored = await repository.findAnalyses(game.id);
      expect(stored).toHaveLength(2);
      expect(stored.find((entry) => entry.playerId === playerId)?.positions).toEqual([
        { ply: 1 },
      ]);
    });

    /** Partida online criada por um jogador, ainda esperando o outro. */
    async function onlineGame(): Promise<[string, string, GameRecord]> {
      const playerId = randomUUID();
      const otherId = randomUUID();
      await repository.upsertPlayer(playerId, 'Ana');
      await repository.upsertPlayer(otherId);
      const game = await repository.createGame(
        playerId,
        buildSeed({
          opponentType: 'online',
          playerColor: 'w',
          status: 'waiting',
          inviteCode: randomUUID(),
        }),
      );
      return [playerId, otherId, game];
    }

    const RUNNING = { status: 'in_progress', currentFen: STARTING_FEN } as const;

    it('so um aceita o convite, e passa a enxergar a partida', async () => {
      const [playerId, otherId, game] = await onlineGame();
      const thirdId = randomUUID();
      await repository.upsertPlayer(thirdId);
      expect((await repository.findInvite(game.inviteCode!))?.id).toBe(game.id);
      expect(await repository.findInvite(randomUUID())).toBeNull();
      expect(await repository.findGame(otherId, game.id)).toBeNull();
      expect(await repository.acceptInvite(game.id, playerId)).toBe(false);

      const results = await Promise.all([
        repository.acceptInvite(game.id, otherId),
        repository.acceptInvite(game.id, thirdId),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);

      const winner = results[0] ? otherId : thirdId;
      const found = await repository.findGame(winner, game.id);
      expect(found?.game).toMatchObject({ opponentId: winner, status: 'in_progress' });
      expect((await repository.listGames(winner)).map((g) => g.id)).toEqual([game.id]);
      const profiles = await repository.findPlayers([playerId, winner]);
      expect(profiles.get(playerId)).toMatchObject({
        displayName: 'Ana',
        avatarVersion: null,
        hasAccount: false,
      });
      expect(profiles.get(winner)?.displayName).toBeNull();
    });

    it('nao grava lance nem estado sobre uma partida que ja mudou', async () => {
      const [, otherId, game] = await onlineGame();
      await repository.acceptInvite(game.id, otherId);
      const finished = buildState({
        currentFen: STARTING_FEN,
        status: 'finished',
        result: '0-1',
        resultReason: 'resignation',
      });
      expect(await repository.updateState(game.id, finished, RUNNING)).toBe(true);

      expect(await repository.updateState(game.id, buildState(), RUNNING)).toBe(false);
      expect(await repository.appendMove(game.id, buildMove(), buildState())).toEqual({
        ok: false,
        reason: 'stale',
      });
      const found = await repository.findGame(otherId, game.id);
      expect(found?.moves).toEqual([]);
      expect(found?.game.status).toBe('finished');
    });

    it('lance velho sobre posicao nova e recusado', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const game = await repository.createGame(playerId, buildSeed());
      await repository.appendMove(game.id, buildMove(), buildState());

      expect(
        await repository.appendMove(game.id, buildMove({ ply: 2 }), buildState()),
      ).toEqual({ ok: false, reason: 'stale' });
    });

    it('oferta de empate: condicional, sem mexer em updatedAt, limpa pelo lance do outro', async () => {
      const [playerId, otherId, game] = await onlineGame();
      await repository.acceptInvite(game.id, otherId);
      const before = (await repository.findGame(playerId, game.id))!.game.updatedAt;
      const none = { currentFen: STARTING_FEN, drawOfferedBy: null };

      expect(await repository.setDrawOffer(game.id, none, 'w')).toBe(true);
      expect(await repository.setDrawOffer(game.id, none, 'b')).toBe(false);
      const offered = (await repository.findGame(playerId, game.id))!.game;
      expect(offered.drawOfferedBy).toBe('w');
      expect(offered.updatedAt).toEqual(before);

      // Lance de quem ofereceu mantem; o do adversario limpa.
      await repository.appendMove(game.id, buildMove(), buildState());
      expect((await repository.findGame(playerId, game.id))!.game.drawOfferedBy).toBe(
        'w',
      );
      await repository.appendMove(
        game.id,
        buildMove({ ply: 2, uci: 'e7e5', san: 'e5', fenBefore: FEN_AFTER_E4 }),
        buildState(),
      );
      expect((await repository.findGame(playerId, game.id))!.game.drawOfferedBy).toBe(
        null,
      );
    });

    it('so cria uma revanche, e apagar a espera libera outra', async () => {
      const [playerId, otherId, game] = await onlineGame();
      await repository.acceptInvite(game.id, otherId);
      const seed = () =>
        buildSeed({
          opponentType: 'online',
          playerColor: 'b',
          status: 'waiting',
          inviteCode: randomUUID(),
        });

      const created = await Promise.all([
        repository.createRematch(game.id, playerId, seed()),
        repository.createRematch(game.id, otherId, seed()),
      ]);
      const [rematch, ...others] = created.filter((entry) => entry !== null);
      expect(others).toEqual([]);
      const linked = (await repository.findGame(playerId, game.id))!.game;
      expect(linked.rematchGameId).toBe(rematch!.id);

      expect(await repository.deleteGame(rematch!.playerId, rematch!.id)).toBe(true);
      expect(
        (await repository.findGame(playerId, game.id))!.game.rematchGameId,
      ).toBeNull();
    });

    it('partida online em andamento nao se apaga; abortada sai da lista', async () => {
      const [playerId, otherId, game] = await onlineGame();
      await repository.acceptInvite(game.id, otherId);
      expect(await repository.deleteGame(playerId, game.id)).toBe(false);
      expect(await repository.deleteGame(otherId, game.id)).toBe(false);

      await repository.updateState(
        game.id,
        buildState({ currentFen: STARTING_FEN, status: 'abandoned' }),
        RUNNING,
      );
      expect(await repository.listGames(playerId)).toEqual([]);
      expect(await repository.findGame(otherId, game.id)).not.toBeNull();
      expect(await repository.deleteGame(otherId, game.id)).toBe(true);
    });

    /** Partida online encerrada entre dois jogadores novos, com dois lances. */
    async function finishedGame(): Promise<[string, string, string]> {
      const [playerId, otherId, game] = await onlineGame();
      await repository.acceptInvite(game.id, otherId);
      const running = buildState({ currentFen: STARTING_FEN });
      await repository.appendMove(game.id, buildMove(), running);
      await repository.appendMove(game.id, buildMove({ ply: 2 }), running);
      await repository.updateState(
        game.id,
        buildState({ currentFen: STARTING_FEN, status: 'finished', result: '1-0' }),
        RUNNING,
      );
      return [playerId, otherId, game.id];
    }

    it('perfil: atualiza so o que veio e nunca expoe o e-mail a terceiros', async () => {
      const email = newEmail();
      const { id } = (await createAccount(repository, email, 'h', null, 'Ana'))!;
      await repository.updateProfile(id, {});
      await repository.updateProfile(id, { bio: 'oi', importNames: ['ana99'] });
      await repository.updateProfile(id, { boardTheme: 'wood' });
      expect((await repository.findProfile(id))?.classificationMode).toBeNull();
      await repository.updateProfile(id, { classificationMode: 'classic' });
      // Outro PATCH nao apaga o modo.
      await repository.updateProfile(id, { bio: 'oi' });

      expect(await repository.findProfile(id)).toMatchObject({
        email,
        displayName: 'Ana',
        bio: 'oi',
        importNames: ['ana99'],
        boardTheme: 'wood',
        pieceSet: null,
        classificationMode: 'classic',
      });
      const profile = (await repository.findPlayers([id])).get(id)!;
      expect(profile.hasAccount).toBe(true);
      expect(JSON.stringify(profile)).not.toContain(email);
    });

    it('avatar: grava, troca de versao e apaga', async () => {
      const { id } = (await createAccount(repository, newEmail(), 'h', null))!;
      const version = async () =>
        (await repository.findPlayers([id])).get(id)!.avatarVersion;
      await repository.saveAvatar(id, { mime: 'image/png', data: Buffer.from([1, 2]) });
      const first = await version();
      expect(await repository.findAvatar(id)).toEqual({
        mime: 'image/png',
        data: Buffer.from([1, 2]),
      });
      await new Promise((resolve) => setTimeout(resolve, 2));
      await repository.saveAvatar(id, { mime: 'image/jpeg', data: Buffer.from([3]) });
      expect(await version()).toBeGreaterThan(first!);

      await repository.deleteAvatar(id);
      expect(await repository.findAvatar(id)).toBeNull();
      expect(await version()).toBeNull();
    });

    it('busca so contas, por parte do nome, com % e _ literais', async () => {
      const mark = randomUUID().slice(0, 8);
      const percent = await createAccount(repository, newEmail(), 'h', null, `${mark}%A`);
      await createAccount(repository, newEmail(), 'h', null, `${mark}xA`);
      await repository.upsertPlayer(randomUUID(), `${mark}%anonimo`);
      const search = async (query: string) =>
        (await repository.searchPlayers(query, 10)).map((player) => player.id);

      expect(await search(`${mark.toUpperCase()}%a`)).toEqual([percent!.id]);
      expect(await search(`${mark}_`)).toEqual([]);
      expect(await search(mark)).toHaveLength(2);
      expect(await repository.searchPlayers(mark, 1)).toHaveLength(1);

      const unnamed = (await createAccount(repository, newEmail(), 'h', null))!;
      expect(await search(`jogador ${unnamed.id.slice(0, 4)}`)).toContain(unnamed.id);
    });

    it('leitura publica e rating so de partida encerrada', async () => {
      const [, , waiting] = await onlineGame();
      expect(await repository.findFinishedGame(waiting.id)).toBeNull();

      const [playerId, otherId, gameId] = await finishedGame();
      const found = await repository.findFinishedGame(gameId);
      expect(found?.moves.map((move) => move.ply)).toEqual([1, 2]);
      expect((await repository.findMoves([gameId])).get(gameId)).toEqual(found?.moves);

      const rated = async () =>
        (await repository.listRatedGames()).filter((game) => game.id === gameId);
      const before = await rated();
      expect(before).toMatchObject([
        { whiteId: playerId, blackId: otherId, result: '1-0', bothMoved: true },
      ]);
      // Revanche e analise nao mudam a ordem do rating.
      await repository.createRematch(
        gameId,
        playerId,
        buildSeed({ opponentType: 'online', playerColor: 'b', status: 'waiting' }),
      );
      await repository.saveAnalysis(gameId, playerId, [], null);
      expect(await rated()).toEqual(before);
    });

    it('listGames filtra por encerrada, adversario e analise', async () => {
      const [playerId, otherId, gameId] = await finishedGame();
      const solo = await repository.createGame(playerId, buildSeed());
      const ids = async (options: ListGamesOptions) =>
        (await repository.listGames(playerId, options)).map((game) => game.id);

      expect(await ids({ finished: true })).toEqual([gameId]);
      expect(await ids({ against: otherId })).toEqual([gameId]);
      expect(await ids({ against: randomUUID() })).toEqual([]);
      expect(await ids({ analyzed: true })).toEqual([]);

      await repository.saveAnalysis(gameId, otherId, [{ ply: 9 }], null);
      await repository.saveAnalysis(solo.id, playerId, [{ ply: 1 }], null);
      expect(await ids({ analyzed: true, finished: true })).toEqual([gameId]);
      expect(await repository.findPositions(playerId, [gameId, solo.id])).toEqual(
        new Map([
          [gameId, [{ ply: 9 }]],
          [solo.id, [{ ply: 1 }]],
        ]),
      );
    });

    it('importada entre dois nomes declarados conta para os dois', async () => {
      // Nomes unicos: o banco de teste pode ter sobras de outras execucoes.
      const [anaName, biaName] = [`ana-${randomUUID()}`, `bia-${randomUUID()}`];
      const [ana, bia] = [randomUUID(), randomUUID()];
      await repository.upsertPlayer(ana);
      await repository.upsertPlayer(bia);
      await repository.updateProfile(ana, { importNames: [anaName] });
      const imported = async (owner: string, whiteName: string, blackName: string) => {
        const seed = buildSeed({
          whiteName,
          blackName,
          sourcePgn: '1. e4 *',
          status: 'finished',
          result: '1-0',
        });
        return (await repository.importGame(owner, seed, [])).game.id;
      };
      const ids = async (player: string, options?: ListGamesOptions) =>
        (await repository.listGames(player, options)).map((game) => game.id);

      const shared = await imported(ana, anaName, biaName);
      const stranger = await imported(ana, anaName, 'estranho');
      expect(await ids(bia)).toEqual([]);

      await repository.updateProfile(bia, { importNames: [biaName] });
      expect(await ids(bia)).toEqual([shared]);
      expect(await ids(bia, { against: ana })).toEqual([shared]);
      expect(await ids(ana, { against: bia })).toEqual([shared]);
      expect((await ids(ana)).sort()).toEqual([shared, stranger].sort());
      expect(await repository.deleteGame(bia, shared)).toBe(false);

      const own = await imported(bia, anaName, biaName);
      expect(await ids(bia)).toEqual([own]);
      expect(await ids(ana, { against: bia })).toEqual([shared]);
    });

    it('estudo: soma tentativas e o primeiro acerto nao se perde', async () => {
      const playerId = randomUUID();
      await repository.upsertPlayer(playerId);
      const attempt = (solved: boolean) =>
        repository.recordStudyAttempt(playerId, 'mate:1', solved);

      expect(await attempt(false)).toMatchObject({ attempts: 1, solvedAt: null });
      const solved = await attempt(true);
      expect(solved.solvedAt).toBeInstanceOf(Date);
      expect((await attempt(false)).solvedAt).toEqual(solved.solvedAt);
      expect((await attempt(true)).solvedAt).toEqual(solved.solvedAt);

      await Promise.all([attempt(true), attempt(false)]);
      expect(await repository.listStudyProgress(playerId)).toMatchObject([
        { itemId: 'mate:1', attempts: 6, solvedAt: solved.solvedAt },
      ]);
    });

    describe('convites de cadastro e senha', () => {
      const HOUR = 60 * 60 * 1000;
      const email = () => `${randomUUID()}@teste.local`;

      async function invite(expiresIn = HOUR): Promise<string> {
        const hash = randomUUID();
        await repository.createSignupInvite(hash, new Date(Date.now() + expiresIn));
        return hash;
      }
      const register = (hash: string, address = email(), anonymousId = null) =>
        repository.registerAccount(address, 'hash', anonymousId, null, hash);

      it('o convite vale uma vez', async () => {
        const hash = await invite();
        expect(await register(hash)).toMatchObject({ id: expect.any(String) });
        expect(await register(hash)).toBe('invalid_invite');
        expect(await register(randomUUID())).toBe('invalid_invite');
      });

      it('vencido nao vale e nao cria a conta', async () => {
        const address = email();
        expect(await register(await invite(-HOUR), address)).toBe('invalid_invite');
        expect(await repository.findAccountByEmail(address)).toBeNull();
      });

      it('e-mail repetido nao gasta o convite, nem adotando jogador anonimo', async () => {
        const address = email();
        await register(await invite(), address);
        const hash = await invite();
        const anonymousId = randomUUID();
        await repository.upsertPlayer(anonymousId);

        expect(await register(hash, address)).toBeNull();
        expect(
          await repository.registerAccount(address, 'hash', anonymousId, null, hash),
        ).toBeNull();
        expect(
          await repository.registerAccount(email(), 'hash', anonymousId, null, hash),
        ).toMatchObject({ id: anonymousId });
      });

      it('simultaneos: so um passa', async () => {
        const hash = await invite();
        const results = await Promise.all([register(hash), register(hash)]);
        expect(results.filter((result) => result === 'invalid_invite')).toHaveLength(1);
      });

      it('updatePassword encerra as sessoes, menos a mantida', async () => {
        const address = email();
        const account = await register(await invite(), address);
        if (account === null || account === 'invalid_invite') {
          throw new Error('registro falhou');
        }
        const [kept, dropped] = [randomUUID(), randomUUID()];
        const expiresAt = new Date(Date.now() + HOUR);
        await repository.createSession(kept, account.id, expiresAt);
        await repository.createSession(dropped, account.id, expiresAt);
        const alive = async (token: string) =>
          (await repository.findSessionAccount(token, new Date())) !== null;

        await repository.updatePassword(account.id, 'novo', kept);
        expect((await repository.findAccountByEmail(address))?.passwordHash).toBe('novo');
        expect([await alive(kept), await alive(dropped)]).toEqual([true, false]);

        await repository.updatePassword(account.id, 'outro', null);
        expect(await alive(kept)).toBe(false);
      });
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
