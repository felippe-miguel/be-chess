/**
 * Interface do repositorio de partidas (ADR-014). A persistencia conhece o
 * dominio (`@chesslab/game-domain`); o inverso e proibido. Duas
 * implementacoes existem: `DrizzleGameRepository` (producao) e
 * `InMemoryGameRepository` (duble de teste), com a mesma semantica
 * observavel, verificada pela suite de contrato em
 * `repository-contract.test.ts`.
 */
import type {
  GameId,
  GameRecord,
  GameSeed,
  GameStateFields,
  MoveRecord,
  PlayerId,
} from '@chesslab/game-domain';

/**
 * Resultado de `appendMove`. A violacao da unique `(game_id, ply)` e um
 * resultado esperado, nao uma excecao: `ply_conflict` cobre tanto uma
 * requisicao concorrente quanto um client desatualizado tentando reaplicar um
 * ply ja existente.
 */
export type AppendMoveResult =
  { ok: true; move: MoveRecord } | { ok: false; reason: 'ply_conflict' };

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
   * Lista as partidas de um jogador, da mais recente para a mais antiga (e a
   * ordem que a tela de historico mostra). Nunca devolve partidas de outro
   * jogador.
   */
  listGames(
    playerId: PlayerId,
    options?: { limit?: number; offset?: number },
  ): Promise<GameRecord[]>;

  /**
   * Busca uma partida, escopada por `playerId`: uma partida de outro jogador
   * se comporta como inexistente (`null`).
   */
  findGame(
    playerId: PlayerId,
    id: GameId,
  ): Promise<{ game: GameRecord; moves: MoveRecord[] } | null>;

  /**
   * Insere o lance e atualiza o estado corrente da partida numa unica
   * transacao: nunca uma coisa sem a outra.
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
   * Atualiza apenas os campos de estado da partida, sem tocar nos lances.
   * E o caminho do encerramento por tempo (ADR-017), em que nenhum lance novo
   * e registrado, mas status, resultado e relogio mudam.
   */
  updateState(id: GameId, state: GameStateFields): Promise<void>;

  /** Grava a analise da partida, substituindo a anterior (ADR-044). */
  saveAnalysis(
    id: GameId,
    positions: unknown,
    accuracy: AnalysisAccuracy | null,
  ): Promise<void>;

  /** Precisao das partidas de `ids` com analise completa; as demais ficam fora. */
  findAccuracies(ids: readonly GameId[]): Promise<Map<GameId, AnalysisAccuracy>>;

  /** Analise gravada, ou `null`. O dono se confere antes, com `findGame`. */
  findAnalysis(id: GameId): Promise<unknown>;

  /**
   * Remove a partida e todos os seus lances. Escopado por `playerId`, igual
   * a `findGame`: uma partida de outro jogador se comporta como inexistente
   * e devolve `false` — nunca apaga. `false` tambem para id desconhecido,
   * o que torna a operacao idempotente.
   */
  deleteGame(playerId: PlayerId, id: GameId): Promise<boolean>;
}
