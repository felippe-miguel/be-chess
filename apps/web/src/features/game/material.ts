/** Pecas capturadas, vantagem material e relogio de cada lado (puro, ADR-008). */
import { chessRules } from '@chesslab/chess-core';
import type { AppliedMove, Color, Fen, PieceType } from '@chesslab/chess-core';

export type CapturablePiece = Exclude<PieceType, 'k'>;

/** Na ordem em que aparecem na barra. */
const PIECES: readonly CapturablePiece[] = ['p', 'b', 'n', 'r', 'q'];
const INITIAL_COUNT = { p: 8, b: 2, n: 2, r: 2, q: 1 } as const;
const VALUE = { p: 1, b: 3, n: 3, r: 5, q: 9 } as const;

export interface MaterialSummary {
  /** Pecas do adversario que `color` capturou. */
  captured: { piece: CapturablePiece; count: number }[];
  /** Pontos de material a mais que `color` tem; 0 quando nao esta na frente. */
  advantage: number;
}

/**
 * Lido da posicao, e nao do historico: serve a qualquer ply e a linha
 * alternativa. Supoe o material inicial padrao.
 */
export function materialSummary(fen: Fen, color: Color): MaterialSummary {
  const counts = {
    w: { p: 0, b: 0, n: 0, r: 0, q: 0 },
    b: { p: 0, b: 0, n: 0, r: 0, q: 0 },
  };
  for (const piece of chessRules.createGame({ fen }).board().flat()) {
    if (piece !== null && piece.type !== 'k') {
      counts[piece.color][piece.type] += 1;
    }
  }

  const left = counts[color === 'w' ? 'b' : 'w'];
  // Peca alem do inicial veio de promocao: o peao dela nao foi capturado.
  const promoted = PIECES.filter((piece) => piece !== 'p').reduce(
    (sum, piece) => sum + Math.max(0, left[piece] - INITIAL_COUNT[piece]),
    0,
  );
  const captured = PIECES.map((piece) => ({
    piece,
    count: Math.max(
      0,
      INITIAL_COUNT[piece] - left[piece] - (piece === 'p' ? promoted : 0),
    ),
  })).filter((entry) => entry.count > 0);

  const difference = PIECES.reduce(
    (sum, piece) => sum + VALUE[piece] * (counts[color][piece] - left[piece]),
    0,
  );

  return { captured, advantage: Math.max(0, difference) };
}

/** Relogio de `color` na posicao de `viewPly`: o do ultimo lance dele ate ali. */
export function clockAtPly(
  clocks: readonly (number | null)[],
  history: readonly Pick<AppliedMove, 'color'>[],
  viewPly: number,
  color: Color,
): number | null {
  for (let index = viewPly - 1; index >= 0; index -= 1) {
    if (history[index]?.color === color) {
      return clocks[index] ?? null;
    }
  }
  return null;
}
