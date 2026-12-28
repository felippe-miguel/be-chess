/**
 * O que a coluna de review mostra enquanto se explora uma linha alternativa:
 * a linha jogada e os melhores lances da posicao. Sem classificacao (ADR-038).
 */
import type { Uci } from '@bechess/chess-core';

import { formatLine, withFigurines } from './candidates.js';
import { CandidateMoves } from './ReviewPanel.js';
import type { PositionAnalysis } from './reviewModel.js';
import type { Variation } from './variation.js';

interface VariationPanelProps {
  variation: Variation;
  analysis: PositionAnalysis | undefined;
  failed: boolean;
  showBestMove: boolean;
  onShowBestMoveChange: (showBestMove: boolean) => void;
  previewMove: Uci | null;
  onPreviewMoveChange: (previewMove: Uci | null) => void;
  onPlayMove: (uci: Uci) => void;
  goTo: (cursor: number) => void;
  /** Falso no modo Mentor, que nao mostra numeros de avaliacao. */
  showEvaluation?: boolean;
}

export function VariationPanel({
  variation,
  analysis,
  failed,
  showBestMove,
  onShowBestMoveChange,
  previewMove,
  onPreviewMoveChange,
  onPlayMove,
  goTo,
  showEvaluation = true,
}: VariationPanelProps) {
  return (
    <section className="review-panel">
      <label className="review-toggle">
        <input
          type="checkbox"
          checked={showBestMove}
          onChange={(event) => {
            onShowBestMoveChange(event.target.checked);
          }}
        />
        Mostrar a seta do melhor lance no tabuleiro
      </label>

      <div className="variation-line">
        {variation.moves.map((move, index) => (
          <button
            key={index}
            type="button"
            aria-current={variation.cursor === index + 1}
            onClick={() => {
              goTo(index + 1);
            }}
          >
            {index > 0 && move.color === 'b'
              ? withFigurines(move.san, 'b')
              : formatLine(move.fenBefore, [move.san])}
          </button>
        ))}
      </div>

      {failed ? (
        <p className="review-error">Não foi possível analisar esta posição.</p>
      ) : null}

      <CandidateMoves
        fen={analysis?.fen ?? null}
        candidates={analysis?.candidates ?? []}
        reserveSpace={analysis === undefined && !failed}
        previewMove={previewMove}
        onPreviewMoveChange={onPreviewMoveChange}
        onPlayMove={onPlayMove}
        showEvaluation={showEvaluation}
      />
    </section>
  );
}
