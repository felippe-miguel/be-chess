/**
 * Funcoes puras do dominio de partidas (ADR-007, ADR-012, ADR-013).
 *
 * Nenhuma funcao aqui lanca excecao por entrada invalida: o resultado e
 * sempre um `DomainResult`. `rules` e injetado por ultimo, com `chessRules`
 * como default, para que os testes possam usar um duble quando precisarem.
 */
import {
  chessRules,
  parseUci,
  STARTING_FEN,
  type ChessGame,
  type ChessRules,
  type Color,
  type Fen,
  type MoveInput,
  type Uci,
} from '@chesslab/chess-core';

import { fail, ok, type DomainResult } from './errors.js';
import type {
  CreateGameInput,
  EngineMetadata,
  GameRecord,
  GameSeed,
  GameStateFields,
  MoveRecord,
} from './types.js';

/** Metadado de oponente ja normalizado e validado contra o ADR-013. */
interface OpponentMetadata {
  playerColor: Color | null;
  engine: EngineMetadata | null;
}

/**
 * Normaliza `undefined` para `null` e valida o invariante do ADR-013: partida
 * contra engine exige `engine` e `playerColor`; partida hot-seat exige os
 * dois nulos.
 */
function normalizeOpponentMetadata(
  input: CreateGameInput,
): DomainResult<OpponentMetadata> {
  const playerColor = input.playerColor ?? null;
  const engine = input.engine ?? null;

  if (input.opponentType === 'engine') {
    if (engine === null || playerColor === null) {
      return fail(
        'INVALID_ENGINE_METADATA',
        'Partida contra a engine exige metadado de engine e a cor do jogador.',
      );
    }
    return ok({ playerColor, engine });
  }

  if (engine !== null || playerColor !== null) {
    return fail(
      'INVALID_ENGINE_METADATA',
      'Partida entre humanos (hot-seat) nao pode ter metadado de engine nem cor fixa do jogador.',
    );
  }
  return ok({ playerColor, engine });
}

/**
 * Prepara os dados de uma partida nova, prontos para a persistencia criar.
 * Nao persiste nada: so valida e deriva o estado inicial.
 */
export function prepareGame(
  input: CreateGameInput,
  rules: ChessRules = chessRules,
): DomainResult<GameSeed> {
  const initialFen = input.initialFen ?? STARTING_FEN;
  if (!rules.isValidFen(initialFen)) {
    return fail('INVALID_FEN', `FEN inicial invalida: "${initialFen}".`);
  }

  const metadata = normalizeOpponentMetadata(input);
  if (!metadata.ok) {
    return metadata;
  }

  const state = deriveState(rules.createGame({ fen: initialFen }));

  return ok({
    opponentType: input.opponentType,
    playerColor: metadata.value.playerColor,
    engine: metadata.value.engine,
    initialFen,
    ...state,
  });
}

/**
 * Reconstroi a partida a partir da FEN inicial e da sequencia de lances
 * persistidos. Os plies precisam ser exatamente `1..n`, em ordem — e o
 * invariante que a unique `(game_id, ply)` protege no banco, verificado de
 * novo aqui porque o dominio nao confia na origem dos dados.
 */
export function rebuildGame(
  initialFen: Fen,
  moves: readonly MoveRecord[],
  rules: ChessRules = chessRules,
): DomainResult<ChessGame> {
  for (let index = 0; index < moves.length; index += 1) {
    const expectedPly = index + 1;
    const move = moves[index];
    if (move === undefined || move.ply !== expectedPly) {
      return fail(
        'MOVE_SEQUENCE_CORRUPTED',
        `Sequencia de lances corrompida: esperava o ply ${expectedPly}, encontrou ${
          move?.ply ?? 'nenhum'
        }.`,
      );
    }
  }

  const game = rules.createGame({ fen: initialFen });
  for (const move of moves) {
    const input = parseUci(move.uci);
    if (input === null) {
      return fail('ILLEGAL_MOVE', `Lance ilegal no ply ${move.ply}: "${move.uci}".`);
    }
    const applied = game.move(input);
    if (applied === null) {
      return fail('ILLEGAL_MOVE', `Lance ilegal no ply ${move.ply}: "${move.uci}".`);
    }
  }

  return ok(game);
}

/** Converte a entrada de `appendMove` (UCI ou `MoveInput`) para `MoveInput`. */
function toMoveInput(input: Uci | MoveInput): MoveInput | null {
  if (typeof input !== 'string') {
    return input;
  }
  return parseUci(input);
}

/**
 * Aplica um lance novo a uma partida ja existente. E aqui que mora a
 * autoridade do ADR-012: o lance so e aceito se for legal na posicao
 * reconstruida a partir do historico persistido.
 */
