/**
 * Duble de teste do `GameRepository` (ADR-014).
 *
 * Guarda tudo em memoria, sem nenhuma dependencia de banco. Seu comportamento
 * observavel — inclusive o conflito de ply e o escopo por `playerId` — nao e
 * definido por este arquivo, e sim pela suite de contrato compartilhada em
 * `repository-contract.test.ts`: qualquer divergencia em relacao ao
 * `DrizzleGameRepository` e bug deste duble.
 */
import { randomUUID } from 'node:crypto';

import type { Color, Fen } from '@chesslab/chess-core';
import type {
  ClockState,
  GameId,
  GameRecord,
  GameSeed,
  GameStateFields,
  GameStatus,
  MoveRecord,
  PlayerId,
} from '@chesslab/game-domain';

import type {
  Account,
  AccountRepository,
  AnalysisAccuracy,
  AppendMoveResult,
  GameRepository,
  StoredAnalysis,
} from './repository.js';

interface StoredGame {
  game: GameRecord;
  moves: MoveRecord[];
  analyses: Map<PlayerId, StoredAnalysis>;
}

interface StoredPlayer {
  displayName: string | null;
  email: string | null;
  passwordHash: string | null;
}

/** Copia defensiva de um `ClockState`: e um objeto, guardar referencia vazaria mutacao do chamador para o "banco". */
function cloneClock(clock: ClockState | null): ClockState | null {
  return clock === null ? null : { ...clock };
}

/**
 * Copia defensiva de um `GameRecord`. `{ ...game }` por si so nao basta: e
 * raso, e deixaria `clock` compartilhado por referencia entre o "banco" e
 * quem chama — o Drizzle nunca teria esse problema (cada leitura monta um
 * objeto novo a partir da linha), entao o duble precisa simular a copia.
 */
function cloneGame(game: GameRecord): GameRecord {
  return { ...game, timeControl: game.timeControl, clock: cloneClock(game.clock) };
}

function isParticipant(game: GameRecord, playerId: PlayerId): boolean {
  return game.playerId === playerId || game.opponentId === playerId;
}

export class InMemoryGameRepository implements GameRepository, AccountRepository {
  private readonly players = new Map<PlayerId, StoredPlayer>();
  private readonly sessions = new Map<string, { playerId: PlayerId; expiresAt: Date }>();
  private readonly games = new Map<GameId, StoredGame>();
  private nextGameId = 1;

  private generateGameId(): GameId {
    const id = `in-memory-game-${this.nextGameId}`;
    this.nextGameId += 1;
    return id;
  }

  async upsertPlayer(id: PlayerId, displayName: string | null = null): Promise<void> {
    if (!this.players.has(id)) {
      this.players.set(id, { displayName, email: null, passwordHash: null });
    }
  }

  async registerAccount(
    email: string,
    passwordHash: string,
    anonymousId: PlayerId | null,
  ): Promise<Account | null> {
    if ((await this.findAccountByEmail(email)) !== null) {
      return null;
    }
    const claimable =
      anonymousId !== null && this.players.get(anonymousId)?.email === null;
    const id = claimable ? anonymousId : randomUUID();
    const displayName = this.players.get(id)?.displayName ?? null;
    this.players.set(id, { displayName, email, passwordHash });
    return { id, email };
  }

  async findAccountByEmail(
    email: string,
  ): Promise<(Account & { passwordHash: string }) | null> {
    for (const [id, player] of this.players) {
      if (player.email === email && player.passwordHash !== null) {
        return { id, email, passwordHash: player.passwordHash };
      }
    }
    return null;
  }

  async createSession(
    tokenHash: string,
    playerId: PlayerId,
    expiresAt: Date,
  ): Promise<void> {
    this.sessions.set(tokenHash, { playerId, expiresAt });
  }

