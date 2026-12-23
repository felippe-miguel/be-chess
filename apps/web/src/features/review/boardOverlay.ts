/**
 * O que o review desenha **sobre o tabuleiro**: o selo da classificacao na
 * casa do lance jogado e a seta do melhor lance.
 *
 * Puro e testavel em Node (ADR-008). Recebe o review ja pronto e devolve
 * casas e cores; quem renderiza e o `BoardPanel`.
 *
 * **A seta descreve a posicao que esta na tela, nao a anterior.** Com o
 * tabuleiro no ply N, as pecas ja sao as de depois do lance N: desenhar ali a
 * alternativa ao lance N apontaria casas que nao existem mais naquela
 * posicao. Entao a seta mostra o melhor lance **a partir** da posicao
 * exibida — voltar um lance e justamente o gesto que revela "o que teria sido
 * melhor" no lugar do erro, com as pecas no lugar certo.
 *
 * A excecao e o `previewMove`, um lance que o usuario apontou no painel: o
 * resumo do lance usa isso para mostrar o jogado e o que era melhor (ADR-035).
 */
import { parseUci } from '@chesslab/chess-core';
import type { Square, Uci } from '@chesslab/chess-core';

import type { MoveClassification } from './classification.js';
import type { MoveReview, PositionAnalysis } from './reviewModel.js';

/** Selo de classificacao ancorado numa casa. */
export interface ClassificationMark {
  readonly square: Square;
  readonly classification: MoveClassification;
}

/** Seta do melhor lance, nas casas de origem e destino. */
export interface BestMoveArrow {
  readonly from: Square;
  readonly to: Square;
}

export interface BoardOverlay {
  /** Classificacao do lance que **produziu** a posicao exibida. */
  readonly mark: ClassificationMark | null;
  /** Melhor lance **na** posicao exibida. */
  readonly arrow: BestMoveArrow | null;
}

const EMPTY: BoardOverlay = { mark: null, arrow: null };

export interface BoardOverlayInput {
  readonly reviews: readonly MoveReview[];
  readonly analyses: readonly PositionAnalysis[];
  readonly viewPly: number;
  /** `false` esconde a seta sem apagar o selo. */
  readonly showBestMove: boolean;
  /**
   * Lance apontado no painel: candidato clicado ou lance do resumo sob o
   * mouse. Tem prioridade sobre o melhor lance e ignora `showBestMove`: e um
   * pedido explicito de ver aquela seta, inclusive com o preview desligado.
   */
  readonly previewMove?: Uci | null;
}

/**
 * O selo e a seta do ply exibido. Sem review, sem nada: o tabuleiro continua
 * como era antes da analise.
 */
export function boardOverlay({
  reviews,
  analyses,
  viewPly,
  showBestMove,
  previewMove = null,
}: BoardOverlayInput): BoardOverlay {
  if (reviews.length === 0 && analyses.length === 0) {
    return EMPTY;
  }

  const review = reviews.find((candidate) => candidate.ply === viewPly);
  const analysis = analyses.find((candidate) => candidate.ply === viewPly);

  const bestMove = analysis?.bestMove ?? null;
  const arrowMove = previewMove ?? (showBestMove ? bestMove : null);

  return {
    // O selo vai na casa de destino: e onde a peca jogada esta agora.
    mark: review === undefined ? null : destinationOf(review.uci, review.classification),
    arrow: arrowMove === null ? null : arrowOf(arrowMove),
  };
}

function destinationOf(
  uci: Uci,
  classification: MoveClassification,
): ClassificationMark | null {
  const parsed = parseUci(uci);
  return parsed === null ? null : { square: parsed.to, classification };
}

function arrowOf(uci: Uci): BestMoveArrow | null {
  const parsed = parseUci(uci);
  return parsed === null ? null : { from: parsed.from, to: parsed.to };
}
