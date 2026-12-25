/**
 * Tipos de entidade do dominio da aplicacao (ADR-007).
 *
 * `chess-core` conhece regras; aqui vivem as entidades que a aplicacao
 * persiste e manipula: partidas, lances salvos e o metadado de engine. Este
 * arquivo nao pode importar nada alem de `@chesslab/chess-core`.
 */
import type {
  Color,
  Fen,
  GameOutcome,
  GameOverReason,
  San,
  Uci,
} from '@chesslab/chess-core';

import type { ClockState, TimeControl } from './clock.js';

/**
 * Razao de fim de partida, incluindo queda de bandeira. `timeout` nasce aqui
 * (nao no `chess-core`) porque fim por tempo nao e uma regra de xadrez: e
 * decisao da camada de aplicacao, que e a autoridade sobre o relogio.
 */
export type GameEndReason =
  GameOverReason | 'timeout' | 'resignation' | 'agreement' | 'abandonment';

/** Identificador de jogador, um UUID gerado no cliente (ADR-011). */
export type PlayerId = string;

/** Identificador de partida. */
export type GameId = string;

/** Contra quem a partida e jogada. */
export type OpponentType = 'human' | 'engine' | 'online';

/** Estado do ciclo de vida da partida. */
export type GameStatus = 'waiting' | 'in_progress' | 'finished' | 'abandoned';

/** Metadado da engine adversaria (ADR-013). `elo` e null no nivel sem limite de forca. */
export interface EngineMetadata {
  name: string;
  elo: number | null;
  level: string;
}

/** Partida como a aplicacao a conhece. Dados, nao comportamento. */
export interface GameRecord {
  id: GameId;
  /** Quem criou a partida. */
  playerId: PlayerId;
  opponentType: OpponentType;
  /** Cor do criador; o adversario online tem a outra. */
  playerColor: Color | null;
  /** Quem aceitou o convite; null fora do online ou antes do aceite. */
  opponentId: PlayerId | null;
  inviteCode: string | null;
  drawOfferedBy: Color | null;
  rematchGameId: GameId | null;
  engine: EngineMetadata | null;
  /** Nomes do cabecalho do PGN; null em partida jogada aqui. */
  whiteName: string | null;
  blackName: string | null;
  whiteElo: number | null;
  blackElo: number | null;
  /** PGN importado, como veio; null em partida jogada aqui. */
  sourcePgn: string | null;
  initialFen: Fen;
  currentFen: Fen;
  status: GameStatus;
  result: GameOutcome | null;
  /**
   * Null com a partida terminada quando o resultado veio so do cabecalho do PGN
   * importado: abandono, acordo ou tempo, que a posicao nao mostra.
   */
  resultReason: GameEndReason | null;
  timeControl: TimeControl | null;
  /**
   * Estado do relogio (ADR-017). Null em partida sem controle de tempo. Fica
   * no `GameRecord`, e nao so no `GameStateFields`, porque `appendMove` e
   * `claimTimeout` precisam do relogio corrente para decidir sobre a bandeira
   * antes de produzir o estado novo.
   */
  clock: ClockState | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Um lance persistido. `ply` comeca em 1, como `AppliedMove.ply` do chess-core. */
export interface MoveRecord {
  ply: number;
  uci: Uci;
  san: San;
  fenBefore: Fen;
  fenAfter: Fen;
  /**
   * Tempo que sobrou para quem fez esse lance, ja com o incremento somado.
   * Null em partida sem relogio.
   */
  clockRemainingMs: number | null;
}

/** Campos derivados do estado corrente da partida, recalculados a cada mutacao. */
export interface GameStateFields {
  currentFen: Fen;
  status: GameStatus;
  result: GameOutcome | null;
  resultReason: GameEndReason | null;
  clock: ClockState | null;
}

/** O que o dominio entrega para a persistencia criar uma partida. */
export interface GameSeed extends GameStateFields {
  opponentType: OpponentType;
  playerColor: Color | null;
  engine: EngineMetadata | null;
  whiteName: string | null;
  blackName: string | null;
  whiteElo: number | null;
  blackElo: number | null;
  /** PGN importado, como veio; null em partida jogada aqui. */
  sourcePgn: string | null;
  initialFen: Fen;
  timeControl: TimeControl | null;
  /** So em partida online, gerado por quem persiste. */
  inviteCode?: string | null;
}

/** Entrada do usuario para iniciar uma partida nova. */
export interface CreateGameInput {
  opponentType: OpponentType;
  playerColor?: Color | null;
  engine?: EngineMetadata | null;
  initialFen?: Fen;
  timeControl?: TimeControl | null;
}
