/**
 * Contagem de material. Centipeao de avaliacao nao serve para isso: a engine ja
 * embutiu a compensacao no numero.
 *
 * Puro e testavel em Node (ADR-008).
 */
import type { Color, Fen } from '@chesslab/chess-core';

/**
 * Valor das pecas em centipeoes. Os valores de sempre — o que se mede aqui e
 * "entregou uma peca?", nao a avaliacao da posicao, que e trabalho da engine.
 * O rei nao entra: ele nunca sai do tabuleiro.
 */
export const PIECE_VALUE_CP: Readonly<Record<string, number>> = {
  p: 100,
  n: 300,
  b: 300,
  r: 500,
  q: 900,
};

/** Material de `color` na posicao, em centipeoes. */
export function materialCp(fen: Fen, color: Color): number {
  const placement = fen.split(' ')[0] ?? '';
  let total = 0;
  for (const char of placement) {
    const value = PIECE_VALUE_CP[char.toLowerCase()];
    if (value === undefined) {
      continue;
    }
    const isWhitePiece = char === char.toUpperCase();
    if (isWhitePiece === (color === 'w')) {
      total += value;
    }
  }
  return total;
}

/** Saldo de material de `color` (positivo = `color` tem mais). */
export function materialBalanceCp(fen: Fen, color: Color): number {
  const opponent: Color = color === 'w' ? 'b' : 'w';
  return materialCp(fen, color) - materialCp(fen, opponent);
}
