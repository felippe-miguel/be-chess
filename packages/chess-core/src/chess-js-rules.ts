import { Chess } from 'chess.js';
import type { Move as ChessJsMove, Square as ChessJsSquare } from 'chess.js';

import type { ChessGame, ChessRules } from './rules.js';
import type {
  AppliedMove,
  Fen,
  GameOutcome,
  GameOverReason,
  GameStateSnapshot,
  LegalMove,
  MoveInput,
  PgnExport,
  PgnHeaders,
  Piece,
  PieceType,
  PromotionPiece,
  Square,
} from './types.js';

const PIECE_TYPES: readonly PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];
const PROMOTION_PIECES: readonly PromotionPiece[] = ['n', 'b', 'r', 'q'];
const OUTCOMES: readonly GameOutcome[] = ['1-0', '0-1', '1/2-1/2'];

/** Narrows a raw chess.js piece-type string into our own `PieceType`. */
function toPieceType(value: string): PieceType {
  const found = PIECE_TYPES.find((type) => type === value);
  if (found === undefined) {
    throw new Error(`chess.js returned an unexpected piece type: ${value}`);
  }
  return found;
}

/** Narrows a raw chess.js promotion string into our own `PromotionPiece`. */
function toPromotionPiece(value: string): PromotionPiece {
  const found = PROMOTION_PIECES.find((piece) => piece === value);
  if (found === undefined) {
    throw new Error(`chess.js returned an unexpected promotion piece: ${value}`);
  }
  return found;
}

/**
 * Le o relogio de semi-movimentos (campo 5 da FEN, indice 4). Usado para
 * detectar a regra dos cinquenta movimentos de forma especifica, em vez de
 * depender do `isDraw()` generico do chess.js, que mistura todos os tipos de
 * empate.
 */
const CHESS_JS_SQUARE_PATTERN = /^[a-h][1-8]$/;

/**
 * chess.js tipa `Square` como uma uniao literal das 64 casas, enquanto o
 * nosso `Square` e um `string` livre. Validamos o formato em runtime antes de
 * repassar ao chess.js, em vez de usar uma asserção de tipo sem verificacao.
 */
function toChessJsSquare(value: Square): ChessJsSquare | null {
  if (!CHESS_JS_SQUARE_PATTERN.test(value)) {
    return null;
  }
  return value as ChessJsSquare;
}

