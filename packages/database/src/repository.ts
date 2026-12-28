/**
 * Interface do repositorio de partidas (ADR-014). A persistencia conhece o
 * dominio (`@bechess/game-domain`); o inverso e proibido. Duas
 * implementacoes existem: `DrizzleGameRepository` (producao) e
 * `InMemoryGameRepository` (duble de teste), com a mesma semantica
 * observavel, verificada pela suite de contrato em
 * `repository-contract.test.ts`.
 */
import type { Color, Fen } from '@bechess/chess-core';
import type {
  GameId,
  GameRecord,
  GameSeed,
  GameStateFields,
  GameStatus,
  MoveRecord,
  PlayerId,
  RatedGame,
} from '@bechess/game-domain';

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
  /** Precisao por fase de cada lado. */
  phases?: { white: PhaseAccuracy; black: PhaseAccuracy } | undefined;
  /** Erros de cada lado, por tipo. */
  mistakes?:
    | {
        white: Readonly<Record<string, number>>;
        black: Readonly<Record<string, number>>;
      }
    | undefined;
  /** Lances de cada lado por etiqueta (ADR-059); sem as neutras. */
  insights?:
    | {
        white: Readonly<Record<string, number>>;
        black: Readonly<Record<string, number>>;
      }
    | undefined;
  opening?: { eco: string; name: string } | null | undefined;
}

export interface PhaseAccuracy {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
}

/** O que outros jogadores podem ver: nunca o e-mail. */
export interface PlayerProfile {
  id: PlayerId;
  displayName: string | null;
  bio: string | null;
  importNames: string[];
  createdAt: Date;
  /** Muda a cada troca de avatar; null sem avatar. */
  avatarVersion: number | null;
  /** Falso no jogador anonimo (ADR-011). */
  hasAccount: boolean;
}

/** O perfil visto pelo proprio dono. */
export interface AccountProfile extends PlayerProfile {
  email: string;
  boardTheme: string | null;
  pieceSet: string | null;
  /** Modo em que a analise abre; null para quem nunca escolheu. */
  classificationMode: string | null;
}

export type ProfilePatch = {
  [
    K in
      | 'displayName'
      | 'bio'
      | 'importNames'
      | 'boardTheme'
      | 'pieceSet'
      | 'classificationMode'
  ]?: AccountProfile[K] | undefined;
};

export interface Avatar {
  mime: string;
  data: Buffer;
}

export interface StudyItem {
  itemId: string;
  attempts: number;
  solvedAt: Date | null;
  lastAttemptAt: Date;
}

export interface ListGamesOptions {
  limit?: number;
  offset?: number;
  /** So encerradas. */
  finished?: boolean;
  /** So partidas entre o jogador e este: online, ou importadas por um dos dois. */
  against?: PlayerId;
  /** So com alguma analise salva. */
  analyzed?: boolean;
}

/** Jogador com conta, como a API o expoe. */
export interface Account {
  id: PlayerId;
  email: string;
}

/** Contas e sessoes (ADR-039). Senha e token chegam aqui ja em hash. */
export interface AccountRepository {
  createSignupInvite(codeHash: string, expiresAt: Date): Promise<void>;

  /**
   * Cria a conta. Se `anonymousId` for de um jogador sem conta, e ele que
   * ganha a credencial (e as partidas vem junto). `null` = e-mail em uso.
   *
   * Com `inviteHash`, gasta o convite na mesma transacao: `invalid_invite` se
   * ele nao existe ou venceu; e-mail em uso nao o gasta.
   */
  registerAccount(
    email: string,
    passwordHash: string,
    anonymousId: PlayerId | null,
    displayName?: string | null,
    inviteHash?: string,
  ): Promise<Account | 'invalid_invite' | null>;

  /** Troca a senha e encerra as sessoes da conta, menos `keepTokenHash`. */
  updatePassword(
    id: PlayerId,
    passwordHash: string,
    keepTokenHash: string | null,
  ): Promise<void>;