  async findSessionAccount(tokenHash: string, now: Date): Promise<Account | null> {
    const session = this.sessions.get(tokenHash);
    if (session === undefined || session.expiresAt <= now) {
      return null;
    }
    const email = this.players.get(session.playerId)?.email ?? null;
    return email === null ? null : { id: session.playerId, email };
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async createGame(playerId: PlayerId, seed: GameSeed): Promise<GameRecord> {
    const now = new Date();
    const game: GameRecord = {
      id: this.generateGameId(),
      playerId,
      opponentType: seed.opponentType,
      playerColor: seed.playerColor,
      opponentId: null,
      inviteCode: seed.inviteCode ?? null,
      drawOfferedBy: null,
      rematchGameId: null,
      engine: seed.engine,
      whiteName: seed.whiteName,
      blackName: seed.blackName,
      whiteElo: seed.whiteElo,
      blackElo: seed.blackElo,
      sourcePgn: seed.sourcePgn,
      initialFen: seed.initialFen,
      currentFen: seed.currentFen,
      status: seed.status,
      result: seed.result,
      resultReason: seed.resultReason,
      timeControl: seed.timeControl,
      clock: cloneClock(seed.clock),
      createdAt: now,
      updatedAt: now,
    };
    this.games.set(game.id, { game, moves: [], analyses: new Map() });
    return cloneGame(game);
  }

  async importGame(
    playerId: PlayerId,
    seed: GameSeed,
    moves: readonly MoveRecord[],
  ): Promise<{ game: GameRecord; moves: MoveRecord[] }> {
    const game = await this.createGame(playerId, seed);
    const stored = this.games.get(game.id);
    if (stored === undefined) {
      throw new Error(
        'InMemoryGameRepository.importGame: partida recem-criada nao encontrada.',
      );
    }
    stored.moves = moves.map((move) => ({ ...move }));
    return { game: cloneGame(game), moves: stored.moves.map((move) => ({ ...move })) };
  }

  async listGames(
    playerId: PlayerId,
    options?: { limit?: number; offset?: number },
  ): Promise<GameRecord[]> {
    const offset = options?.offset ?? 0;
    // Mais recente primeiro, igual ao `order by created_at desc` da
    // implementacao Drizzle. A insercao mais nova entra antes no desempate
    // porque varias partidas criadas no mesmo milissegundo tem `createdAt`
    // identico — sem isso o duble divergiria do banco em teste rapido.
    const matching = [...this.games.values()]
      .filter(
        ({ game }) =>
          isParticipant(game, playerId) &&
          !(game.opponentType === 'online' && game.status === 'abandoned'),
      )
      .map((stored) => cloneGame(stored.game))
      .reverse()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const sliced = matching.slice(offset);
    return options?.limit === undefined ? sliced : sliced.slice(0, options.limit);
  }

  async findGame(
    playerId: PlayerId,
    id: GameId,
  ): Promise<{ game: GameRecord; moves: MoveRecord[] } | null> {
    const stored = this.games.get(id);
    if (stored === undefined || !isParticipant(stored.game, playerId)) {
      return null;
    }
    return {
      game: cloneGame(stored.game),
      moves: stored.moves.map((move) => ({ ...move })),
    };
  }

  async appendMove(
    id: GameId,
    move: MoveRecord,
    state: GameStateFields,
  ): Promise<AppendMoveResult> {
    const stored = this.games.get(id);
    if (stored === undefined) {
      throw new Error(`InMemoryGameRepository.appendMove: partida nao encontrada: ${id}`);
    }
    const hasConflict = stored.moves.some((existing) => existing.ply === move.ply);
    if (hasConflict) {
      return { ok: false, reason: 'ply_conflict' };
    }
    const { game } = stored;
    if (game.status !== 'in_progress' || game.currentFen !== move.fenBefore) {
      return { ok: false, reason: 'stale' };
    }
    const keepsOffer =
      state.status === 'in_progress' &&
      game.drawOfferedBy === move.fenBefore.split(' ')[1];
    stored.moves.push({ ...move });
    stored.game = {
      ...game,
      ...state,
      drawOfferedBy: keepsOffer ? game.drawOfferedBy : null,
      clock: cloneClock(state.clock),
      updatedAt: new Date(),
    };
    return { ok: true, move: { ...move } };
  }

  async truncateMoves(
    id: GameId,
    fromPly: number,
    state: GameStateFields,
  ): Promise<void> {
    const stored = this.games.get(id);
    if (stored === undefined) {
      throw new Error(
        `InMemoryGameRepository.truncateMoves: partida nao encontrada: ${id}`,
      );
    }
    stored.moves = stored.moves.filter((move) => move.ply < fromPly);
    stored.game = {
      ...stored.game,
      ...state,
      clock: cloneClock(state.clock),
      updatedAt: new Date(),
    };
  }

  async updateState(
    id: GameId,
    state: GameStateFields,
    expected: { status: GameStatus; currentFen: Fen },
  ): Promise<boolean> {
    const stored = this.games.get(id);
    if (
      stored === undefined ||
      stored.game.status !== expected.status ||
      stored.game.currentFen !== expected.currentFen
    ) {
      return false;
    }
    stored.game = {
      ...stored.game,
      ...state,
      drawOfferedBy: state.status === 'in_progress' ? stored.game.drawOfferedBy : null,
      clock: cloneClock(state.clock),
      updatedAt: new Date(),
    };
    if (state.status === 'abandoned') {
      for (const other of this.games.values()) {
        if (other.game.rematchGameId === id) {
          other.game = { ...other.game, rematchGameId: null };
        }
      }
    }
    return true;
  }

  async setDrawOffer(
    id: GameId,
    expected: { currentFen: Fen; drawOfferedBy: Color | null },
    drawOfferedBy: Color | null,
  ): Promise<boolean> {
    const stored = this.games.get(id);
    if (
      stored === undefined ||
      stored.game.status !== 'in_progress' ||
      stored.game.currentFen !== expected.currentFen ||
      stored.game.drawOfferedBy !== expected.drawOfferedBy
    ) {
      return false;
    }
    stored.game = { ...stored.game, drawOfferedBy };
    return true;
  }

  async findInvite(code: string): Promise<GameRecord | null> {
    const stored = [...this.games.values()].find(({ game }) => game.inviteCode === code);
    return stored === undefined ? null : cloneGame(stored.game);
  }

  async acceptInvite(id: GameId, opponentId: PlayerId): Promise<boolean> {
    const stored = this.games.get(id);
    if (
      stored === undefined ||
      stored.game.status !== 'waiting' ||
      stored.game.opponentId !== null ||
      stored.game.playerId === opponentId
    ) {
      return false;
    }
    stored.game = {
      ...stored.game,
      opponentId,
      status: 'in_progress',
      updatedAt: new Date(),
    };
    return true;
  }

  async createRematch(
    previousId: GameId,
    playerId: PlayerId,
    seed: GameSeed,
  ): Promise<GameRecord | null> {
    const previous = this.games.get(previousId);
    if (previous === undefined || previous.game.rematchGameId !== null) {
      return null;
    }
    // Liga antes de qualquer `await`, para dois pedidos nao criarem duas.
    const created = this.createGame(playerId, seed);
    const id = `in-memory-game-${this.nextGameId - 1}`;
    previous.game = { ...previous.game, rematchGameId: id };
    return created;
  }

  async findPlayerNames(ids: readonly PlayerId[]): Promise<Map<PlayerId, string | null>> {
    return new Map(
      ids.flatMap((id) => {
        const player = this.players.get(id);
        return player ? [[id, player.displayName] as const] : [];
      }),
    );
  }

  async saveAnalysis(
    id: GameId,
    playerId: PlayerId,
    positions: unknown,
    accuracy: AnalysisAccuracy | null,
  ): Promise<void> {
    const stored = this.games.get(id);
    if (stored === undefined) {
      throw new Error(
        `InMemoryGameRepository.saveAnalysis: partida nao encontrada: ${id}`,
      );
    }
    stored.analyses.set(playerId, {
      playerId,
      positions: structuredClone(positions),
      accuracy: structuredClone(accuracy),
      updatedAt: new Date(),
    });
  }

  async findAccuracies(
    playerId: PlayerId,
    ids: readonly GameId[],
  ): Promise<Map<GameId, AnalysisAccuracy>> {
    return new Map(
      ids.flatMap((id) => {
        const analyses = this.games.get(id)?.analyses;
        const accuracy =
          analyses?.get(playerId)?.accuracy ??
          [...(analyses?.values() ?? [])].find((entry) => entry.accuracy)?.accuracy;
        return accuracy ? [[id, { ...accuracy }] as const] : [];
      }),
    );
  }

  async findAnalyses(id: GameId): Promise<StoredAnalysis[]> {
    return structuredClone([...(this.games.get(id)?.analyses.values() ?? [])]);
  }

  async deleteGame(playerId: PlayerId, id: GameId): Promise<boolean> {
    const stored = this.games.get(id);
    if (
      stored === undefined ||
      !isParticipant(stored.game, playerId) ||
      (stored.game.opponentType === 'online' &&
        stored.game.status !== 'waiting' &&
        stored.game.status !== 'abandoned')
    ) {
      return false;
    }
    // Lances e analises moram na propria entrada do Map.
    this.games.delete(id);
    for (const other of this.games.values()) {
      if (other.game.rematchGameId === id) {
        other.game = { ...other.game, rematchGameId: null };
      }
    }
    return true;
  }
}
