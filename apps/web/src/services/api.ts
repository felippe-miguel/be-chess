/**
 * Cliente HTTP tipado para a API de partidas. Espelha o contrato real de
 * `apps/api/src/routes/games.ts` — DTOs, codigos de erro e status HTTP vem
 * de lá, nao foram inventados aqui.
 *
 * `fetchImpl` e injetavel (default `globalThis.fetch`) para que este modulo
 * seja testavel em Node puro, sem servidor de verdade.
 */
import type { PositionAnalysis } from '../features/review/reviewModel.js';
import { readLegacyPlayerId } from './playerId.js';

export type OpponentType = 'human' | 'engine' | 'online';
export type PlayerColor = 'w' | 'b';
export type GameStatus = 'waiting' | 'in_progress' | 'finished' | 'abandoned';

export interface EngineMetadataDto {
  name: string;
  elo: number | null;
  level: string;
}

/** Resultado da partida em notacao PGN, como o servidor o persiste. */
export type GameOutcomeDto = '1-0' | '0-1' | '1/2-1/2';

/**
 * Razao de fim de partida. `timeout` nao e uma regra de xadrez: vem da
 * autoridade do servidor sobre o relogio (ADR-017).
 */
export type GameEndReasonDto =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient_material'
  | 'threefold_repetition'
  | 'fifty_move_rule'
  | 'timeout'
  | 'resignation'
  | 'agreement'
  | 'abandonment';

/** Controle de tempo de uma partida: tempo inicial e incremento por lance, em ms. */
export interface TimeControlDto {
  initialMs: number;
  incrementMs: number;
}

/** Snapshot do relogio — o servidor e a autoridade; o cliente so interpola para exibir. */
export interface ClockDto {
  whiteMs: number;
  blackMs: number;
  /** Cor cujo relogio esta correndo; null = parado. */
  running: PlayerColor | null;
  /** ISO 8601, ou null quando parado. */
  runningSince: string | null;
}

export interface AccuracyDto {
  white: number;
  black: number;
  /** Lances por classificacao; falta em analise salva antes disso. */
  counts?: {
    white: Readonly<Record<string, number>>;
    black: Readonly<Record<string, number>>;
  };
  /** Precisao por fase; falta em analise antiga. */
  phases?: { white: PhaseAccuracy; black: PhaseAccuracy };
  /** Erros por tipo de motivo (`mistakeKinds.ts`). */
  mistakes?: {
    white: Readonly<Record<string, number>>;
    black: Readonly<Record<string, number>>;
  };
  /** Lances por etiqueta (`insights.ts`), sem as neutras; falta em analise antiga. */
  insights?: {
    white: Readonly<Record<string, number>>;
    black: Readonly<Record<string, number>>;
  };
  opening?: { eco: string; name: string } | null;
}

export interface PhaseAccuracy {
  opening: number | null;
  middlegame: number | null;
  endgame: number | null;
}

/** Jogador visto por outro: so o id e o nome publico, nunca o e-mail. */
export interface PublicPlayerDto {
  id: string;
  name: string;
}

/** Jogador de uma partida online, com a foto. */
export interface GamePlayerDto extends PublicPlayerDto {
  avatarUrl: string | null;
}

export type Speed = 'bullet' | 'blitz' | 'rapid';

export interface RatingDto {
  rating: number;
  games: number;
}

export interface PlayerDto {
  id: string;
  name: string;
  bio: string | null;
  avatarUrl: string | null;
  importNames: string[];
  createdAt: string;
  ratings: Record<Speed, RatingDto | null>;
}

export interface RatingPointDto {
  gameId: string;
  speed: Speed;
  rating: number;
  delta: number;
  at: string;
}

export interface PlayerDetailsDto {
  player: PlayerDto;
  ratingHistory: RatingPointDto[];
}

export interface RankingRowDto {
  player: { id: string; name: string; avatarUrl: string | null };
  rating: number;
  games: number;
}

export interface TrainingGameDto {
  game: GameDto;
  moves: MoveDto[];
  positions: PositionAnalysis[];
}

