/**
 * Quais casas uma peca ataca, por geometria.
 *
 * Os lances legais nao respondem isso: eles so existem para quem tem a vez, e o
 * garfo precisa saber o que a peca ameaca **logo depois** de jogar, quando a
 * vez ja e do outro lado.
 */
import type { Color, Piece, PieceType, Square } from '@chesslab/chess-core';

/** O formato de `ChessGame.board()`: da oitava fileira para a primeira. */
export type Board = readonly (readonly (Piece | null)[])[];

type Step = readonly [row: number, column: number];

const DIAGONALS: readonly Step[] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];
const STRAIGHTS: readonly Step[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const KNIGHT_JUMPS: readonly Step[] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const SLIDERS: ReadonlySet<PieceType> = new Set(['b', 'r', 'q']);

function stepsOf(piece: Piece): readonly Step[] {
  switch (piece.type) {
    case 'p':
      // As brancas sobem o tabuleiro, que aqui e diminuir a linha.
      return piece.color === 'w' ? DIAGONALS.slice(0, 2) : DIAGONALS.slice(2);
    case 'n':
      return KNIGHT_JUMPS;
    case 'b':
      return DIAGONALS;
    case 'r':
      return STRAIGHTS;
    case 'q':
    case 'k':
      return [...DIAGONALS, ...STRAIGHTS];
  }
}

function squareAt(row: number, column: number): Square {
  return `${String.fromCharCode(97 + column)}${String(8 - row)}`;
}

function positionOf(square: Square): Step {
  return [8 - Number(square[1]), square.charCodeAt(0) - 97];
}

export function pieceAt(board: Board, square: Square): Piece | null {
  const [row, column] = positionOf(square);
  return board[row]?.[column] ?? null;
}

/**
 * As casas atacadas pela peca em `square`, incluindo as ocupadas por pecas da
 * propria cor (que ela defende). Casa vazia nao ataca nada.
 */
export function attackedSquares(board: Board, square: Square): readonly Square[] {
  const piece = pieceAt(board, square);
  if (piece === null) {
    return [];
  }
  const [row, column] = positionOf(square);
  const reach = SLIDERS.has(piece.type) ? 7 : 1;

  const attacked: Square[] = [];
  for (const [rowStep, columnStep] of stepsOf(piece)) {
    for (let distance = 1; distance <= reach; distance += 1) {
      const target = board[row + rowStep * distance]?.[column + columnStep * distance];
      if (target === undefined) {
        break;
      }
      attacked.push(squareAt(row + rowStep * distance, column + columnStep * distance));
      if (target !== null) {
        break;
      }
    }
  }
  return attacked;
}

/** `true` quando alguma peca de `color` ataca a casa. */
export function isAttackedBy(board: Board, square: Square, color: Color): boolean {
  return board.some((pieces, row) =>
    pieces.some(
      (piece, column) =>
        piece?.color === color &&
        attackedSquares(board, squareAt(row, column)).includes(square),
    ),
  );
}

/**
 * Os pares de pecas em fila a partir de `square`: a primeira que a peca de linha
 * enxerga em cada direcao e a que esta atras dela.
 */
export function raysFrom(
  board: Board,
  square: Square,
): readonly (readonly [Square, Square])[] {
  const piece = pieceAt(board, square);
  if (piece === null || !SLIDERS.has(piece.type)) {
    return [];
  }
  const [row, column] = positionOf(square);
  return stepsOf(piece).flatMap(([rowStep, columnStep]) => {
    const found: Square[] = [];
    for (let distance = 1; distance <= 7 && found.length < 2; distance += 1) {
      const target = board[row + rowStep * distance]?.[column + columnStep * distance];
      if (target === undefined) {
        break;
      }
      if (target !== null) {
        found.push(squareAt(row + rowStep * distance, column + columnStep * distance));
      }
    }
    const [front, back] = found;
    return front === undefined || back === undefined ? [] : [[front, back] as const];
  });
}
