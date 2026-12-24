/**
 * Taticas visiveis no tabuleiro depois de um lance: cravada, raio X, ataque
 * descoberto e peca presa. Geometria, sem engine (ADR-008); quem decide se a
 * tatica rendeu alguma coisa e o coach, pela linha da analise.
 */
import { chessRules } from '@chesslab/chess-core';
import type { AppliedMove, Color, PieceType, Square } from '@chesslab/chess-core';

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

export function boardOf(fen: string): Board {
  return chessRules.createGame({ fen }).board();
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

/** `true` quando a peca de `from` pode tomar em `to` sem expor o proprio rei. */
function canCapture(board: Board, from: Square, to: Square): boolean {
  const piece = pieceAt(board, from);
  if (piece === null || !attackedSquares(board, from).includes(to)) {
    return false;
  }
  const next = moved(board, from, to);
  const king = ALL_SQUARES.find((square) => {
    const candidate = pieceAt(next, square);
    return candidate?.type === 'k' && candidate.color === piece.color;
  });
  return (
    king === undefined ||
    !ALL_SQUARES.some((square) => {
      const enemy = pieceAt(next, square);
      return (
        enemy !== null &&
        enemy.color !== piece.color &&
        attackedSquares(next, square).includes(king)
      );
    })
  );
}

/** As casas das pecas de `color` que podem de fato tomar em `square`. */
function capturers(board: Board, square: Square, color: Color): readonly Square[] {
  return ALL_SQUARES.filter(
    (from) => pieceAt(board, from)?.color === color && canCapture(board, from, square),
  );
}

/** `true` quando ha recaptura legal depois que a peca de `from` toma em `square`. */
function canRecapture(board: Board, from: Square, square: Square): boolean {
  const owner = pieceAt(board, square)?.color ?? 'w';
  return capturers(moved(board, from, square), square, owner).length > 0;
}

/**
 * Algum atacante a ganha: porque vale menos que ela ou porque, tomando, nao ha
 * recaptura legal. Atacante e defensor cravados nao contam.
 */
export function isHanging(board: Board, square: Square): boolean {
  const piece = pieceAt(board, square);
  if (piece === null) {
    return false;
  }
  const enemy: Color = piece.color === 'w' ? 'b' : 'w';
  return capturers(board, square, enemy).some(
    (from) =>
      valueOf(pieceAt(board, from)?.type ?? 'k') < valueOf(piece.type) ||
      !canRecapture(board, from, square),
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
}

/** A tatica que o lance montou, ou `null`. */
export function findTactic(move: AppliedMove): Tactic | null {
  const board = boardOf(move.fenAfter);
  return (
    findDiscovered(move, board) ?? findLineTactic(move, board) ?? findTrapped(move, board)
  );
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
      };
    }
  }
  return null;
}

/** Peca atacada pelo lance e sem nenhuma casa segura para onde ir. */
function findTrapped(move: AppliedMove, board: Board): Tactic | null {
  const position = chessRules.createGame({ fen: move.fenAfter });
  if (move.san.endsWith('+') || move.san.endsWith('#')) {
    return null;
  }
  const escapes = position.legalMoves();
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
    return escapes
      .filter((escape) => escape.from === square)
      .every((escape) => {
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
  };
}

function isSlider(type: PieceType): boolean {
  return type === 'b' || type === 'r' || type === 'q';
}