export interface StudyItemDto {
  itemId: string;
  attempts: number;
  solvedAt: string | null;
  lastAttemptAt: string;
}

export interface InviteDto {
  gameId: string;
  inviter: PublicPlayerDto;
  inviteeColor: PlayerColor;
  timeControl: TimeControlDto | null;
}

export interface PlayerAnalysisDto {
  player: PublicPlayerDto;
  positions: PositionAnalysis[];
  accuracy: AccuracyDto | null;
  updatedAt: string;
}

export type DrawAction = 'offer' | 'accept' | 'decline';

export interface GameDto {
  /** So vem na listagem, e so para analise que cobre a partida toda. */
  accuracy?: AccuracyDto | null;
  id: string;
  playerId: string;
  opponentType: OpponentType;
  playerColor: PlayerColor | null;
  engine: EngineMetadataDto | null;
  /** Nomes do cabecalho do PGN importado; null em partida jogada aqui. */
  whiteName: string | null;
  blackName: string | null;
  whiteElo: number | null;
  blackElo: number | null;
  sourcePgn: string | null;
  initialFen: string;
  currentFen: string;
  status: GameStatus;
  result: GameOutcomeDto | null;
  /** Null com a partida terminada: resultado declarado no PGN importado. */
  resultReason: GameEndReasonDto | null;
  /** null = partida sem relogio. */
  timeControl: TimeControlDto | null;
  /** null = partida sem relogio. */
  clock: ClockDto | null;
  /** Em partida online, e na importada entre duas contas. */
  whitePlayer: GamePlayerDto | null;
  blackPlayer: GamePlayerDto | null;
  /** `spectator`: partida encerrada de outros, so leitura. */
  viewerRole: 'participant' | 'spectator';
  /** So para o criador, enquanto o convite nao foi aceito. */
  inviteCode: string | null;
  drawOfferedBy: PlayerColor | null;
  rematchGameId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MoveDto {
  ply: number;
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  /** Tempo restante do lado que jogou, apos o lance; null = partida sem relogio. */
  clockRemainingMs: number | null;
}

export interface GameWithMoves {
  game: GameDto;
  moves: MoveDto[];
  /** Instante do servidor no momento da resposta — calibra o offset local/servidor. */
  serverNow: string;
}

/** Corpo de `POST /games` (e a parte compartilhada de `POST /games/import`). */
export interface CreateGameBody {
  opponentType: OpponentType;
  playerColor?: PlayerColor | null;
  engine?: EngineMetadataDto | null;
  initialFen?: string;
  /** Omitido ou null = partida sem relogio (default). */
  timeControl?: TimeControlDto | null;
}

export interface ImportPgnBody {
  pgn: string;
}

/** Erro de API: `code`/`message` vem do envelope `{ error: { code, message } }`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface AccountDto {
  id: string;
  email: string;
  /** Nome publico: `displayName` ou "Jogador xxxx". */
  name: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  importNames: string[];
  boardTheme: string | null;
  pieceSet: string | null;
  classificationMode: string | null;
}

export interface ProfilePatch {
  displayName?: string;
  bio?: string;
  importNames?: string[];
  boardTheme?: string;
  pieceSet?: string;
  classificationMode?: string;
}

export type AvatarMime = 'image/webp' | 'image/jpeg' | 'image/png';

export interface Credentials {
  email: string;
  password: string;
}

export type RegistrationMode = 'open' | 'invite';

