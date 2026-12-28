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

import type { Color, Fen } from '@bechess/chess-core';
import type {
  ClockState,
  GameId,
  GameRecord,
  GameSeed,
  GameStateFields,
  GameStatus,
  MoveRecord,
  PlayerId,
  RatedGame,
} from '@bechess/game-domain';
import { importedSide, oppositeColor, publicName } from '@bechess/game-domain';

import type {
  Account,
  AccountProfile,
  AccountRepository,
  AnalysisAccuracy,
  AppendMoveResult,
  Avatar,
  GameRepository,
  ListGamesOptions,
  PlayerProfile,
  ProfilePatch,
  StoredAnalysis,
  StudyItem,
} from './repository.js';
import { uniqueOwners } from './repository.js';

interface StoredGame {
  game: GameRecord;
  moves: MoveRecord[];
  analyses: Map<PlayerId, StoredAnalysis>;
}

interface StoredPlayer {
  displayName: string | null;
  email: string | null;
  passwordHash: string | null;
  bio: string | null;
  importNames: string[];
  boardTheme: string | null;
  pieceSet: string | null;
  classificationMode: string | null;
  createdAt: Date;
  avatar: (Avatar & { version: number }) | null;
}

function newPlayer(displayName: string | null): StoredPlayer {
  return {
    displayName,
    email: null,
    passwordHash: null,
    bio: null,
    importNames: [],
    boardTheme: null,
    pieceSet: null,
    classificationMode: null,
    createdAt: new Date(),
    avatar: null,
  };
}

