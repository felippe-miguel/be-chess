/**
 * Linha alternativa do review (M11): um ramo linear que sai de uma posicao da
 * partida e vive so na aba (ADR-038). Puro e testavel em Node (ADR-008).
 */
import { chessRules } from '@bechess/chess-core';
import type { AppliedMove, Fen, MoveInput, San } from '@bechess/chess-core';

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

/**
 * O ramo de uma linha pronta, com o cursor no primeiro lance para ser seguida
 * passo a passo. Para no primeiro lance ilegal; `null` se nenhum valer.
 */
export function variationFromLine(baseFen: Fen, line: readonly San[]): Variation | null {
  const game = chessRules.createGame({ fen: baseFen });
  const moves: AppliedMove[] = [];
  for (const san of line) {
    const applied = game.move(san);
    if (applied === null) {
      break;
    }
    moves.push(applied);
  }
  return moves.length === 0 ? null : { moves, cursor: 1 };
}