export interface ApiClient {
  /** Qualquer falha vale como `open`: o servidor continua sendo quem barra. */
  registrationMode(): Promise<RegistrationMode>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  /** Conta da sessao corrente; `null` quando nao ha sessao (401). */
  me(): Promise<AccountDto | null>;
  register(
    credentials: Credentials & { displayName?: string; inviteCode?: string },
  ): Promise<AccountDto>;
  login(credentials: Credentials): Promise<AccountDto>;
  logout(): Promise<void>;
  createGame(input: CreateGameBody): Promise<GameWithMoves>;
  listGames(options?: { limit?: number; offset?: number }): Promise<GameDto[]>;
  /** `null` quando a partida nao existe (404) — ausencia nao e erro. */
  findGame(id: string): Promise<GameWithMoves | null>;
  appendMove(
    id: string,
    body: { uci: string; expectedPly: number },
  ): Promise<{ move: MoveDto; game: GameDto; serverNow: string }>;
  truncateMoves(id: string, fromPly: number): Promise<GameWithMoves>;
  importPgn(body: ImportPgnBody): Promise<GameWithMoves>;
  exportPgn(id: string): Promise<string>;
  /** Analises gravadas, a de quem pede primeiro; vazia se ninguem analisou. */
  findAnalysis(id: string): Promise<PlayerAnalysisDto[]>;
  saveAnalysis(
    id: string,
    positions: readonly PositionAnalysis[],
    accuracy: AccuracyDto | null,
  ): Promise<void>;
  /**
   * Exclui a partida (e seus lances) no servidor. Resolve tambem no 404:
   * "ja nao existe" e o estado desejado, mesmo motivo pelo qual `findGame`
   * trata 404 como ausencia e nao como erro.
   */
  deleteGame(id: string): Promise<void>;
  /**
   * Reivindica o fim da partida por tempo. Retorna o estado atualizado
   * quando a bandeira realmente caiu (confirmado pelo servidor), ou `null`
   * quando o servidor discorda (`409 NO_FLAG_FALL`) — nesse caso nao e erro
   * de usuario, apenas drift entre os relogios; quem chama deve reconciliar
   * com a proxima leitura em vez de tratar como falha.
   */
  claimTimeout(id: string): Promise<GameWithMoves | null>;
  resign(id: string): Promise<GameWithMoves>;
  /** `null` quando o convite nao existe mais (404). */
  findInvite(code: string): Promise<InviteDto | null>;
  acceptInvite(code: string): Promise<GameWithMoves>;
  draw(id: string, action: DrawAction): Promise<GameWithMoves>;
  abort(id: string): Promise<GameWithMoves>;
  claimAbandonment(id: string): Promise<GameWithMoves>;
  /** Pede a revanche, ou aceita a que o outro pediu; devolve a partida nova. */
  rematch(id: string): Promise<GameWithMoves>;
  updateProfile(patch: ProfilePatch): Promise<AccountDto>;
  setAvatar(mime: AvatarMime, dataBase64: string): Promise<AccountDto>;
  removeAvatar(): Promise<AccountDto>;
  searchPlayers(q: string, limit?: number): Promise<PlayerDto[]>;
  /** `null` quando o jogador nao existe (404). */
  findPlayer(id: string): Promise<PlayerDetailsDto | null>;
  /** Partidas encerradas, do ponto de vista daquele jogador. */
  listPlayerGames(
    id: string,
    options?: { limit?: number; offset?: number },
  ): Promise<GameDto[]>;
  /** Partidas online entre os dois, do ponto de vista de `id`. */
  listVersus(id: string, otherId: string): Promise<GameDto[]>;
  ranking(speed: Speed): Promise<RankingRowDto[]>;
  listTrainingGames(options?: {
    limit?: number;
    offset?: number;
  }): Promise<TrainingGameDto[]>;
  listStudyItems(): Promise<StudyItemDto[]>;
  recordStudyAttempt(itemId: string, solved: boolean): Promise<StudyItemDto>;
}

export interface CreateApiClientOptions {
  /** @default '/api/v1' */
  baseUrl?: string;
  /**
   * Id anonimo de antes das contas, enviado so no registro (ADR-039).
   * @default readLegacyPlayerId()
   */
  legacyPlayerId?: string | null;
  /** @default globalThis.fetch — e o que torna isto testavel em Node */
  fetchImpl?: typeof fetch;
}

/** Formato esperado do corpo de erro; qualquer outro formato cai no fallback. */
interface ErrorEnvelope {
  error: { code: string; message: string };
}

function pageQuery(options: { limit?: number; offset?: number } = {}): string {
  const params = new URLSearchParams();
  if (options.limit !== undefined) {
    params.set('limit', String(options.limit));
  }
  if (options.offset !== undefined) {
    params.set('offset', String(options.offset));
  }
  const query = params.toString();
  return query.length > 0 ? `?${query}` : '';
}