export function appendMove(
  game: GameRecord,
  moves: readonly MoveRecord[],
  input: Uci | MoveInput,
  rules: ChessRules = chessRules,
): DomainResult<{ move: MoveRecord; state: GameStateFields }> {
  if (game.status !== 'in_progress') {
    return fail(
      'GAME_NOT_IN_PROGRESS',
      'A partida ja terminou e nao aceita novos lances.',
    );
  }

  const rebuilt = rebuildGame(game.initialFen, moves, rules);
  if (!rebuilt.ok) {
    return rebuilt;
  }

  const nextPly = moves.length + 1;
  const moveInput = toMoveInput(input);
  if (moveInput === null) {
    return fail('ILLEGAL_MOVE', `Lance ilegal no ply ${nextPly}: entrada invalida.`);
  }

  const chessGame = rebuilt.value;
  const applied = chessGame.move(moveInput);
  if (applied === null) {
    return fail('ILLEGAL_MOVE', `Lance ilegal no ply ${nextPly}.`);
  }

  const moveRecord: MoveRecord = {
    ply: nextPly,
    uci: applied.uci,
    san: applied.san,
    fenBefore: applied.fenBefore,
    fenAfter: applied.fenAfter,
  };

  return ok({ move: moveRecord, state: deriveState(chessGame) });
}

/**
 * Remove os lances a partir de `fromPly` (inclusive) e recalcula o estado da
 * partida a partir do que sobrou. Serve ao "desfazer" do cliente numa
 * partida ja persistida: uma partida que havia terminado volta a
 * `in_progress` se o lance que a terminava for removido.
 */
export function truncateMoves(
  game: GameRecord,
  moves: readonly MoveRecord[],
  fromPly: number,
  rules: ChessRules = chessRules,
): DomainResult<{ keptMoves: MoveRecord[]; state: GameStateFields }> {
  if (fromPly < 1 || fromPly > moves.length) {
    return fail(
      'INVALID_PLY',
      `Ply ${fromPly} fora do intervalo valido (1..${moves.length}).`,
    );
  }

  const keptMoves = moves.filter((move) => move.ply < fromPly);

  const rebuilt = rebuildGame(game.initialFen, keptMoves, rules);
  if (!rebuilt.ok) {
    return rebuilt;
  }

  return ok({ keptMoves, state: deriveState(rebuilt.value) });
}

/**
 * Deriva os campos de estado a partir do snapshot corrente da partida.
 * Nunca devolve `abandoned`: esse status so existe por acao explicita do
 * usuario, nunca derivado da posicao.
 */
export function deriveState(game: ChessGame): GameStateFields {
  const snapshot = game.snapshot();
  if (!snapshot.isGameOver) {
    return {
      currentFen: snapshot.fen,
      status: 'in_progress',
      result: null,
      resultReason: null,
    };
  }
  return {
    currentFen: snapshot.fen,
    status: 'finished',
    result: snapshot.outcome,
    resultReason: snapshot.reason,
  };
}

/** Exporta a partida (lances persistidos) em PGN. */
export function exportPgn(
  game: GameRecord,
  moves: readonly MoveRecord[],
  rules: ChessRules = chessRules,
): DomainResult<string> {
  const rebuilt = rebuildGame(game.initialFen, moves, rules);
  if (!rebuilt.ok) {
    return rebuilt;
  }
  return ok(rebuilt.value.toPgn());
}

/**
 * Importa uma partida a partir de um PGN. `rules.loadPgn` lanca excecao em
 * PGN invalido; aqui essa excecao e sempre capturada e nunca propaga.
 */
export function importPgn(
  pgn: string,
  input: CreateGameInput,
  rules: ChessRules = chessRules,
): DomainResult<{ seed: GameSeed; moves: MoveRecord[] }> {
  let game: ChessGame;
  try {
    game = rules.loadPgn(pgn);
  } catch {
    return fail('INVALID_PGN', 'PGN invalido: nao foi possivel carregar a partida.');
  }

  const metadata = normalizeOpponentMetadata(input);
  if (!metadata.ok) {
    return metadata;
  }

  const history = game.history();
  const moves: MoveRecord[] = history.map((move) => ({
    ply: move.ply,
    uci: move.uci,
    san: move.san,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
  }));

  const initialFen = history[0]?.fenBefore ?? STARTING_FEN;
  const state = deriveState(game);

  const seed: GameSeed = {
    opponentType: input.opponentType,
    playerColor: metadata.value.playerColor,
    engine: metadata.value.engine,
    initialFen,
    ...state,
  };

  return ok({ seed, moves });
}
