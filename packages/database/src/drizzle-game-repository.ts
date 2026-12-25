/**
 * Implementacao do `GameRepository` sobre o Drizzle (producao). SQL vive
 * somente neste arquivo (CLAUDE.md §5, regra 4): o mapeamento linha<->dominio
 * — inclusive o metadado de engine aninhado — e responsabilidade exclusiva
 * daqui.
 */
import { randomUUID } from 'node:crypto';

import { and, asc, desc, eq, gt, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { Color, Fen } from '@chesslab/chess-core';
import type {
  ClockState,
  EngineMetadata,
  GameId,
  GameRecord,
  GameSeed,
  GameStateFields,
  GameStatus,
  MoveRecord,
  PlayerId,
  TimeControl,
} from '@chesslab/game-domain';

import type { Database } from './client.js';
import { gameAnalyses, gameMoves, games, players, sessions } from './schema.js';
import type { Game, GameMove } from './schema.js';
import type {
  Account,
  AccountRepository,
  AnalysisAccuracy,
  AppendMoveResult,
  GameRepository,
  StoredAnalysis,
} from './repository.js';

/** Desfaz a transacao do lance quando a partida mudou desde a leitura. */
class StaleGameError extends Error {}

/** Codigo SQLSTATE do Postgres para violacao de unique constraint. */
const UNIQUE_VIOLATION_SQLSTATE = '23505';

/**
 * Verifica se um erro e uma violacao de unique constraint, pelo SQLSTATE e
 * nunca pela mensagem.
 *
 * Precisa percorrer a cadeia de `cause`: o Drizzle nao propaga o erro do
 * driver cru, ele o envolve num `DrizzleQueryError` com a query e os
 * parametros, e o `PostgresError` (o unico que carrega o `code`) fica no
 * `cause`. Olhar so o erro de topo faz a deteccao falhar silenciosamente em
 * producao — e foi assim que o `ply_conflict` passou pelos testes com o
 * duble em memoria e quebrou no primeiro teste contra o Postgres real.
 */
function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  // Limite de profundidade para nunca girar em falso numa cadeia circular.
  for (
    let depth = 0;
    depth < 5 && typeof current === 'object' && current !== null;
    depth += 1
  ) {
    if ((current as { code?: unknown }).code === UNIQUE_VIOLATION_SQLSTATE) {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Colunas de engine a partir do metadado de dominio (`null` quando a partida nao e contra engine). */
function engineToColumns(
  engine: EngineMetadata | null,
): Pick<typeof games.$inferInsert, 'engineName' | 'engineElo' | 'engineLevel'> {
  if (engine === null) {
    return { engineName: null, engineElo: null, engineLevel: null };
  }
  return { engineName: engine.name, engineElo: engine.elo, engineLevel: engine.level };
}

/**
 * Metadado de engine a partir das colunas da linha (`null` quando
 * `engineName` e nulo).
 *
 * `engine_level` e anulavel no schema de proposito (ADR-013: a coerencia
 * entre `opponent_type` e as colunas de engine e invariante do dominio, nao
 * do banco), entao o mapeamento precisa ser total. Uma linha com
 * `engine_name` preenchido e `engine_level` nulo viola esse invariante;
 * mapeamos para o sentinela `'unknown'` em vez de uma string vazia para que
 * a anomalia seja visivel em vez de passar por um nivel valido - nenhum id
 * do ladder de `chess-engine` e `'unknown'`.
 */
function columnsToEngine(row: Game): EngineMetadata | null {
  if (row.engineName === null) {
    return null;
  }
  return {
    name: row.engineName,
    elo: row.engineElo,
    level: row.engineLevel ?? 'unknown',
  };
}

/**
 * Colunas de controle de tempo e relogio a partir dos objetos de dominio
 * (`null` quando a partida nao tem relogio). As duas coisas sao nulas juntas
 * — invariante do `game-domain`, nao verificada aqui.
 */
function clockToColumns(
  timeControl: TimeControl | null,
  clock: ClockState | null,
): Pick<
  typeof games.$inferInsert,
  | 'timeControlInitialMs'
  | 'timeControlIncrementMs'
  | 'clockWhiteMs'
  | 'clockBlackMs'
  | 'clockRunning'
  | 'clockRunningSince'
> {
  if (timeControl === null || clock === null) {
    return {
      timeControlInitialMs: null,
      timeControlIncrementMs: null,
      clockWhiteMs: null,
      clockBlackMs: null,
      clockRunning: null,
      clockRunningSince: null,
    };
  }
  return {
    timeControlInitialMs: timeControl.initialMs,
    timeControlIncrementMs: timeControl.incrementMs,
    clockWhiteMs: clock.whiteMs,
    clockBlackMs: clock.blackMs,
    clockRunning: clock.running,
    clockRunningSince: clock.runningSince,
  };
}

/**
 * Colunas de relogio (nao de controle de tempo) a partir de um `ClockState`
 * de atualizacao de estado. `timeControl` nunca muda depois da criacao da
 * partida, entao `appendMove`/`truncateMoves`/`updateState` tocam so nas
 * colunas `clock_*`, nunca em `time_control_*`.
 */
function clockStateToColumns(
  clock: ClockState | null,
): Pick<
  typeof games.$inferInsert,
  'clockWhiteMs' | 'clockBlackMs' | 'clockRunning' | 'clockRunningSince'
> {
  if (clock === null) {
    return {
      clockWhiteMs: null,
      clockBlackMs: null,
      clockRunning: null,
      clockRunningSince: null,
    };
  }
  return {
    clockWhiteMs: clock.whiteMs,
    clockBlackMs: clock.blackMs,
    clockRunning: clock.running,
    clockRunningSince: clock.runningSince,
  };
}

/**
 * Objetos de dominio `TimeControl`/`ClockState` a partir das colunas da
 * linha. `null` quando `timeControlInitialMs` e nulo — essa e a unica coluna
 * usada para decidir "esta partida tem relogio?"; `clockRunning: null` com
 * `clockRunningSince: null` e relogio parado, nao ausencia de relogio.
 */
function columnsToClock(row: Game): {
  timeControl: TimeControl | null;
  clock: ClockState | null;
} {
  if (row.timeControlInitialMs === null) {
    return { timeControl: null, clock: null };
  }
  return {
    timeControl: {
      initialMs: row.timeControlInitialMs,
      incrementMs: row.timeControlIncrementMs ?? 0,
    },
    clock: {
      whiteMs: row.clockWhiteMs ?? 0,
      blackMs: row.clockBlackMs ?? 0,
      running: row.clockRunning,
      runningSince: row.clockRunningSince,
    },
  };
}

function rowToGameRecord(row: Game): GameRecord {
  const { timeControl, clock } = columnsToClock(row);
  return {
    id: row.id,
    playerId: row.playerId,
    opponentType: row.opponentType,
    playerColor: row.playerColor,
    opponentId: row.opponentId,
    inviteCode: row.inviteCode,
    drawOfferedBy: row.drawOfferedBy,
    rematchGameId: row.rematchGameId,
    engine: columnsToEngine(row),
    whiteName: row.whiteName,
    blackName: row.blackName,
    whiteElo: row.whiteElo,
    blackElo: row.blackElo,
    sourcePgn: row.sourcePgn,
    initialFen: row.initialFen,
    currentFen: row.currentFen,
    status: row.status,
    result: row.result,
    resultReason: row.resultReason,
    timeControl,
    clock,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function rowToMoveRecord(row: GameMove): MoveRecord {
  return {
    ply: row.ply,
    uci: row.uci,
    san: row.san,
    fenBefore: row.fenBefore,
    fenAfter: row.fenAfter,
    clockRemainingMs: row.clockRemainingMs,
  };
}

function seedToColumns(playerId: PlayerId, seed: GameSeed): typeof games.$inferInsert {
  return {
    playerId,
    opponentType: seed.opponentType,
    playerColor: seed.playerColor,
    inviteCode: seed.inviteCode ?? null,
    ...engineToColumns(seed.engine),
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
    ...clockToColumns(seed.timeControl, seed.clock),
  };
}

function stateToColumns(state: GameStateFields) {
  return {
    currentFen: state.currentFen,
    status: state.status,
    result: state.result,
    resultReason: state.resultReason,
    ...clockStateToColumns(state.clock),
    updatedAt: new Date(),
  };
}

function participant(playerId: PlayerId) {
  return or(eq(games.playerId, playerId), eq(games.opponentId, playerId));
}

export class DrizzleGameRepository implements GameRepository, AccountRepository {
  constructor(private readonly db: Database) {}

  async registerAccount(
    email: string,
    passwordHash: string,
    anonymousId: PlayerId | null,
  ): Promise<Account | null> {
    try {
      if (anonymousId !== null) {
        // O `is null` no proprio update impede tomar a conta de outra pessoa.
        const [claimed] = await this.db
          .update(players)
          .set({ email, passwordHash })
          .where(and(eq(players.id, anonymousId), isNull(players.email)))
          .returning({ id: players.id });
        if (claimed !== undefined) {
          return { id: claimed.id, email };
        }
      }
      const id = randomUUID();
      await this.db.insert(players).values({ id, email, passwordHash });
      return { id, email };
    } catch (error) {
      if (isUniqueViolation(error)) {
        return null;
      }
      throw error;
    }
  }

  async findAccountByEmail(
    email: string,
  ): Promise<(Account & { passwordHash: string }) | null> {
    const [row] = await this.db.select().from(players).where(eq(players.email, email));
    if (row === undefined || row.passwordHash === null) {
      return null;
    }
    return { id: row.id, email, passwordHash: row.passwordHash };
  }

  async createSession(
    tokenHash: string,
    playerId: PlayerId,
    expiresAt: Date,
  ): Promise<void> {
    await this.db.insert(sessions).values({ tokenHash, playerId, expiresAt });
  }

  async findSessionAccount(tokenHash: string, now: Date): Promise<Account | null> {
    const [row] = await this.db
      .select({ id: players.id, email: players.email })
      .from(sessions)
      .innerJoin(players, eq(players.id, sessions.playerId))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)));
    if (row === undefined || row.email === null) {
      return null;
    }
    return { id: row.id, email: row.email };
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }

  async upsertPlayer(id: PlayerId, displayName: string | null = null): Promise<void> {
    await this.db
      .insert(players)
      .values({ id, displayName })
      .onConflictDoNothing({ target: players.id });
  }

  async createGame(playerId: PlayerId, seed: GameSeed): Promise<GameRecord> {
    const [row] = await this.db
      .insert(games)
      .values(seedToColumns(playerId, seed))
      .returning();
    if (row === undefined) {
      throw new Error(
        'DrizzleGameRepository.createGame: insert em games nao retornou linha.',
      );
    }
    return rowToGameRecord(row);
  }

  async importGame(
    playerId: PlayerId,
    seed: GameSeed,
    moves: readonly MoveRecord[],
  ): Promise<{ game: GameRecord; moves: MoveRecord[] }> {
    return this.db.transaction(async (tx) => {
      const [gameRow] = await tx
        .insert(games)
        .values(seedToColumns(playerId, seed))
        .returning();
      if (gameRow === undefined) {
        throw new Error(
          'DrizzleGameRepository.importGame: insert em games nao retornou linha.',
        );
      }
      const game = rowToGameRecord(gameRow);
      if (moves.length === 0) {
        return { game, moves: [] };
      }
      const moveRows = await tx
        .insert(gameMoves)
        .values(
          moves.map((move) => ({
            gameId: game.id,
            ply: move.ply,
            uci: move.uci,
            san: move.san,
            fenBefore: move.fenBefore,
            fenAfter: move.fenAfter,
            clockRemainingMs: move.clockRemainingMs,
          })),
        )
        .returning();
      const sortedMoves = moveRows.map(rowToMoveRecord).sort((a, b) => a.ply - b.ply);
      return { game, moves: sortedMoves };
    });
  }

  async listGames(
    playerId: PlayerId,
    options?: { limit?: number; offset?: number },
  ): Promise<GameRecord[]> {
    const query = this.db
      .select()
      .from(games)
      .where(
        and(
          participant(playerId),
          or(ne(games.opponentType, 'online'), ne(games.status, 'abandoned')),
        ),
      )
      .orderBy(desc(games.createdAt))
      .offset(options?.offset ?? 0)
      .$dynamic();
    const rows = await (options?.limit === undefined
      ? query
      : query.limit(options.limit));
    return rows.map(rowToGameRecord);
  }

  async findGame(
    playerId: PlayerId,
    id: GameId,
  ): Promise<{ game: GameRecord; moves: MoveRecord[] } | null> {
    const [row] = await this.db
      .select()
      .from(games)
      .where(and(eq(games.id, id), participant(playerId)));
    if (row === undefined) {
      return null;
    }
    const moveRows = await this.db
      .select()
      .from(gameMoves)
      .where(eq(gameMoves.gameId, id))
      .orderBy(asc(gameMoves.ply));
    return { game: rowToGameRecord(row), moves: moveRows.map(rowToMoveRecord) };
  }

  async appendMove(
    id: GameId,
    move: MoveRecord,
    state: GameStateFields,
  ): Promise<AppendMoveResult> {
    try {
      const insertedMove = await this.db.transaction(async (tx) => {
        const [moveRow] = await tx
          .insert(gameMoves)
          .values({
            gameId: id,
            ply: move.ply,
            uci: move.uci,
            san: move.san,
            fenBefore: move.fenBefore,
            fenAfter: move.fenAfter,
            clockRemainingMs: move.clockRemainingMs,
          })
          .returning();
        if (moveRow === undefined) {
          throw new Error(
            'DrizzleGameRepository.appendMove: insert em game_moves nao retornou linha.',
          );
        }
        const mover = move.fenBefore.split(' ')[1];
        const [updated] = await tx
          .update(games)
          .set({
            ...stateToColumns(state),
            drawOfferedBy:
              state.status === 'in_progress'
                ? sql`case when ${games.drawOfferedBy} = ${mover} then ${games.drawOfferedBy} end`
                : null,
          })
          .where(
            and(
              eq(games.id, id),
              eq(games.status, 'in_progress'),
              eq(games.currentFen, move.fenBefore),
            ),
          )
          .returning({ id: games.id });
        if (updated === undefined) {
          throw new StaleGameError();
        }
        return rowToMoveRecord(moveRow);
      });
      return { ok: true, move: insertedMove };
    } catch (error) {
      if (error instanceof StaleGameError) {
        return { ok: false, reason: 'stale' };
      }
      if (isUniqueViolation(error)) {
        return { ok: false, reason: 'ply_conflict' };
      }
      throw error;
    }
  }

  async truncateMoves(
    id: GameId,
    fromPly: number,
    state: GameStateFields,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(gameMoves)
        .where(and(eq(gameMoves.gameId, id), gte(gameMoves.ply, fromPly)));
      await tx.update(games).set(stateToColumns(state)).where(eq(games.id, id));
    });
  }

  async updateState(
    id: GameId,
    state: GameStateFields,
    expected: { status: GameStatus; currentFen: Fen },
  ): Promise<boolean> {
    const rows = await this.db
      .update(games)
      .set({
        ...stateToColumns(state),
        ...(state.status === 'in_progress' ? {} : { drawOfferedBy: null }),
      })
      .where(
        and(
          eq(games.id, id),
          eq(games.status, expected.status),
          eq(games.currentFen, expected.currentFen),
        ),
      )
      .returning({ id: games.id });
    if (rows.length > 0 && state.status === 'abandoned') {
      // Revanche cancelada: a partida anterior volta a aceitar outro pedido.
      await this.db
        .update(games)
        .set({ rematchGameId: null })
        .where(eq(games.rematchGameId, id));
    }
    return rows.length > 0;
  }

  async setDrawOffer(
    id: GameId,
    expected: { currentFen: Fen; drawOfferedBy: Color | null },
    drawOfferedBy: Color | null,
  ): Promise<boolean> {
    const rows = await this.db
      .update(games)
      .set({ drawOfferedBy })
      .where(
        and(
          eq(games.id, id),
          eq(games.status, 'in_progress'),
          eq(games.currentFen, expected.currentFen),
          expected.drawOfferedBy === null
            ? isNull(games.drawOfferedBy)
            : eq(games.drawOfferedBy, expected.drawOfferedBy),
        ),
      )
      .returning({ id: games.id });
    return rows.length > 0;
  }

  async findInvite(code: string): Promise<GameRecord | null> {
    const [row] = await this.db.select().from(games).where(eq(games.inviteCode, code));
    return row === undefined ? null : rowToGameRecord(row);
  }

  async acceptInvite(id: GameId, opponentId: PlayerId): Promise<boolean> {
    const rows = await this.db
      .update(games)
      .set({ opponentId, status: 'in_progress', updatedAt: new Date() })
      .where(
        and(
          eq(games.id, id),
          eq(games.status, 'waiting'),
          isNull(games.opponentId),
          ne(games.playerId, opponentId),
        ),
      )
      .returning({ id: games.id });
    return rows.length > 0;
  }

  async createRematch(
    previousId: GameId,
    playerId: PlayerId,
    seed: GameSeed,
  ): Promise<GameRecord | null> {
    return this.db.transaction(async (tx) => {
      // O lock na anterior serializa dois pedidos simultaneos.
      const [previous] = await tx
        .select({ rematchGameId: games.rematchGameId })
        .from(games)
        .where(eq(games.id, previousId))
        .for('update');
      if (previous === undefined || previous.rematchGameId !== null) {
        return null;
      }
      const [row] = await tx
        .insert(games)
        .values(seedToColumns(playerId, seed))
        .returning();
      if (row === undefined) {
        throw new Error(
          'DrizzleGameRepository.createRematch: insert em games nao retornou linha.',
        );
      }
      await tx
        .update(games)
        .set({ rematchGameId: row.id })
        .where(eq(games.id, previousId));
      return rowToGameRecord(row);
    });
  }

  async findPlayerNames(ids: readonly PlayerId[]): Promise<Map<PlayerId, string | null>> {
    const rows = await this.db
      .select({ id: players.id, displayName: players.displayName })
      .from(players)
      .where(inArray(players.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row.displayName]));
  }

  async saveAnalysis(
    id: GameId,
    playerId: PlayerId,
    positions: unknown,
    accuracy: AnalysisAccuracy | null,
  ): Promise<void> {
    const updatedAt = new Date();
    await this.db
      .insert(gameAnalyses)
      .values({ gameId: id, playerId, positions, accuracy, updatedAt })
      .onConflictDoUpdate({
        target: [gameAnalyses.gameId, gameAnalyses.playerId],
        set: { positions, accuracy, updatedAt },
      });
  }

  async findAccuracies(
    playerId: PlayerId,
    ids: readonly GameId[],
  ): Promise<Map<GameId, AnalysisAccuracy>> {
    const rows = await this.db
      .select({
        gameId: gameAnalyses.gameId,
        playerId: gameAnalyses.playerId,
        accuracy: gameAnalyses.accuracy,
      })
      .from(gameAnalyses)
      .where(inArray(gameAnalyses.gameId, [...ids]));
    const found = new Map<GameId, AnalysisAccuracy>();
    for (const row of rows) {
      // O `jsonb` null do driver ja chega como null; a propria sempre vence.
      if (
        row.accuracy !== null &&
        (row.playerId === playerId || !found.has(row.gameId))
      ) {
        found.set(row.gameId, row.accuracy);
      }
    }
    return found;
  }

  async findAnalyses(id: GameId): Promise<StoredAnalysis[]> {
    return this.db
      .select({
        playerId: gameAnalyses.playerId,
        positions: gameAnalyses.positions,
        accuracy: gameAnalyses.accuracy,
        updatedAt: gameAnalyses.updatedAt,
      })
      .from(gameAnalyses)
      .where(eq(gameAnalyses.gameId, id));
  }

  async deleteGame(playerId: PlayerId, id: GameId): Promise<boolean> {
    // Sem transacao: os lances saem sozinhos via `on delete cascade` da FK
    // `game_moves.game_id` (ver schema.ts), um unico delete em `games` basta.
    const rows = await this.db
      .delete(games)
      .where(
        and(
          eq(games.id, id),
          participant(playerId),
          or(
            ne(games.opponentType, 'online'),
            inArray(games.status, ['waiting', 'abandoned']),
          ),
        ),
      )
      .returning({ id: games.id });
    return rows.length > 0;
  }
}
