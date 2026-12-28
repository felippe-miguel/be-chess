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
import { parseUci } from '@bechess/chess-core';
import type { Square, Uci } from '@bechess/chess-core';

import type { InsightTone } from './insights.js';
import type { MoveLabel } from './moveLabel.js';
import type { HighlightAtPly } from './ReviewPanel.js';
import type { MoveReview, PositionAnalysis } from './reviewModel.js';

/** Selo de classificacao ancorado numa casa. */
export interface ClassificationMark {
  readonly square: Square;
  readonly classification: MoveLabel;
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
  /** As casas de que fala a etiqueta em foco. */
  readonly highlight?: {
    readonly squares: readonly Square[];
    readonly tone: InsightTone;
  } | null;
  /** O lance do adversario que explica a etiqueta. */
  readonly threat?: BestMoveArrow | null;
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
  /** Rotulo por ply do modo atual; sem ele, vale a categoria do review. */
  readonly labels?: ReadonlyMap<number, MoveLabel>;
  /** Destaque de uma etiqueta; so vale no ply dele. */
  readonly highlight?: HighlightAtPly | null;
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
  labels,
  highlight = null,
}: BoardOverlayInput): BoardOverlay {
  if (reviews.length === 0 && analyses.length === 0) {
    return EMPTY;
  }

  const review = reviews.find((candidate) => candidate.ply === viewPly);
  const analysis = analyses.find((candidate) => candidate.ply === viewPly);

  const bestMove = analysis?.bestMove ?? null;
  const arrowMove = previewMove ?? (showBestMove ? bestMove : null);

  // Ao vivo o painel ainda fala do lance anterior: as casas dele nao valem aqui.
  const shown = highlight?.ply === viewPly ? highlight : null;
  const threat = shown?.highlight.arrow ?? null;
  const best = arrowMove === null ? null : arrowOf(arrowMove);
  // Nas mesmas casas fica so a da ameaca: uma seta cobriria a outra.
  const covered = best?.from === threat?.from && best?.to === threat?.to;

  return {
    // O selo vai na casa de destino: e onde a peca jogada esta agora.
    mark:
      review === undefined
        ? null
        : destinationOf(review.uci, labels?.get(viewPly) ?? review.classification),
    arrow: threat !== null && covered ? null : best,
    ...(shown === null
      ? {}
      : {
          highlight: { squares: shown.highlight.squares, tone: shown.tone },
          threat,
        }),
  };
}

/**
 * As bordas do tabuleiro em que a casa encosta, das duas para onde o selo
 * transborda: ali ele seria cortado e tem de ficar dentro da casa.
 */
export function markEdges(
  square: Square,
  orientation: 'white' | 'black',
): { readonly top: boolean; readonly right: boolean } {
  const [topRank, rightFile] = orientation === 'white' ? ['8', 'h'] : ['1', 'a'];
  return { top: square.endsWith(topRank), right: square.startsWith(rightFile) };
}

/** Seta no formato do `react-chessboard`. */
export interface BoardArrow {
  readonly startSquare: string;
  readonly endSquare: string;
  readonly color: string;
}

/**
 * Tira as setas que o usuario ja desenhou com o botao direito. A biblioteca usa
 * origem e destino como `key`: duas iguais deixam uma orfa no tabuleiro, que
 * nenhuma navegacao apaga.
 */
export function withoutDrawn(
  arrows: readonly BoardArrow[],
  drawn: readonly BoardArrow[],
): BoardArrow[] {
  return arrows.filter(
    (arrow) =>
      !drawn.some(
        (other) =>
          other.startSquare === arrow.startSquare && other.endSquare === arrow.endSquare,
      ),
  );
}

function destinationOf(uci: Uci, classification: MoveLabel): ClassificationMark | null {
  const parsed = parseUci(uci);
  return parsed === null ? null : { square: parsed.to, classification };
}

function arrowOf(uci: Uci): BestMoveArrow | null {
  const parsed = parseUci(uci);
  return parsed === null ? null : { from: parsed.from, to: parsed.to };
}
