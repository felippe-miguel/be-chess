/**
 * Taticas visiveis no tabuleiro depois de um lance: cravada, raio X, ataque
 * descoberto e peca presa. Geometria, sem engine (ADR-008); quem decide se a
 * tatica rendeu alguma coisa e o coach, pela linha da analise.
 */
import { chessRules } from '@bechess/chess-core';
import type {
  AppliedMove,
  ChessGame,
  Color,
  PieceType,
  Square,
} from '@bechess/chess-core';

import {
  attackedSquares,
  isAttackedBy,
  pieceAt,
  raysFrom,
  type Board,
} from './attacks.js';
import { PIECE_VALUE_CP } from './sacrifice.js';

export const PIECE_NAME: Readonly<Record<PieceType, string>> = {
  p: 'o peão',
  n: 'o cavalo',
  b: 'o bispo',
  r: 'a torre',
  q: 'a dama',
  k: 'o rei',
};

export const ALL_SQUARES: readonly Square[] = [...'abcdefgh'].flatMap((file) =>
  [...'12345678'].map((rank) => `${file}${rank}`),
);

/** O rei nao tem preco na tabela: nada vale mais que ele. */
export function valueOf(type: PieceType): number {
  return PIECE_VALUE_CP[type] ?? Infinity;
}

/** Carregar a FEN e caro, e a mesma posicao e consultada dezenas de vezes. */
const boards = new Map<string, Board>();
const MAX_BOARDS = 5000;

export function boardOf(fen: string): Board {
  const placement = fen.slice(0, fen.indexOf(' '));
  let board = boards.get(placement);
  if (board === undefined) {
    board = chessRules.createGame({ fen }).board();
    if (boards.size >= MAX_BOARDS) {
      boards.clear();
    }
    boards.set(placement, board);
  }
  return board;
}

/** A casa do rei de `color`. */
export function kingSquare(board: Board, color: Color): Square | undefined {
  return ALL_SQUARES.find((square) => {
    const piece = pieceAt(board, square);
    return piece?.type === 'k' && piece.color === color;
  });
}

/** As casas das pecas adversarias que atacam o rei de `color`. */
function checkers(board: Board, color: Color): readonly Square[] {
  const king = kingSquare(board, color);
  return king === undefined
    ? []
    : ALL_SQUARES.filter((square) => {
        const enemy = pieceAt(board, square);
        return (
          enemy !== null &&
          enemy.color !== color &&
          attackedSquares(board, square).includes(king)
        );
      });
}

export function isInCheck(board: Board, color: Color): boolean {
  return checkers(board, color).length > 0;
}

/** "a torre de a8"; o rei dispensa a casa. */
export function nameAt(board: Board, square: Square): string {
  const type = pieceAt(board, square)?.type ?? 'p';
  return type === 'k' ? PIECE_NAME[type] : `${PIECE_NAME[type]} de ${square}`;
}

/** O tabuleiro com a peca de `from` em `to`. */
function moved(board: Board, from: Square, to: Square): Board {
  const next = board.map((row) => [...row]);
  const at = (square: Square) => [8 - Number(square[1]), square.charCodeAt(0) - 97];
  const [fromRow = 0, fromColumn = 0] = at(from);
  const [toRow = 0, toColumn = 0] = at(to);
  const piece = next[fromRow]?.[fromColumn] ?? null;
  const source = next[fromRow];
  const target = next[toRow];
  if (source !== undefined && target !== undefined) {
    source[fromColumn] = null;
    target[toColumn] = piece;
  }
  return next;
}

/**
 * `true` quando a peca de `from` pode tomar em `to` sem expor o proprio rei.
 * Com `ignoreCheck`, o xeque que ja existe nao conta: a pergunta e se a casa
 * esta sob ataque, e nao se da para capturar agora.
 */
function canCapture(
  board: Board,
  from: Square,
  to: Square,
  ignoreCheck: boolean,
): boolean {
  const piece = pieceAt(board, from);
  if (piece === null || !attackedSquares(board, from).includes(to)) {
    return false;
  }
  const after = checkers(moved(board, from, to), piece.color);
  if (after.length === 0) {
    return true;
  }
  if (!ignoreCheck || piece.type === 'k') {
    return false;
  }
  const already = checkers(board, piece.color);
  return after.every((square) => already.includes(square));
}

/** As casas das pecas de `color` que podem de fato tomar em `square`. */
export function capturers(
  board: Board,
  square: Square,
  color: Color,
  ignoreCheck = false,
): readonly Square[] {
  return ALL_SQUARES.filter(
    (from) =>
      pieceAt(board, from)?.color === color &&
      canCapture(board, from, square, ignoreCheck),
  );
}