function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = (value as { error?: unknown }).error;
  if (typeof candidate !== 'object' || candidate === null) {
    return false;
  }
  const { code, message } = candidate as { code?: unknown; message?: unknown };
  return typeof code === 'string' && typeof message === 'string';
}

export function createApiClient(options: CreateApiClientOptions = {}): ApiClient {
  const baseUrl = options.baseUrl ?? '/api/v1';
  const legacyPlayerId =
    options.legacyPlayerId === undefined ? readLegacyPlayerId() : options.legacyPlayerId;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  async function request<T>(
    path: string,
    init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<T> {
    // A sessao vai no cookie, que o navegador anexa sozinho (mesma origem).
    const headers: Record<string, string> = { ...init.headers };
    const requestInit: RequestInit = {
      method: init.method ?? 'GET',
      headers,
    };
    if (init.body !== undefined) {
      headers['content-type'] = 'application/json';
      requestInit.body = JSON.stringify(init.body);
    }

    const response = await fetchImpl(`${baseUrl}${path}`, requestInit);

    if (!response.ok) {
      let parsedBody: unknown = null;
      try {
        parsedBody = await response.json();
      } catch {
        // Corpo nao-JSON ou vazio: cai no fallback abaixo.
      }
      if (isErrorEnvelope(parsedBody)) {
        throw new ApiError(
          response.status,
          parsedBody.error.code,
          parsedBody.error.message,
        );
      }
      throw new ApiError(
        response.status,
        'UNKNOWN_ERROR',
        `Erro inesperado da API (status ${response.status}).`,
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  return {
    async me(): Promise<AccountDto | null> {
      try {
        const { account } = await request<{ account: AccountDto }>('/auth/me');
        return account;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          return null;
        }
        throw error;
      }
    },

    async registrationMode() {
      try {
        const config = await request<{ registration: string }>('/auth/config');
        return config.registration === 'invite' ? 'invite' : 'open';
      } catch {
        return 'open';
      }
    },

    async changePassword(currentPassword, newPassword) {
      await request<void>('/auth/password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
    },

    async register(credentials): Promise<AccountDto> {
      const { account } = await request<{ account: AccountDto }>('/auth/register', {
        method: 'POST',
        body: credentials,
        ...(legacyPlayerId === null
          ? {}
          : { headers: { 'x-player-id': legacyPlayerId } }),
      });
      return account;
    },

    async login(credentials: Credentials): Promise<AccountDto> {
      const { account } = await request<{ account: AccountDto }>('/auth/login', {
        method: 'POST',
        body: credentials,
      });
      return account;
    },

    async logout(): Promise<void> {
      await request<void>('/auth/logout', { method: 'POST' });
    },

    async createGame(input: CreateGameBody): Promise<GameWithMoves> {
      return request<GameWithMoves>('/games', { method: 'POST', body: input });
    },

    async listGames(listOptions): Promise<GameDto[]> {
      const { games } = await request<{ games: GameDto[] }>(
        `/games${pageQuery(listOptions)}`,
      );
      return games;
    },

    async findGame(id: string): Promise<GameWithMoves | null> {
      try {
        return await request<GameWithMoves>(`/games/${id}`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },

    async appendMove(
      id: string,
      body: { uci: string; expectedPly: number },
    ): Promise<{ move: MoveDto; game: GameDto; serverNow: string }> {
      return request(`/games/${id}/moves`, { method: 'POST', body });
    },

    async truncateMoves(id: string, fromPly: number): Promise<GameWithMoves> {
      return request<GameWithMoves>(`/games/${id}/moves?fromPly=${fromPly}`, {
        method: 'DELETE',
      });
    },

    async importPgn(body: ImportPgnBody): Promise<GameWithMoves> {
      return request<GameWithMoves>('/games/import', { method: 'POST', body });
    },

    async exportPgn(id: string): Promise<string> {
      const { pgn } = await request<{ pgn: string }>(`/games/${id}/pgn`);
      return pgn;
    },

    async findAnalysis(id: string): Promise<PlayerAnalysisDto[]> {
      const { analyses } = await request<{ analyses: PlayerAnalysisDto[] }>(
        `/games/${id}/analysis`,
      );
      return analyses;
    },

    async saveAnalysis(
      id: string,
      positions: readonly PositionAnalysis[],
      accuracy: AccuracyDto | null,
    ): Promise<void> {
      await request<void>(`/games/${id}/analysis`, {
        method: 'PUT',
        body: { positions, accuracy },
      });
    },

    async deleteGame(id: string): Promise<void> {
      try {
        await request<void>(`/games/${id}`, { method: 'DELETE' });
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return;
        }
        throw error;
      }
    },

    resign(id: string): Promise<GameWithMoves> {
      return request<GameWithMoves>(`/games/${id}/resign`, { method: 'POST' });
    },

    async findInvite(code: string): Promise<InviteDto | null> {
      try {
        return await request<InviteDto>(`/invites/${encodeURIComponent(code)}`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },

    acceptInvite(code: string): Promise<GameWithMoves> {
      return request(`/invites/${encodeURIComponent(code)}/accept`, { method: 'POST' });
    },

    draw(id: string, action: DrawAction): Promise<GameWithMoves> {
      return request(`/games/${id}/draw`, { method: 'POST', body: { action } });
    },

    abort(id: string): Promise<GameWithMoves> {
      return request(`/games/${id}/abort`, { method: 'POST' });
    },

    claimAbandonment(id: string): Promise<GameWithMoves> {
      return request(`/games/${id}/claim-abandonment`, { method: 'POST' });
    },

    rematch(id: string): Promise<GameWithMoves> {
      return request(`/games/${id}/rematch`, { method: 'POST' });
    },

    async updateProfile(patch) {
      const { account } = await request<{ account: AccountDto }>('/me', {
        method: 'PATCH',
        body: patch,
      });
      return account;
    },

    async setAvatar(mime, dataBase64) {
      const { account } = await request<{ account: AccountDto }>('/me/avatar', {
        method: 'PUT',
        body: { mime, dataBase64 },
      });
      return account;
    },

    async removeAvatar() {
      const { account } = await request<{ account: AccountDto }>('/me/avatar', {
        method: 'DELETE',
      });
      return account;
    },

    async searchPlayers(q, limit) {
      const params = new URLSearchParams({ q });
      if (limit !== undefined) {
        params.set('limit', String(limit));
      }
      const { players } = await request<{ players: PlayerDto[] }>(
        `/players?${params.toString()}`,
      );
      return players;
    },

    async findPlayer(id) {
      try {
        return await request<PlayerDetailsDto>(`/players/${encodeURIComponent(id)}`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },

    async listPlayerGames(id, options) {
      const { games } = await request<{ games: GameDto[] }>(
        `/players/${encodeURIComponent(id)}/games${pageQuery(options)}`,
      );
      return games;
    },

    async listVersus(id, otherId) {
      const { games } = await request<{ games: GameDto[] }>(
        `/players/${encodeURIComponent(id)}/versus/${encodeURIComponent(otherId)}`,
      );
      return games;
    },

    async ranking(speed) {
      const { ranking } = await request<{ ranking: RankingRowDto[] }>(
        `/ranking?speed=${speed}`,
      );
      return ranking;
    },

    async listTrainingGames(options) {
      const { games } = await request<{ games: TrainingGameDto[] }>(
        `/me/training-games${pageQuery(options)}`,
      );
      return games;
    },

    async listStudyItems() {
      const { items } = await request<{ items: StudyItemDto[] }>('/me/study');
      return items;
    },

    async recordStudyAttempt(itemId, solved) {
      const { item } = await request<{ item: StudyItemDto }>('/me/study', {
        method: 'POST',
        body: { itemId, solved },
      });
      return item;
    },

    async claimTimeout(id: string): Promise<GameWithMoves | null> {
      try {
        return await request<GameWithMoves>(`/games/${id}/timeout`, { method: 'POST' });
      } catch (error) {
        if (error instanceof ApiError && error.code === 'NO_FLAG_FALL') {
          return null;
        }
        throw error;
      }
    },
  };
}