function toProfile(id: PlayerId, player: StoredPlayer): PlayerProfile {
  return {
    id,
    displayName: player.displayName,
    bio: player.bio,
    importNames: [...player.importNames],
    createdAt: player.createdAt,
    avatarVersion: player.avatar?.version ?? null,
    hasAccount: player.email !== null,
  };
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
  private readonly study = new Map<PlayerId, Map<string, StudyItem>>();
  private readonly signupInvites = new Map<string, Date>();
  private nextGameId = 1;

  private generateGameId(): GameId {
    const id = `in-memory-game-${this.nextGameId}`;
    this.nextGameId += 1;
    return id;
  }

  async upsertPlayer(id: PlayerId, displayName: string | null = null): Promise<void> {
    if (!this.players.has(id)) {
      this.players.set(id, newPlayer(displayName));
    }
  }

  async createSignupInvite(codeHash: string, expiresAt: Date): Promise<void> {
    this.signupInvites.set(codeHash, expiresAt);
  }

  async updatePassword(
    id: PlayerId,
    passwordHash: string,
    keepTokenHash: string | null,
  ): Promise<void> {
    const player = this.players.get(id);
    if (player !== undefined) {
      player.passwordHash = passwordHash;
    }
    for (const [tokenHash, session] of this.sessions) {
      if (session.playerId === id && tokenHash !== keepTokenHash) {
        this.sessions.delete(tokenHash);
      }
    }
  }

  async registerAccount(
    email: string,
    passwordHash: string,
    anonymousId: PlayerId | null,
    displayName: string | null = null,
    inviteHash?: string,
  ): Promise<Account | 'invalid_invite' | null> {
    const taken = (await this.findAccountByEmail(email)) !== null;
    // Daqui ate o fim sem `await`: e a transacao do duble.
    if (inviteHash !== undefined) {
      const expiresAt = this.signupInvites.get(inviteHash);
      if (expiresAt === undefined || expiresAt <= new Date()) {
        return 'invalid_invite';
      }
    }
    if (taken) {
      return null;
    }
    if (inviteHash !== undefined) {
      this.signupInvites.delete(inviteHash);
    }
    const claimable =
      anonymousId !== null && this.players.get(anonymousId)?.email === null;
    const id = claimable ? anonymousId : randomUUID();
    const existing = this.players.get(id) ?? newPlayer(null);
    this.players.set(id, {
      ...existing,
      displayName: displayName ?? existing.displayName,
      email,
      passwordHash,
    });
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

  async findProfile(id: PlayerId): Promise<AccountProfile | null> {
    const player = this.players.get(id);
    if (player === undefined || player.email === null) {
      return null;
    }
    const { email, boardTheme, pieceSet, classificationMode } = player;
    return {
      ...toProfile(id, player),
      email,
      boardTheme,
      pieceSet,
      classificationMode,
    };
  }

  async updateProfile(id: PlayerId, patch: ProfilePatch): Promise<void> {
    const player = this.players.get(id);
    if (player !== undefined) {
      const defined = Object.entries(patch).filter(([, value]) => value !== undefined);
      Object.assign(player, structuredClone(Object.fromEntries(defined)));
    }
  }

  async saveAvatar(id: PlayerId, avatar: Avatar): Promise<void> {
    const player = this.players.get(id);
    if (player !== undefined) {
      // Sempre cresce, mesmo em duas trocas no mesmo milissegundo.
      const version = Math.max(Date.now(), (player.avatar?.version ?? 0) + 1);
      player.avatar = { mime: avatar.mime, data: Buffer.from(avatar.data), version };
    }
  }

  async deleteAvatar(id: PlayerId): Promise<void> {
    const player = this.players.get(id);
    if (player !== undefined) {
      player.avatar = null;
    }
  }

  async findAvatar(id: PlayerId): Promise<Avatar | null> {
    const avatar = this.players.get(id)?.avatar;
    return avatar ? { mime: avatar.mime, data: Buffer.from(avatar.data) } : null;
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

  private isImportBetween(game: GameRecord, a: PlayerId, b: PlayerId): boolean {
    const side = importedSide(game, this.players.get(a)?.importNames ?? []);
    const other = importedSide(game, this.players.get(b)?.importNames ?? []);
    return (
      game.sourcePgn !== null &&
      game.status === 'finished' &&
      side !== null &&
      other !== null &&
      side !== other
    );
  }

  /** Importada de outro jogador, entre ele e `playerId`, que este nao importou. */
  private isSharedImport(game: GameRecord, playerId: PlayerId): boolean {
    return (
      game.playerId !== playerId &&
      this.isImportBetween(game, playerId, game.playerId) &&
      ![...this.games.values()].some(
        ({ game: own }) =>
          own.playerId === playerId &&
          own.sourcePgn !== null &&
          own.whiteName === game.whiteName &&
          own.blackName === game.blackName &&
          own.initialFen === game.initialFen &&
          own.currentFen === game.currentFen,
      )
    );
  }

  async listGames(
    playerId: PlayerId,
    options: ListGamesOptions = {},
  ): Promise<GameRecord[]> {
    const offset = options.offset ?? 0;
    const { against } = options;
    // Mais recente primeiro, igual ao `order by created_at desc` da
    // implementacao Drizzle. A insercao mais nova entra antes no desempate
    // porque varias partidas criadas no mesmo milissegundo tem `createdAt`
    // identico — sem isso o duble divergiria do banco em teste rapido.
    const matching = [...this.games.values()]
      .filter(
        ({ game, analyses }) =>
          (isParticipant(game, playerId) || this.isSharedImport(game, playerId)) &&
          !(game.opponentType === 'online' && game.status === 'abandoned') &&
          (!options.finished || game.status === 'finished') &&
          (against === undefined ||
            (game.opponentType === 'online' && isParticipant(game, against)) ||
            ([playerId, against].includes(game.playerId) &&
              this.isImportBetween(game, playerId, against))) &&
          (!options.analyzed || analyses.size > 0),
      )
      .map((stored) => cloneGame(stored.game))
      .reverse()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const sliced = matching.slice(offset);
    return options.limit === undefined ? sliced : sliced.slice(0, options.limit);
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

  async findFinishedGame(
    id: GameId,
  ): Promise<{ game: GameRecord; moves: MoveRecord[] } | null> {
    const stored = this.games.get(id);
    if (stored === undefined || stored.game.status !== 'finished') {
      return null;
    }
    return {
      game: cloneGame(stored.game),
      moves: stored.moves.map((move) => ({ ...move })),
    };
  }

  async findMoves(ids: readonly GameId[]): Promise<Map<GameId, MoveRecord[]>> {
    return new Map(
      ids.flatMap((id) => {
        const moves = this.games.get(id)?.moves ?? [];
        return moves.length > 0 ? [[id, moves.map((move) => ({ ...move }))]] : [];
      }),
    );
  }

  async listRatedGames(): Promise<RatedGame[]> {
    return [...this.games.values()].flatMap(({ game, moves }) => {
      const { opponentId, playerColor } = game;
      if (
        game.opponentType !== 'online' ||
        game.status !== 'finished' ||
        opponentId === null ||
        playerColor === null
      ) {
        return [];
      }
      const bySide = { [playerColor]: game.playerId } as Record<Color, PlayerId>;
      bySide[oppositeColor(playerColor)] = opponentId;
      return [
        {
          id: game.id,
          whiteId: bySide.w,
          blackId: bySide.b,
          result: game.result,
          timeControl: game.timeControl,
          initialFen: game.initialFen,
          bothMoved: moves.length >= 2,
          endedAt: game.updatedAt,
        },
      ];
    });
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

  async findPlayers(ids: readonly PlayerId[]): Promise<Map<PlayerId, PlayerProfile>> {
    return new Map(
      ids.flatMap((id) => {
        const player = this.players.get(id);
        return player ? [[id, toProfile(id, player)] as const] : [];
      }),
    );
  }

  async findImportNameOwners(names: readonly string[]): Promise<Map<string, PlayerId>> {
    const accounts = [...this.players]
      .filter(([, player]) => player.email !== null)
      .map(([id, player]) => ({ id, importNames: player.importNames }));
    return uniqueOwners(names, accounts);
  }

  async searchPlayers(query: string, limit: number): Promise<PlayerProfile[]> {
    const wanted = query.toLowerCase();
    const nameOf = (profile: PlayerProfile) =>
      publicName(profile.displayName, profile.id).toLowerCase();
    return [...this.players]
      .map(([id, player]) => toProfile(id, player))
      .filter((profile) => profile.hasAccount && nameOf(profile).includes(wanted))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || a.id.localeCompare(b.id))
      .slice(0, limit);
  }

  async listStudyProgress(playerId: PlayerId): Promise<StudyItem[]> {
    return structuredClone(
      [...(this.study.get(playerId)?.values() ?? [])].sort((a, b) =>
        a.itemId.localeCompare(b.itemId),
      ),
    );
  }

  async recordStudyAttempt(
    playerId: PlayerId,
    itemId: string,
    solved: boolean,
  ): Promise<StudyItem> {
    const now = new Date();
    const items = this.study.get(playerId) ?? new Map<string, StudyItem>();
    this.study.set(playerId, items);
    const previous = items.get(itemId);
    const item = {
      itemId,
      attempts: (previous?.attempts ?? 0) + 1,
      solvedAt: previous?.solvedAt ?? (solved ? now : null),
      lastAttemptAt: now,
    };
    items.set(itemId, item);
    return { ...item };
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

  async findPositions(
    playerId: PlayerId,
    ids: readonly GameId[],
  ): Promise<Map<GameId, unknown>> {
    return new Map(
      ids.flatMap((id) => {
        const analyses = this.games.get(id)?.analyses;
        const entry = analyses?.get(playerId) ?? [...(analyses?.values() ?? [])][0];
        return entry ? [[id, structuredClone(entry.positions)] as const] : [];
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
