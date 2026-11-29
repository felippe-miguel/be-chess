/**
 * Duble de teste do `GameRepository` (ADR-014).
 *
 * Guarda tudo em memoria, sem nenhuma dependencia de banco. Seu comportamento
 * observavel — inclusive o conflito de ply e o escopo por `playerId` — nao e
 * definido por este arquivo, e sim pela suite de contrato compartilhada em
 * `repository-contract.test.ts`: qualquer divergencia em relacao ao
 * `DrizzleGameRepository` e bug deste duble.
 */
import type {
  GameId,
  GameRecord,
  GameSeed,
  GameStateFields,
  MoveRecord,
  PlayerId,
} from '@chesslab/game-domain';

import type { AppendMoveResult, GameRepository } from './repository.js';

interface StoredGame {
  game: GameRecord;
  moves: MoveRecord[];
}

export class InMemoryGameRepository implements GameRepository {
  private readonly players = new Map<PlayerId, string | null>();
  private readonly games = new Map<GameId, StoredGame>();
  private nextGameId = 1;

  private generateGameId(): GameId {
    const id = `in-memory-game-${this.nextGameId}`;
    this.nextGameId += 1;
    return id;
  }

  async upsertPlayer(id: PlayerId, displayName: string | null = null): Promise<void> {
    if (!this.players.has(id)) {
      this.players.set(id, displayName);
    }
  }

  async createGame(playerId: PlayerId, seed: GameSeed): Promise<GameRecord> {
    const now = new Date();
    const game: GameRecord = {
      id: this.generateGameId(),
      playerId,
      opponentType: seed.opponentType,
      playerColor: seed.playerColor,
      engine: seed.engine,
      initialFen: seed.initialFen,
      currentFen: seed.currentFen,
      status: seed.status,
      result: seed.result,
      resultReason: seed.resultReason,
      createdAt: now,
      updatedAt: now,
    };
    this.games.set(game.id, { game, moves: [] });
    return { ...game };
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
    return { game: { ...game }, moves: stored.moves.map((move) => ({ ...move })) };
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
      .map((stored) => ({ ...stored.game }))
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
      game: { ...stored.game },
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
    stored.game = { ...stored.game, ...state, updatedAt: new Date() };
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
    stored.game = { ...stored.game, ...state, updatedAt: new Date() };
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