/** `true` quando ha recaptura legal depois que a peca de `from` toma em `square`. */
function canRecapture(
  board: Board,
  from: Square,
  square: Square,
  ignoreCheck = false,
): boolean {
  const owner = pieceAt(board, square)?.color ?? 'w';
  return capturers(moved(board, from, square), square, owner, ignoreCheck).length > 0;
}

/**
 * Algum atacante a ganha: porque vale menos que ela ou porque, tomando, nao ha
 * recaptura legal. Atacante e defensor cravados nao contam.
 */
export function isHanging(board: Board, square: Square, ignoreCheck = false): boolean {
  const piece = pieceAt(board, square);
  if (piece === null) {
    return false;
  }
  const enemy: Color = piece.color === 'w' ? 'b' : 'w';
  return capturers(board, square, enemy, ignoreCheck).some(
    (from) =>
      valueOf(pieceAt(board, from)?.type ?? 'k') < valueOf(piece.type) ||
      !canRecapture(board, from, square, ignoreCheck),
  );
}

/** Ha quem cubra a casa de uma peca que ainda nao esta sob ataque. */
function isDefended(board: Board, square: Square): boolean {
  const piece = pieceAt(board, square);
  return piece !== null && isAttackedBy(board, square, piece.color);
}

export interface Tactic {
  /** "uma cravada". */
  readonly label: string;
  readonly move: AppliedMove;
  /** O que ela faz, no presente e no passado. */
  readonly present: string;
  readonly past: string;
  /** As casas em que a tatica pode render material. */
  readonly targets: readonly Square[];
  /** As pecas que a frase cita, para destacar no tabuleiro. */
  readonly marks: readonly Square[];
}

const tactics = new WeakMap<AppliedMove, Tactic | null>();

/** A tatica que o lance montou, ou `null`. */
export function findTactic(move: AppliedMove): Tactic | null {
  let found = tactics.get(move);
  if (found === undefined) {
    const board = boardOf(move.fenAfter);
    found =
      findDiscovered(move, board) ??
      findLineTactic(move, board) ??
      findTrapped(move, board);
    tactics.set(move, found);
  }
  return found;
}

function findDiscovered(move: AppliedMove, board: Board): Tactic | null {
  if (move.san.startsWith('O-O')) {
    return null;
  }
  const before = boardOf(move.fenBefore);
  for (const from of ALL_SQUARES) {
    const slider = pieceAt(board, from);
    if (from === move.to || slider?.color !== move.color || !isSlider(slider.type)) {
      continue;
    }
    const already = attackedSquares(before, from);
    const target = attackedSquares(board, from).find((square) => {
      const enemy = pieceAt(board, square);
      return (
        square !== move.to &&
        !already.includes(square) &&
        enemy !== null &&
        enemy.color !== move.color &&
        enemy.type !== 'p' &&
        (valueOf(enemy.type) > valueOf(slider.type) || !isDefended(board, square))
      );
    });
    if (target !== undefined) {
      const path = `o caminho d${nameAt(board, from)} até ${nameAt(board, target)}`;
      return {
        label: 'um ataque descoberto',
        move,
        present: `abre ${path}`,
        past: `abria ${path}`,
        targets: [target],
        marks: [target],
      };
    }
  }
  return null;
}

/** Cravada e raio X: duas pecas do adversario na mesma linha. */
function findLineTactic(move: AppliedMove, board: Board): Tactic | null {
  const slider = pieceAt(board, move.to);
  if (slider === null || !isSlider(slider.type) || isHanging(board, move.to)) {
    return null;
  }
  for (const [front, back] of raysFrom(board, move.to)) {
    const first = pieceAt(board, front);
    const second = pieceAt(board, back);
    if (
      first === null ||
      second === null ||
      first.color === move.color ||
      second.color === move.color ||
      first.type === 'p' ||
      second.type === 'p'
    ) {
      continue;
    }
    const pins =
      first.type !== 'k' &&
      valueOf(second.type) > valueOf(first.type) &&
      valueOf(second.type) > valueOf(slider.type);
    if (pins) {
      const to = second.type === 'k' ? 'ao rei' : `à dama de ${back}`;
      const what = `${nameAt(board, front)} ${to}`;
      return {
        label: 'uma cravada',
        move,
        present: `prende ${what}`,
        past: `prendia ${what}`,
        targets: [front],
        marks: [front, back],
      };
    }
    const skewers =
      valueOf(first.type) > valueOf(second.type) &&
      valueOf(first.type) > valueOf(slider.type) &&
      (valueOf(second.type) > valueOf(slider.type) || !isDefended(board, back));
    if (skewers) {
      const what = `${nameAt(board, front)} e, atrás, ${nameAt(board, back)}`;
      return {
        label: 'um raio X',
        move,
        present: `ataca ${what}`,
        past: `atacava ${what}`,
        targets: [back],
        marks: [front, back],
      };
    }
  }
  return null;
}

