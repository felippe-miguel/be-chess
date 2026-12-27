/**
 * Funcoes puras do dominio de partidas (ADR-007, ADR-012, ADR-013).
 *
 * Nenhuma funcao aqui lanca excecao por entrada invalida: o resultado e
 * sempre um `DomainResult`. `rules` e injetado por ultimo, com `chessRules`
 * como default, para que os testes possam usar um duble quando precisarem.
 */
import {
  chessRules,
  hasMatingMaterial,
  parseUci,
  STARTING_FEN,
  type ChessGame,
  type ChessRules,
  type Color,
  type Fen,
  type MoveInput,
  type Uci,
} from '@bechess/chess-core';

import {
  applyMoveToClock,
  flaggedColor,
  initialClock,
  stopClock,
  TIME_CONTROL_LIMITS,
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
  PlayerId,
} from './types.js';

/** Sem lance por esse prazo, a partida sem relogio pode ser reivindicada. */
export const ABANDONMENT_MS = 3 * 24 * 60 * 60 * 1000;

export function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function sideToMove(fen: Fen): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/** O lado de quem declarou `names` numa importada; null se nenhum ou os dois batem. */
export function importedSide(
  game: Pick<GameRecord, 'whiteName' | 'blackName'>,
  names: readonly string[],
): Color | null {
  const isWhite = game.whiteName !== null && names.includes(game.whiteName);
  const isBlack = game.blackName !== null && names.includes(game.blackName);
  if (isWhite === isBlack) {
    return null;
  }
  return isWhite ? 'w' : 'b';
}

/** Cor de um participante de partida online; null para quem nao participa. */
export function participantColor(game: GameRecord, playerId: PlayerId): Color | null {
  if (game.opponentType !== 'online' || game.playerColor === null) {
    return null;
  }
  if (playerId === game.playerId) {
    return game.playerColor;
  }
  return playerId === game.opponentId ? oppositeColor(game.playerColor) : null;
}

/** Nome que outro jogador pode ver: nunca o e-mail. */
export function publicName(displayName: string | null, id: PlayerId): string {
  return displayName ?? `Jogador ${id.slice(0, 4)}`;
}

/**
 * Valida o controle de tempo informado. `undefined` normaliza para `null`
 * (sem relogio). Os dois sao inteiros dentro de `TIME_CONTROL_LIMITS`.
 */
