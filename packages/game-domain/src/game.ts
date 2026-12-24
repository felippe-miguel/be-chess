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

import {
  applyMoveToClock,
  flaggedColor,
  initialClock,
  stopClock,
  type ClockState,
  type TimeControl,
} from './clock.js';
import { fail, ok, type DomainResult } from './errors.js';
import type {
  CreateGameInput,
  EngineMetadata,
  GameRecord,
  GameSeed,
  GameStateFields,
  MoveRecord,
} from './types.js';

/**
 * Valida o controle de tempo informado. `undefined` normaliza para `null`
 * (sem relogio). `initialMs` precisa ser > 0, `incrementMs` >= 0, e ambos
 * inteiros finitos.
 */
function normalizeTimeControl(
  timeControl: TimeControl | null | undefined,
): DomainResult<TimeControl | null> {
  if (timeControl === undefined || timeControl === null) {
    return ok(null);
  }

  const { initialMs, incrementMs } = timeControl;
  const valid =
    Number.isFinite(initialMs) &&
    Number.isInteger(initialMs) &&
    initialMs > 0 &&
    Number.isFinite(incrementMs) &&
    Number.isInteger(incrementMs) &&
    incrementMs >= 0;

  if (!valid) {
    return fail(
      'INVALID_TIME_CONTROL',
      'Controle de tempo invalido: initialMs deve ser inteiro positivo e incrementMs, inteiro nao negativo.',
    );
  }

  return ok(timeControl);
}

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

  const timeControl = normalizeTimeControl(input.timeControl);
  if (!timeControl.ok) {
    return timeControl;
  }

  const clock = timeControl.value === null ? null : initialClock(timeControl.value);
  const state = deriveState(rules.createGame({ fen: initialFen }), clock);

  return ok({
    opponentType: input.opponentType,
    playerColor: metadata.value.playerColor,
    engine: metadata.value.engine,
    whiteName: null,
    blackName: null,
    whiteElo: null,
    blackElo: null,
    sourcePgn: null,
    initialFen,
    timeControl: timeControl.value,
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

/** Opcoes de `appendMove`. `now` default e o instante real, so usado na borda. */
export interface AppendMoveOptions {
  now?: Date;
}

/**
 * Aplica um lance novo a uma partida ja existente. E aqui que mora a
 * autoridade do ADR-012: o lance so e aceito se for legal na posicao
 * reconstruida a partir do historico persistido.
 *
 * Com relogio, o lance tambem e recusado se a bandeira de quem deveria jogar
 * ja caiu em `now` — quem chama encerra a partida via `claimTimeout`.
 */
export function appendMove(
  game: GameRecord,
  moves: readonly MoveRecord[],
  input: Uci | MoveInput,
  options: AppendMoveOptions = {},
  rules: ChessRules = chessRules,
): DomainResult<{ move: MoveRecord; state: GameStateFields }> {
  const now = options.now ?? new Date();

  if (game.status !== 'in_progress') {
    return fail(
      'GAME_NOT_IN_PROGRESS',
      'A partida ja terminou e nao aceita novos lances.',
    );
  }

  if (game.clock !== null && flaggedColor(game.clock, now) !== null) {
    return fail('GAME_TIMED_OUT', 'A bandeira ja caiu; o lance nao pode ser aplicado.');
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

  let nextClock: ClockState | null = null;
  let clockRemainingMs: number | null = null;

  if (game.clock !== null && game.timeControl !== null) {
    nextClock = applyMoveToClock(game.clock, game.timeControl, applied.color, now);
    clockRemainingMs = applied.color === 'w' ? nextClock.whiteMs : nextClock.blackMs;
  }

  const state = deriveState(chessGame, nextClock);

  if (state.status === 'finished' && state.clock !== null) {
    state.clock = stopClock(state.clock, now);
  }

  const moveRecord: MoveRecord = {
    ply: nextPly,
    uci: applied.uci,
    san: applied.san,
    fenBefore: applied.fenBefore,
    fenAfter: applied.fenAfter,
    clockRemainingMs,
  };

  return ok({ move: moveRecord, state });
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

  const clock = truncatedClock(game.timeControl, keptMoves);

  return ok({ keptMoves, state: deriveState(rebuilt.value, clock) });
}

/**
 * Reconstroi o relogio apos um "desfazer", a partir do `clockRemainingMs`
 * dos lances mantidos: o ultimo lance de ply impar da o tempo das brancas, o
 * ultimo de ply par da o das pretas. Faltando um deles (ou valor null), usa
 * `timeControl.initialMs` daquele lado. O relogio volta sempre parado — ele
 * retoma no proximo lance.
 */
function truncatedClock(
  timeControl: TimeControl | null,
  keptMoves: readonly MoveRecord[],
): ClockState | null {
  if (timeControl === null) {
    return null;
  }

  let whiteMs = timeControl.initialMs;
  let blackMs = timeControl.initialMs;

  for (const move of keptMoves) {
    if (move.clockRemainingMs === null) {
      continue;
    }
    if (move.ply % 2 === 1) {
      whiteMs = move.clockRemainingMs;
    } else {
      blackMs = move.clockRemainingMs;
    }
  }

  return { whiteMs, blackMs, running: null, runningSince: null };
}

/**
 * Deriva os campos de estado a partir do snapshot corrente da partida e do
 * relogio (explicito, nao recalculado aqui). Nunca devolve `abandoned`: esse
 * status so existe por acao explicita do usuario, nunca derivado da posicao.
 */
export function deriveState(game: ChessGame, clock: ClockState | null): GameStateFields {
  const snapshot = game.snapshot();
  if (!snapshot.isGameOver) {
    return {
      currentFen: snapshot.fen,
      status: 'in_progress',
      result: null,
      resultReason: null,
      clock,
    };
  }
  return {
    currentFen: snapshot.fen,
    status: 'finished',
    result: snapshot.outcome,
    resultReason: snapshot.reason,
    clock,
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
  const engineName = (color: Color): string | null =>
    game.engine !== null && game.playerColor !== color ? game.engine.name : null;
  const engineElo = (color: Color): number | null =>
    game.engine !== null && game.playerColor !== color ? game.engine.elo : null;

  return ok(
    rebuilt.value.toPgn({
      date: game.createdAt,
      white: game.whiteName ?? engineName('w'),
      black: game.blackName ?? engineName('b'),
      whiteElo: game.whiteElo ?? engineElo('w'),
      blackElo: game.blackElo ?? engineElo('b'),
      result: game.result,
      timeControl: game.timeControl,
      clocks: moves.map((move) => move.clockRemainingMs),
      sourcePgn: game.sourcePgn,
    }),
  );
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
  const clocks = game.moveClocks();
  const moves: MoveRecord[] = history.map((move, index) => ({
    ply: move.ply,
    uci: move.uci,
    san: move.san,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    clockRemainingMs: clocks[index] ?? null,
  }));

  const initialFen = history[0]?.fenBefore ?? STARTING_FEN;
  // O `[%clk]` e so registro: a partida importada nasce sem controle de tempo.
  const derived = deriveState(game, null);
  // O tabuleiro manda: o cabecalho so decide o que a posicao nao mostra.
  const headers = game.pgnHeaders();
  const state: GameStateFields =
    derived.status === 'in_progress' && headers.result !== null
      ? { ...derived, status: 'finished', result: headers.result }
      : derived;

  const seed: GameSeed = {
    opponentType: input.opponentType,
    playerColor: metadata.value.playerColor,
    engine: metadata.value.engine,
    whiteName: headers.white,
    blackName: headers.black,
    whiteElo: headers.whiteElo,
    blackElo: headers.blackElo,
    sourcePgn: pgn,
    initialFen,
    timeControl: null,
    ...state,
  };

  return ok({ seed, moves });
}

/**
 * Encerra a partida por desistencia. Contra a engine desiste o humano; no
 * hot-seat, quem tem a vez. `resultReason` fica null, como num PGN com
 * resultado declarado.
 */
export function resignGame(game: GameRecord, now: Date): DomainResult<GameStateFields> {
  if (game.status !== 'in_progress') {
    return fail(
      'GAME_NOT_IN_PROGRESS',
      'A partida ja terminou e nao aceita desistencia.',
    );
  }

  const loser = game.playerColor ?? (game.currentFen.split(' ')[1] === 'b' ? 'b' : 'w');

  return ok({
    currentFen: game.currentFen,
    status: 'finished',
    result: loser === 'w' ? '0-1' : '1-0',
    resultReason: null,
    clock: game.clock === null ? null : stopClock(game.clock, now),
  });
}

/**
 * Encerra a partida por queda de bandeira, se de fato houve queda em `now`.
 * O cliente avisa que a bandeira caiu; quem decide que caiu e esta funcao.
 */
export function claimTimeout(game: GameRecord, now: Date): DomainResult<GameStateFields> {
  if (game.status !== 'in_progress') {
    return fail(
      'GAME_NOT_IN_PROGRESS',
      'A partida ja terminou e nao aceita reivindicacao de queda de bandeira.',
    );
  }

  if (game.clock === null) {
    return fail('NO_FLAG_FALL', 'Partida sem relogio nao tem queda de bandeira.');
  }

  const flagged = flaggedColor(game.clock, now);
  if (flagged === null) {
    return fail('NO_FLAG_FALL', 'Nenhuma bandeira caiu ate o momento informado.');
  }

  return ok({
    currentFen: game.currentFen,
    status: 'finished',
    result: flagged === 'w' ? '0-1' : '1-0',
    resultReason: 'timeout',
    clock: stopClock(game.clock, now),
  });
}
