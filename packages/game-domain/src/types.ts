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

/** Identificador de jogador, um UUID gerado no cliente (ADR-011). */
export type PlayerId = string;

/** Identificador de partida. */
export type GameId = string;

/** Contra quem a partida e jogada. */
export type OpponentType = 'human' | 'engine';

/** Estado do ciclo de vida da partida. */
export type GameStatus = 'in_progress' | 'finished' | 'abandoned';

/** Metadado da engine adversaria (ADR-013). `elo` e null no nivel sem limite de forca. */
export interface EngineMetadata {
  name: string;
  elo: number | null;
  level: string;
}

/** Partida como a aplicacao a conhece. Dados, nao comportamento. */
export interface GameRecord {
  id: GameId;
  playerId: PlayerId;
  opponentType: OpponentType;
  playerColor: Color | null;
  engine: EngineMetadata | null;
  initialFen: Fen;
  currentFen: Fen;
  status: GameStatus;
  result: GameOutcome | null;
  resultReason: GameOverReason | null;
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
}

/** Campos derivados do estado corrente da partida, recalculados a cada mutacao. */
export interface GameStateFields {
  currentFen: Fen;
  status: GameStatus;
  result: GameOutcome | null;
  resultReason: GameOverReason | null;
}

/** O que o dominio entrega para a persistencia criar uma partida. */
export interface GameSeed extends GameStateFields {
  opponentType: OpponentType;
  playerColor: Color | null;
  engine: EngineMetadata | null;
  initialFen: Fen;
}

/** Entrada do usuario para iniciar uma partida nova. */
export interface CreateGameInput {
  opponentType: OpponentType;
  playerColor?: Color | null;
  engine?: EngineMetadata | null;
  initialFen?: Fen;
}
