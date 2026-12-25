/**
 * Interface do repositorio de partidas (ADR-014). A persistencia conhece o
 * dominio (`@chesslab/game-domain`); o inverso e proibido. Duas
 * implementacoes existem: `DrizzleGameRepository` (producao) e
 * `InMemoryGameRepository` (duble de teste), com a mesma semantica
 * observavel, verificada pela suite de contrato em
 * `repository-contract.test.ts`.
 */
import type { Color, Fen } from '@chesslab/chess-core';
import type {
  GameId,
  GameRecord,
  GameSeed,
  GameStateFields,
  GameStatus,
  MoveRecord,
  PlayerId,
} from '@chesslab/game-domain';

/**
 * Resultado de `appendMove`. Conflito e resultado esperado, nao excecao:
 * `ply_conflict` e o ply ja gravado; `stale` e a partida ter terminado ou
 * mudado de posicao desde que foi lida.
 */
export type AppendMoveResult =
  { ok: true; move: MoveRecord } | { ok: false; reason: 'ply_conflict' | 'stale' };

/** Analise gravada por um dos jogadores. */
export interface StoredAnalysis {
  playerId: PlayerId;
  positions: unknown;
  accuracy: AnalysisAccuracy | null;
  updatedAt: Date;
}

/** Resumo de cada lado numa analise completa, calculado no front. */
export interface AnalysisAccuracy {
  white: number;
  black: number;
  /** Lances por classificacao. */
  counts?:
    | {
        white: Readonly<Record<string, number>>;
        black: Readonly<Record<string, number>>;
      }
    | undefined;
}

/** Jogador com conta, como a API o expoe. */
export interface Account {
  id: PlayerId;
  email: string;
}

/** Contas e sessoes (ADR-039). Senha e token chegam aqui ja em hash. */
export interface AccountRepository {
  /**
   * Cria a conta. Se `anonymousId` for de um jogador sem conta, e ele que
   * ganha a credencial (e as partidas vem junto). `null` = e-mail em uso.
   */
  registerAccount(
    email: string,
    passwordHash: string,
    anonymousId: PlayerId | null,
  ): Promise<Account | null>;

  findAccountByEmail(email: string): Promise<(Account & { passwordHash: string }) | null>;

  createSession(tokenHash: string, playerId: PlayerId, expiresAt: Date): Promise<void>;

  /** Conta dona da sessao; `null` se o token nao existe ou venceu antes de `now`. */
  findSessionAccount(tokenHash: string, now: Date): Promise<Account | null>;

  deleteSession(tokenHash: string): Promise<void>;
}

export interface GameRepository {
  /** Jogador anonimo (ADR-011), que hoje so existe no historico: nao sobrescreve um existente. */
  upsertPlayer(id: PlayerId, displayName?: string | null): Promise<void>;

  /** Cria uma partida nova a partir de um `GameSeed` ja validado pelo dominio. */
  createGame(playerId: PlayerId, seed: GameSeed): Promise<GameRecord>;

  /** Cria uma partida e todos os seus lances numa unica transacao (importacao de PGN). */
  importGame(
    playerId: PlayerId,
    seed: GameSeed,
    moves: readonly MoveRecord[],
  ): Promise<{ game: GameRecord; moves: MoveRecord[] }>;

  /**
   * Lista as partidas que o jogador criou ou aceitou, da mais recente para a
   * mais antiga. Online abortada fica de fora.
   */
  listGames(
    playerId: PlayerId,
    options?: { limit?: number; offset?: number },
  ): Promise<GameRecord[]>;

  /**
   * Busca uma partida do criador ou do adversario: para terceiros ela se
   * comporta como inexistente (`null`).
   */
  findGame(
    playerId: PlayerId,
    id: GameId,
  ): Promise<{ game: GameRecord; moves: MoveRecord[] } | null>;

  /**
   * Insere o lance e atualiza o estado da partida numa unica transacao, so se
   * ela ainda estiver em andamento na posicao `move.fenBefore`. O lance do
   * adversario de quem ofereceu empate limpa a oferta.
   */
  appendMove(
    id: GameId,
    move: MoveRecord,
    state: GameStateFields,
  ): Promise<AppendMoveResult>;

  /**
   * Remove os lances a partir de `fromPly` (inclusive) e atualiza o estado da
   * partida, tambem numa transacao.
   */
  truncateMoves(id: GameId, fromPly: number, state: GameStateFields): Promise<void>;

  /**
   * Atualiza o estado sem tocar nos lances, so se status e posicao ainda forem
   * os lidos. `false` = a partida mudou no meio do caminho.
   */
  updateState(
    id: GameId,
    state: GameStateFields,
    expected: { status: GameStatus; currentFen: Fen },
  ): Promise<boolean>;

  /**
   * Troca a oferta de empate, se a partida segue em andamento na mesma posicao
   * e com a oferta lida. Nao mexe em `updatedAt`.
   */
  setDrawOffer(
    id: GameId,
    expected: { currentFen: Fen; drawOfferedBy: Color | null },
    drawOfferedBy: Color | null,
  ): Promise<boolean>;

  /** Partida do codigo de convite, sem escopo de jogador: a rota decide o acesso. */
  findInvite(code: string): Promise<GameRecord | null>;

  /** Entra numa partida que ainda espera adversario. `false` = nao espera mais. */
  acceptInvite(id: GameId, opponentId: PlayerId): Promise<boolean>;

  /**
   * Cria a revanche e a liga a partida anterior, atomicamente. `null` se a
   * anterior ja tem uma. Encerrar a revanche como `abandoned` desfaz a ligacao.
   */
  createRematch(
    previousId: GameId,
    playerId: PlayerId,
    seed: GameSeed,
  ): Promise<GameRecord | null>;

  /** `displayName` de cada jogador conhecido. */
  findPlayerNames(ids: readonly PlayerId[]): Promise<Map<PlayerId, string | null>>;

  /** Grava a analise do jogador, substituindo a anterior dele (ADR-052). */
  saveAnalysis(
    id: GameId,
    playerId: PlayerId,
    positions: unknown,
    accuracy: AnalysisAccuracy | null,
  ): Promise<void>;

  /**
   * Precisao das partidas de `ids` com analise completa: a de `playerId` ou,
   * sem ela, a do outro.
   */
  findAccuracies(
    playerId: PlayerId,
    ids: readonly GameId[],
  ): Promise<Map<GameId, AnalysisAccuracy>>;

  /** Analises da partida. O acesso se confere antes, com `findGame`. */
  findAnalyses(id: GameId): Promise<StoredAnalysis[]>;

  /**
   * Remove a partida e os lances, a pedido de um participante. Partida online
   * so sai esperando adversario ou abortada. `false` = nada foi apagado.
   */
  deleteGame(playerId: PlayerId, id: GameId): Promise<boolean>;
}
