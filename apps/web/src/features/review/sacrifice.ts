/**
 * Quanto material o lance entregou — a metade que falta para reconhecer um
 * sacrificio (`Brilliant`).
 *
 * Centipeao de avaliacao nao serve para isso: a engine ja embutiu a compensacao
 * do sacrificio no numero, entao um sacrificio **sao** mede quase zero de perda
 * e fica indistinguivel de um lance tranquilo. Material e uma contagem a parte,
 * e e ela que diz "aqui foi entregue uma peca".
 *
 * Puro e testavel em Node (ADR-008): le FEN e aplica lance pelas regras, sem
 * conhecer React nem engine.
 */
import { chessRules, parseUci } from '@chesslab/chess-core';
import type { Color, Fen, Uci } from '@chesslab/chess-core';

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

export interface SacrificeInput {
  /** Posicao antes do lance analisado. */
  readonly fenBefore: Fen;
  /** Posicao depois dele. */
  readonly fenAfter: Fen;
  /** Quem jogou. */
  readonly color: Color;
  /** Melhor resposta do adversario, segundo a engine. */
  readonly opponentBest: Uci | null;
}

/**
 * Quanto material quem jogou perde, em centipeoes, **depois da melhor resposta
 * do adversario**. Negativo ou zero quando nao houve entrega.
 *
 * Olhar so a posicao imediatamente depois do lance nao serve: no momento do
 * sacrificio a peca ainda esta no tabuleiro, e o saldo nao mudou. A entrega so
 * aparece quando o adversario aceita — por isso a conta inclui a resposta.
 *
 * **A resposta usada e a melhor do adversario, uma so.** Se a engine prefere
 * recusar o sacrificio, o saldo nao cai e o lance nao conta como sacrificio.
 * E conservador de proposito: sacrificio recusado continua sendo um bom lance,
 * e um rotulo a mais sem a entrega no tabuleiro seria rotulo gratis.
 *
 * `null` quando nao da para medir: resposta ausente (posicao terminal), lance
 * que as regras recusam ou posicao que nem carrega. O material e um detalhe do
 * rotulo, nao o review: posicao que nao abre vira lance sem `brilliant`, nao
 * uma tela quebrada.
 */
export function sacrificedCp(input: SacrificeInput): number | null {
  if (input.opponentBest === null) {
    return null;
  }
  const reply = parseUci(input.opponentBest);
  if (reply === null) {
    return null;
  }

  try {
    const position = chessRules.createGame({ fen: input.fenAfter });
    if (position.move(reply) === null) {
      return null;
    }
    const after = position.snapshot().fen;

    const before = materialBalanceCp(input.fenBefore, input.color);
    return before - materialBalanceCp(after, input.color);
  } catch {
    return null;
  }
}