function normalizeTimeControl(
  timeControl: TimeControl | null | undefined,
): DomainResult<TimeControl | null> {
  if (timeControl === undefined || timeControl === null) {
    return ok(null);
  }

  const { initialMs, incrementMs } = timeControl;
  const valid =
    Number.isInteger(initialMs) &&
    initialMs >= TIME_CONTROL_LIMITS.minInitialMs &&
    initialMs <= TIME_CONTROL_LIMITS.maxInitialMs &&
    Number.isInteger(incrementMs) &&
    incrementMs >= 0 &&
    incrementMs <= TIME_CONTROL_LIMITS.maxIncrementMs;

  if (!valid) {
    return fail(
      'INVALID_TIME_CONTROL',
      'Controle de tempo invalido: o tempo inicial vai de 15 s a 180 min e o incremento, de 0 a 180 s.',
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

  if (input.opponentType === 'online') {
    if (engine !== null || playerColor === null) {
      return fail(
        'INVALID_ENGINE_METADATA',
        'Partida online exige a cor de quem cria e nao tem engine.',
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
  if (input.opponentType === 'online') {
    if (state.status !== 'in_progress') {
      return fail('INVALID_FEN', 'Partida online nao pode comecar ja encerrada.');
    }
    state.status = 'waiting';
  }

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
  /** Cor de quem pede; so restringe quando informada (partida online). */
  by?: Color | null;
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
      'A partida nao esta em andamento e nao aceita lances.',
    );
  }

  if (options.by != null && options.by !== sideToMove(game.currentFen)) {
    return fail('NOT_YOUR_TURN', 'Nao e a sua vez.');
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
  if (game.opponentType === 'online') {
    return fail('UNDO_NOT_ALLOWED', 'Partida online nao permite desfazer lances.');
  }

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
  /** Nomes dos participantes de partida online. */
  names: { w: string | null; b: string | null } | null = null,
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
      white: game.whiteName ?? names?.w ?? engineName('w'),
      black: game.blackName ?? names?.b ?? engineName('b'),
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

/** Estado final sem lance novo: mesma posicao e relogio congelado em `now`. */
function endedState(
  game: GameRecord,
  now: Date,
  status: 'finished' | 'abandoned',
  result: GameStateFields['result'],
  resultReason: GameStateFields['resultReason'],
): GameStateFields {
  return {
    currentFen: game.currentFen,
    status,
    result,
    resultReason,
    clock: game.clock === null ? null : stopClock(game.clock, now),
  };
}

function lossOf(color: Color): '1-0' | '0-1' {
  return color === 'w' ? '0-1' : '1-0';
}

/**
 * Encerra a partida por desistencia. Online perde quem pediu (`by`); contra a
 * engine, o humano; no hot-seat, quem tem a vez. Com a bandeira ja caida, vale
 * o tempo.
 */
export function resignGame(
  game: GameRecord,
  now: Date,
  by: Color | null = null,
): DomainResult<GameStateFields> {
  if (game.status !== 'in_progress') {
    return fail(
      'GAME_NOT_IN_PROGRESS',
      'A partida nao esta em andamento e nao aceita desistencia.',
    );
  }

  if (game.clock !== null && flaggedColor(game.clock, now) !== null) {
    return claimTimeout(game, now);
  }

  const loser = by ?? game.playerColor ?? sideToMove(game.currentFen);
  return ok(endedState(game, now, 'finished', lossOf(loser), 'resignation'));
}

/**
 * Encerra a partida por queda de bandeira, se de fato houve queda em `now`.
 * O cliente avisa que a bandeira caiu; quem decide que caiu e esta funcao.
 * Sem material do outro lado para dar mate, e empate.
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

  const result = hasMatingMaterial(game.currentFen, oppositeColor(flagged))
    ? lossOf(flagged)
    : '1/2-1/2';
  return ok(endedState(game, now, 'finished', result, 'timeout'));
}

export type DrawAction = 'offer' | 'accept' | 'decline';

/** Ou a oferta muda (sem tocar na partida), ou a partida termina. */
export type DrawOutcome = { drawOfferedBy: Color | null } | { state: GameStateFields };

export function drawAction(
  game: GameRecord,
  by: Color,
  action: DrawAction,
  now: Date,
): DomainResult<DrawOutcome> {
  if (game.opponentType !== 'online') {
    return fail('DRAW_NOT_ALLOWED', 'Proposta de empate so existe em partida online.');
  }
  if (game.status !== 'in_progress') {
    return fail('GAME_NOT_IN_PROGRESS', 'A partida nao esta em andamento.');
  }
  if (game.clock !== null && flaggedColor(game.clock, now) !== null) {
    const timedOut = claimTimeout(game, now);
    return timedOut.ok ? ok({ state: timedOut.value }) : timedOut;
  }

  const offeredByOther = game.drawOfferedBy === oppositeColor(by);
  if (action === 'offer' && !offeredByOther) {
    return game.drawOfferedBy === by
      ? fail('DRAW_ALREADY_OFFERED', 'Sua proposta de empate ja esta pendente.')
      : ok({ drawOfferedBy: by });
  }
  if (!offeredByOther) {
    return fail('NO_DRAW_OFFER', 'Nao ha proposta de empate do adversario.');
  }
  if (action === 'decline') {
    return ok({ drawOfferedBy: null });
  }
  return ok({ state: endedState(game, now, 'finished', '1/2-1/2', 'agreement') });
}

/** Cancela um convite ou anula uma partida em que um dos lados ainda nao jogou. */
export function abortGame(
  game: GameRecord,
  moveCount: number,
  now: Date,
): DomainResult<GameStateFields> {
  const abortable =
    game.opponentType === 'online' &&
    (game.status === 'waiting' || (game.status === 'in_progress' && moveCount < 2));
  if (!abortable) {
    return fail('ABORT_NOT_ALLOWED', 'Esta partida nao pode mais ser abortada.');
  }
  return ok(endedState(game, now, 'abandoned', null, null));
}

/** Vitoria de `by` contra quem sumiu numa partida sem relogio. */
export function claimAbandonment(
  game: GameRecord,
  by: Color,
  now: Date,
): DomainResult<GameStateFields> {
  const claimable =
    game.opponentType === 'online' &&
    game.status === 'in_progress' &&
    game.timeControl === null &&
    sideToMove(game.currentFen) !== by &&
    now.getTime() - game.updatedAt.getTime() >= ABANDONMENT_MS;
  if (!claimable) {
    return fail(
      'ABANDONMENT_NOT_ALLOWED',
      'A vitoria por abandono exige partida sem relogio e 3 dias sem lance do adversario.',
    );
  }
  return ok(endedState(game, now, 'finished', lossOf(oppositeColor(by)), 'abandonment'));
}

/** Seed da revanche pedida por `by`: mesmo tempo e posicao inicial, cores trocadas. */
export function prepareRematch(
  game: GameRecord,
  by: PlayerId,
  rules: ChessRules = chessRules,
): DomainResult<GameSeed> {
  const color = participantColor(game, by);
  if (color === null || game.status !== 'finished') {
    return fail('REMATCH_NOT_ALLOWED', 'Revanche so em partida online encerrada.');
  }
  return prepareGame(
    {
      opponentType: 'online',
      playerColor: oppositeColor(color),
      initialFen: game.initialFen,
      timeControl: game.timeControl,
    },
    rules,
  );
}
