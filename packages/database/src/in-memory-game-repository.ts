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

import type {
  ClockState,
  GameId,
  GameRecord,
  GameSeed,
  GameStateFields,
  MoveRecord,
  PlayerId,
} from '@chesslab/game-domain';

import type {
  Account,
  AccountRepository,
  AnalysisAccuracy,
  AppendMoveResult,
  GameRepository,
} from './repository.js';

interface StoredGame {
  game: GameRecord;
  moves: MoveRecord[];
  analysis?: unknown;
  accuracy?: AnalysisAccuracy | null;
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
    this.games.set(game.id, { game, moves: [] });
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
      .filter((stored) => stored.game.playerId === playerId)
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
    if (stored === undefined || stored.game.playerId !== playerId) {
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
    stored.moves.push({ ...move });
    stored.game = {
      ...stored.game,
      ...state,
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

  async updateState(id: GameId, state: GameStateFields): Promise<void> {
    const stored = this.games.get(id);
    if (stored === undefined) {
      throw new Error(
        `InMemoryGameRepository.updateState: partida nao encontrada: ${id}`,
      );
    }
    stored.game = {
      ...stored.game,
      ...state,
      clock: cloneClock(state.clock),
      updatedAt: new Date(),
    };
  }

  async saveAnalysis(
    id: GameId,
    positions: unknown,
    accuracy: AnalysisAccuracy | null,
  ): Promise<void> {
    const stored = this.games.get(id);
    if (stored === undefined) {
      throw new Error(
        `InMemoryGameRepository.saveAnalysis: partida nao encontrada: ${id}`,
      );
    }
    stored.analysis = structuredClone(positions);
    stored.accuracy = structuredClone(accuracy);
  }

  async findAccuracies(ids: readonly GameId[]): Promise<Map<GameId, AnalysisAccuracy>> {
    return new Map(
      ids.flatMap((id) => {
        const accuracy = this.games.get(id)?.accuracy;
        return accuracy ? [[id, { ...accuracy }] as const] : [];
      }),
    );
  }

  async findAnalysis(id: GameId): Promise<unknown> {
    return structuredClone(this.games.get(id)?.analysis ?? null);
  }

  async deleteGame(playerId: PlayerId, id: GameId): Promise<boolean> {
    const stored = this.games.get(id);
    if (stored === undefined || stored.game.playerId !== playerId) {
      return false;
    }
    // Os lances moram dentro da propria entrada do Map, entao remove-la ja
    // leva os lances junto, sem passo separado.
    this.games.delete(id);
    return true;
  }
}