  /** Perfil da propria conta, com os dados privados. */
  findProfile(id: PlayerId): Promise<AccountProfile | null>;

  updateProfile(id: PlayerId, patch: ProfilePatch): Promise<void>;

  saveAvatar(id: PlayerId, avatar: Avatar): Promise<void>;

  deleteAvatar(id: PlayerId): Promise<void>;

  findAccountByEmail(email: string): Promise<(Account & { passwordHash: string }) | null>;

  createSession(tokenHash: string, playerId: PlayerId, expiresAt: Date): Promise<void>;

  /** Conta dona da sessao; `null` se o token nao existe ou venceu antes de `now`. */
  findSessionAccount(tokenHash: string, now: Date): Promise<Account | null>;

  deleteSession(tokenHash: string): Promise<void>;
}

export function uniqueOwners(
  names: readonly string[],
  accounts: readonly { id: PlayerId; importNames: readonly string[] }[],
): Map<string, PlayerId> {
  return new Map(
    names.flatMap((name) => {
      const owners = accounts.filter((account) => account.importNames.includes(name));
      return owners.length === 1 ? [[name, owners[0]!.id] as const] : [];
    }),
  );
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
   *
   * Entra tambem a importada encerrada de outro jogador com um `importNames` de
   * cada um em lados opostos, a menos que este ja tenha importado a mesma.
   */
  listGames(playerId: PlayerId, options?: ListGamesOptions): Promise<GameRecord[]>;

  /**
   * Busca uma partida do criador ou do adversario: para terceiros ela se
   * comporta como inexistente (`null`).
   */
  findGame(
    playerId: PlayerId,
    id: GameId,
  ): Promise<{ game: GameRecord; moves: MoveRecord[] } | null>;

  /**
   * Leitura publica (ADR-052): qualquer partida, mas so se encerrada. Nunca
   * serve de base para escrita; para isso e `findGame`.
   */
  findFinishedGame(id: GameId): Promise<{ game: GameRecord; moves: MoveRecord[] } | null>;

  /** Lances de varias partidas, numa consulta. O acesso se confere antes. */
  findMoves(ids: readonly GameId[]): Promise<Map<GameId, MoveRecord[]>>;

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

  /** Perfil publico de cada jogador conhecido. */
  findPlayers(ids: readonly PlayerId[]): Promise<Map<PlayerId, PlayerProfile>>;

  /** Contas cujo nome publico contem `query`, sem diferenciar maiusculas. */
  searchPlayers(query: string, limit: number): Promise<PlayerProfile[]>;

  findAvatar(id: PlayerId): Promise<Avatar | null>;

  /** A conta que declarou cada nome em `importNames`; nome de duas fica de fora. */
  findImportNameOwners(names: readonly string[]): Promise<Map<string, PlayerId>>;

  /** Partidas online encerradas, com so o que o rating precisa. */
  listRatedGames(): Promise<RatedGame[]>;

  listStudyProgress(playerId: PlayerId): Promise<StudyItem[]>;

  /** Soma uma tentativa, atomicamente, e marca o primeiro acerto. */
  recordStudyAttempt(
    playerId: PlayerId,
    itemId: string,
    solved: boolean,
  ): Promise<StudyItem>;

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

  /** Posicoes analisadas por partida: as de `playerId` ou, sem elas, as do outro. */
  findPositions(
    playerId: PlayerId,
    ids: readonly GameId[],
  ): Promise<Map<GameId, unknown>>;

  /** Analises da partida. O acesso se confere antes. */
  findAnalyses(id: GameId): Promise<StoredAnalysis[]>;

  /**
   * Remove a partida e os lances, a pedido de um participante. Partida online
   * so sai esperando adversario ou abortada. `false` = nada foi apagado.
   */
  deleteGame(playerId: PlayerId, id: GameId): Promise<boolean>;
}
