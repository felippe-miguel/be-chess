/**
 * Linha alternativa do review (M11): um ramo linear que sai de uma posicao da
 * partida e vive so na aba (ADR-038). Puro e testavel em Node (ADR-008).
 */
import { chessRules } from '@chesslab/chess-core';
import type { AppliedMove, Fen, MoveInput } from '@chesslab/chess-core';

export interface Variation {
  readonly moves: readonly AppliedMove[];
  /** Quantos lances do ramo estao no tabuleiro; 0 e a posicao de onde ele saiu. */
  readonly cursor: number;
}

export function variationFen(baseFen: Fen, variation: Variation | null): Fen {
  return variation?.moves[variation.cursor - 1]?.fenAfter ?? baseFen;
}

/**
 * Joga um lance na posicao exibida do ramo, criando o ramo se ainda nao houver.
 * Repetir o proximo lance so avanca, preservando o resto da linha; um lance
 * diferente descarta o que vinha depois. `null` se o lance for ilegal.
 */
export function playInVariation(
  baseFen: Fen,
  variation: Variation | null,
  input: MoveInput,
): Variation | null {
  const game = chessRules.createGame({ fen: variationFen(baseFen, variation) });
  const applied = game.move(input);
  if (applied === null) {
    return null;
  }
  const moves = variation?.moves ?? [];
  const cursor = variation?.cursor ?? 0;
  if (moves[cursor]?.uci === applied.uci) {
    return { moves, cursor: cursor + 1 };
  }
  return { moves: [...moves.slice(0, cursor), applied], cursor: cursor + 1 };
}