function getHalfmoveClock(fen: Fen): number {
  const field = fen.split(' ')[4];
  if (field === undefined) {
    return 0;
  }
  const parsed = Number(field);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Motivo do fim de jogo, na ordem de prioridade exigida pelo contrato.
 *
 * Verificado contra o codigo-fonte do chess.js 1.4.0: `isGameOver()` e
 * definido exatamente como
 * `isCheckmate() || isDrawByFiftyMoves() || isStalemate() ||
 * isInsufficientMaterial() || isThreefoldRepetition()`, e `_halfMoves`
 * (a base de `isDrawByFiftyMoves`) e exatamente o campo de semi-movimentos da
 * FEN. Portanto esta enumeracao e exaustiva: nao ha caso em que `isGameOver()`
 * seja verdadeiro e nenhum destes cinco ramos seja acionado.
 */
function computeReason(chess: Chess): GameOverReason | null {
  if (chess.isCheckmate()) {
    return 'checkmate';
  }
  if (chess.isStalemate()) {
    return 'stalemate';
  }
  if (chess.isInsufficientMaterial()) {
    return 'insufficient_material';
  }
  if (chess.isThreefoldRepetition()) {
    return 'threefold_repetition';
  }
  if (getHalfmoveClock(chess.fen()) >= 100) {
    return 'fifty_move_rule';
  }
  return null;
}

/** Checkmate: quem acabou de jogar venceu. Demais motivos: empate. */
function computeOutcome(chess: Chess, reason: GameOverReason | null): GameOutcome | null {
  if (reason === null) {
    return null;
  }
  if (reason === 'checkmate') {
    return chess.turn() === 'b' ? '1-0' : '0-1';
  }
  return '1/2-1/2';
}

function buildLegalMove(move: ChessJsMove): LegalMove {
  const promotion =
    move.promotion === undefined ? undefined : toPromotionPiece(move.promotion);
  const uci = `${move.from}${move.to}${promotion ?? ''}`;
  return {
    from: move.from,
    to: move.to,
    san: move.san,
    uci,
    ...(promotion !== undefined && { promotion }),
    isCapture: isCapture(move),
  };
}

function buildAppliedMove(move: ChessJsMove, ply: number): AppliedMove {
  const captured = move.captured === undefined ? undefined : toPieceType(move.captured);
  const promotion =
    move.promotion === undefined ? undefined : toPromotionPiece(move.promotion);
  return {
    ply,
    from: move.from,
    to: move.to,
    uci: `${move.from}${move.to}${promotion ?? ''}`,
    san: move.san,
    piece: toPieceType(move.piece),
    color: move.color,
    ...(captured !== undefined && { captured }),
    ...(promotion !== undefined && { promotion }),
    isCapture: isCapture(move),
    isEnPassant: move.isEnPassant(),
    isCastle: move.isKingsideCastle() || move.isQueensideCastle(),
    isCheck: isCheckAfter(move),
    isCheckmate: isCheckmateAfter(move),
    fenBefore: move.before,
    fenAfter: move.after,
  };
}

/** O `isCapture()` do chess.js responde `false` no en passant. */
function isCapture(move: ChessJsMove): boolean {
  return move.isCapture() || move.isEnPassant();
}

/**
 * O objeto `Move` do chess.js (v1.4.0) nao expoe `isCheck`/`isCheckmate` como
 * metodos (apenas `isCapture`, `isPromotion`, `isEnPassant`, `isKingsideCastle`,
 * `isQueensideCastle`, `isBigPawn` — note que `isCastle` tambem nao existe,
 * apesar de ser citado no comentario de depreciacao de `flags`; usamos
 * `isKingsideCastle() || isQueensideCastle()` para isso). Derivamos check e
 * checkmate a partir da FEN resultante (`move.after`), inspecionando-a com
 * uma instancia temporaria.
 */
function isCheckAfter(move: ChessJsMove): boolean {
  return new Chess(move.after).isCheck();
}

function isCheckmateAfter(move: ChessJsMove): boolean {
  return new Chess(move.after).isCheckmate();
}

/** `?` e como o PGN escreve "desconhecido". */
function headerValue(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' || trimmed === '?' ? null : trimmed;
}

/** `-` e texto livre aparecem em PGN de site para jogador sem rating. */
function eloValue(value: string | undefined): number | null {
  const elo = Number(value?.trim());
  return Number.isInteger(elo) && elo > 0 ? elo : null;
}

/** `[%clk 0:02:59.9]`, como o chess.com e o Lichess escrevem. */
function clockValue(comment: string | undefined): number | null {
  const match = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(comment ?? '');
  if (match === null) {
    return null;
  }
  const [, hours, minutes, seconds] = match;
  return Math.round(
    (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000,
  );
}

/** Formato do `[%clk]`: `0:02:59.9`, sem decimo quando e zero. */
function formatClockTag(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const hours = Math.floor(tenths / 36_000);
  const minutes = String(Math.floor(tenths / 600) % 60).padStart(2, '0');
  const seconds = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
  const fraction = tenths % 10 === 0 ? '' : `.${tenths % 10}`;
  return `[%clk ${hours}:${minutes}:${seconds}${fraction}]`;
}

/** `?`, `*` e `????.??.??` sao o "nao sei" do PGN. */
function isUnknownHeader(value: string | undefined): boolean {
  return value === undefined || /^[?*.]*$/.test(value);
}

function exportHeaders(info: PgnExport): Record<string, string | null> {
  const { date, timeControl } = info;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return {
    Event: 'Partida casual',
    Site: 'ChessLab',
    Date:
      date === undefined
        ? null
        : `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`,
    Round: '-',
    White: info.white ?? null,
    Black: info.black ?? null,
    WhiteElo: info.whiteElo == null ? null : String(info.whiteElo),
    BlackElo: info.blackElo == null ? null : String(info.blackElo),
    TimeControl:
      timeControl == null
        ? null
        : `${timeControl.initialMs / 1000}+${timeControl.incrementMs / 1000}`,
    Result: info.result ?? null,
  };
}

class ChessJsGame implements ChessGame {
  private readonly chess: Chess;
  private appliedMoves: AppliedMove[] = [];

  constructor(fen?: Fen) {
    this.chess = fen === undefined ? new Chess() : new Chess(fen);
  }

  /** Usado apenas por `ChessJsRules.loadPgn` para injetar o historico reconstruido. */
  static fromPgn(pgn: string): ChessJsGame {
    const game = new ChessJsGame();
    game.chess.loadPgn(pgn);
    game.appliedMoves = game.chess
      .history({ verbose: true })
      .map((move, index) => buildAppliedMove(move, index + 1));
    return game;
  }

  snapshot(): GameStateSnapshot {
    const reason = computeReason(this.chess);
    const isGameOver = this.chess.isGameOver();
    return {
      fen: this.chess.fen(),
      turn: this.chess.turn(),
      ply: this.appliedMoves.length,
      moveNumber: this.chess.moveNumber(),
      isCheck: this.chess.isCheck(),
      isGameOver,
      outcome: computeOutcome(this.chess, reason),
      reason,
    };
  }

  legalMoves(from?: Square): LegalMove[] {
    if (from === undefined) {
      return this.chess.moves({ verbose: true }).map((move) => buildLegalMove(move));
    }
    const square = toChessJsSquare(from);
    if (square === null) {
      return [];
    }
    return this.chess
      .moves({ verbose: true, square })
      .map((move) => buildLegalMove(move));
  }

  move(input: MoveInput | string): AppliedMove | null {
    const beforeFen = this.chess.fen();
    let applied: ChessJsMove;
    try {
      applied =
        typeof input === 'string'
          ? this.chess.move(input)
          : this.chess.move({
              from: input.from,
              to: input.to,
              ...(input.promotion !== undefined && { promotion: input.promotion }),
            });
    } catch {
      // chess.js nunca muda o estado antes de lancar (verificado empiricamente:
      // o fen permanece identico apos a exception), mas revalidamos por
      // seguranca em vez de confiar apenas nisso.
      if (this.chess.fen() !== beforeFen) {
        this.chess.load(beforeFen);
      }
      return null;
    }
    const appliedMove = buildAppliedMove(applied, this.appliedMoves.length + 1);
    this.appliedMoves.push(appliedMove);
    return appliedMove;
  }

  undo(): AppliedMove | null {
    const undone = this.chess.undo();
    if (undone === null) {
      return null;
    }
    return this.appliedMoves.pop() ?? null;
  }

  history(): AppliedMove[] {
    return [...this.appliedMoves];
  }

  board(): (Piece | null)[][] {
    return this.chess.board().map((rank) =>
      rank.map((square) => {
        if (square === null) {
          return null;
        }
        return { type: toPieceType(square.type), color: square.color };
      }),
    );
  }

  toPgn(info?: PgnExport): string {
    if (info === undefined) {
      return this.chess.pgn();
    }

    // Partida refeita lance a lance: o chess.js so comenta a posicao corrente.
    const copy = new Chess(this.appliedMoves[0]?.fenBefore ?? this.chess.fen());
    const source = new Chess();
    if (info.sourcePgn != null) {
      source.loadPgn(info.sourcePgn);
    }
    const headers = { ...source.getHeaders() };
    for (const [key, value] of Object.entries(this.chess.getHeaders())) {
      if (!isUnknownHeader(value)) {
        headers[key] = value;
      }
    }
    const defaults = exportHeaders({
      ...info,
      result: info.result ?? this.snapshot().outcome,
    });
    for (const [key, value] of Object.entries(defaults)) {
      if (value !== null && isUnknownHeader(headers[key])) {
        headers[key] = value;
      }
    }
    for (const [key, value] of Object.entries(headers)) {
      copy.setHeader(key, value);
    }

    const comments = new Map(
      this.chess.getComments().map(({ fen, comment }) => [fen, comment]),
    );
    // Em correspondencia o `%clk` e o tempo gasto, nao o que sobrou.
    const perMove = headers.TimeControl?.startsWith('1/') === true;
    const annotate = (comment: string | undefined): void => {
      if (comment !== undefined) {
        copy.setComment(comment);
      }
    };
    annotate(comments.get(copy.fen()));
    this.appliedMoves.forEach((move, index) => {
      copy.move(move.san);
      const clock = perMove ? null : (info.clocks?.[index] ?? null);
      annotate(clock === null ? comments.get(move.fenAfter) : formatClockTag(clock));
    });
    return copy.pgn();
  }

  moveClocks(): (number | null)[] {
    const comments = new Map(
      this.chess.getComments().map(({ fen, comment }) => [fen, comment]),
    );
    // Correspondencia ("1/segundos por lance"): o chess.com grava no `%clk` o
    // tempo gasto no lance, nao o que sobrou.
    const perMove = /^1\/(\d+)$/.exec(this.chess.getHeaders().TimeControl ?? '');
    return this.appliedMoves.map((move) => {
      const clock = clockValue(comments.get(move.fenAfter));
      return clock === null || perMove === null
        ? clock
        : Math.max(0, Number(perMove[1]) * 1000 - clock);
    });
  }

  pgnHeaders(): PgnHeaders {
    const headers = this.chess.getHeaders();
    return {
      white: headerValue(headers.White),
      black: headerValue(headers.Black),
      whiteElo: eloValue(headers.WhiteElo),
      blackElo: eloValue(headers.BlackElo),
      result: OUTCOMES.find((outcome) => outcome === headers.Result) ?? null,
    };
  }
}

class ChessJsRules implements ChessRules {
  createGame(options?: { fen?: Fen }): ChessGame {
    return new ChessJsGame(options?.fen);
  }

  loadPgn(pgn: string): ChessGame {
    return ChessJsGame.fromPgn(pgn);
  }

  isValidFen(fen: Fen): boolean {
    try {
      new Chess(fen);
      return true;
    } catch {
      return false;
    }
  }
}

/** Falso quando `color` so tem o rei, ou o rei e um bispo ou cavalo. */
export function hasMatingMaterial(fen: Fen, color: 'w' | 'b'): boolean {
  const board = fen.split(' ')[0] ?? '';
  const pieces = board.match(color === 'w' ? /[PNBRQ]/g : /[pnbrq]/g) ?? [];
  return pieces.length > 1 || (pieces.length === 1 && !/[nb]/i.test(pieces[0]!));
}

export { ChessJsGame, ChessJsRules };

export const chessRules: ChessRules = new ChessJsRules();