/** Peca atacada pelo lance e sem nenhuma casa segura para onde ir. */
function findTrapped(move: AppliedMove, board: Board): Tactic | null {
  if (move.san.endsWith('+') || move.san.endsWith('#')) {
    return null;
  }
  // So carrega a partida quando ha peca pendurada: quase nunca ha.
  let position: ChessGame | undefined;
  const target = attackedSquares(board, move.to).find((square) => {
    const enemy = pieceAt(board, square);
    if (
      enemy === null ||
      enemy.color === move.color ||
      enemy.type === 'p' ||
      enemy.type === 'k' ||
      !isHanging(board, square)
    ) {
      return false;
    }
    position ??= chessRules.createGame({ fen: move.fenAfter });
    return position.legalMoves(square).every((escape) => {
      const taken = pieceAt(board, escape.to);
      return (
        (taken === null || valueOf(taken.type) < valueOf(enemy.type)) &&
        isHanging(moved(board, square, escape.to), escape.to)
      );
    });
  });
  if (target === undefined) {
    return null;
  }
  const what = `${nameAt(board, target)} sem casa segura`;
  return {
    label: 'uma peça presa',
    move,
    present: `deixa ${what}`,
    past: `deixava ${what}`,
    targets: [target],
    marks: [target],
  };
}

function isSlider(type: PieceType): boolean {
  return type === 'b' || type === 'r' || type === 'q';
}

/**
 * Material de peca que o lance deixou para o adversario tomar (ADR-042), ja
 * descontado o que ele capturou e a melhor peca que o adversario tambem deixou
 * no ar. Peao nao e peca: nunca conta.
 */
export function offeredCp(move: AppliedMove): number {
  try {
    return measureOffer(move);
  } catch {
    // Posicao que nao carrega vira lance sem `brilliant`, nao tela quebrada.
    return 0;
  }
}

function measureOffer(move: AppliedMove): number {
  const before = boardOf(move.fenBefore);
  const board = boardOf(move.fenAfter);
  let own = 0;
  let theirs = 0;
  for (const square of ALL_SQUARES) {
    const piece = pieceAt(board, square);
    if (piece === null || piece.type === 'p' || piece.type === 'k') {
      continue;
    }
    if (!isHanging(board, square)) {
      continue;
    }
    if (piece.color !== move.color) {
      theirs = Math.max(theirs, valueOf(piece.type));
      continue;
    }
    // Recapturavel, o que se entrega e so a diferenca para o atacante.
    const attackers = capturers(board, square, move.color === 'w' ? 'b' : 'w');
    const gains = attackers.map((from) =>
      canRecapture(board, from, square)
        ? valueOf(piece.type) - valueOf(pieceAt(board, from)?.type ?? 'k')
        : valueOf(piece.type),
    );
    own = Math.max(own, ...gains);
  }
  const captured = move.isCapture ? valueOf(pieceAt(before, move.to)?.type ?? 'p') : 0;
  return Math.max(0, own - captured - theirs);
}

/**
 * As casas dos alvos de um garfo, ou vazio se o lance nao foi um. Alvo e o que
 * a peca ameaca de verdade: o rei, algo mais valioso que ela ou algo sem defesa.
 */
export function forkTargets(move: AppliedMove): readonly Square[] {
  const board = boardOf(move.fenAfter);
  const forker = pieceAt(board, move.to);
  if (forker === null) {
    return [];
  }
  const targets = attackedSquares(board, move.to).filter((square) => {
    const target = pieceAt(board, square);
    if (target === null || target.color === forker.color || target.type === 'p') {
      return false;
    }
    return (
      target.type === 'k' ||
      valueOf(target.type) > valueOf(forker.type) ||
      !isAttackedBy(board, square, target.color)
    );
  });
  return targets.length >= 2 ? targets : [];
}

/** `true` quando, se o adversario passasse a vez, haveria mate em um. */
function threatensMate(move: AppliedMove): boolean {
  const fields = move.fenAfter.split(' ');
  if (move.san.endsWith('+') || move.san.endsWith('#')) {
    return false;
  }
  fields[1] = move.color;
  fields[3] = '-';
  return chessRules
    .createGame({ fen: fields.join(' ') })
    .legalMoves()
    .some((next) => next.san.endsWith('#'));
}

/** A ameaca que o lance cria, em palavras, ou `null`. */
export function threatOf(move: AppliedMove): string | null {
  if (threatensMate(move)) {
    return 'uma ameaça de mate';
  }
  const board = boardOf(move.fenAfter);
  if (forkTargets(move).length > 0 && !isHanging(board, move.to)) {
    return 'um garfo';
  }
  const tactic = findTactic(move);
  if (tactic !== null) {
    return tactic.label;
  }
  return offeredCp(move) > 0 ? 'um sacrifício' : null;
}
