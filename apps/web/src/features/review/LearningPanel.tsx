/** Aba Aprendizado do modo Mentor: o que a partida ensina a um dos lados. */
import { useMemo, useState } from 'react';

import type { Color } from '@bechess/chess-core';

import { withFigurines } from './candidates.js';
import { learningSummary, type LearningPoint } from './learning.js';
import { moveNumberLabel } from './moveNumber.js';
import type { MoveReview, PositionAnalysis } from './reviewModel.js';

const SIDES: readonly { color: Color; label: string }[] = [
  { color: 'w', label: 'Brancas' },
  { color: 'b', label: 'Pretas' },
];

interface LearningPanelProps {
  reviews: readonly MoveReview[];
  analyses: readonly PositionAnalysis[];
  progress: { done: number; total: number };
  /** O lado em que a aba abre; quem monta usa como `key` para acompanhar. */
  playerColor: Color | null;
  onSelectPly: (ply: number) => void;
}

export function LearningPanel({
  reviews,
  analyses,
  progress,
  playerColor,
  onSelectPly,
}: LearningPanelProps) {
  const [color, setColor] = useState<Color>(playerColor ?? 'w');
  const isComplete = analyses.length > 0 && progress.done >= progress.total;
  // Percorre a partida inteira: so com a aba aberta e a analise completa.
  const summary = useMemo(
    () => (isComplete ? learningSummary(reviews, analyses, color) : null),
    [isComplete, reviews, analyses, color],
  );

  function points(list: readonly LearningPoint[]) {
    if (list.length === 0) {
      return <p className="review-verdict-pending">Nada a destacar nesta partida.</p>;
    }
    return (
      <ul>
        {list.map(({ id, text, plies }) => (
          <li key={id}>
            <span>{text}</span>
            <span className="learning-plies">
              {plies.map((ply) => {
                const review = reviews.find((candidate) => candidate.ply === ply);
                return review === undefined ? null : (
                  <button
                    key={ply}
                    type="button"
                    onClick={() => {
                      onSelectPly(ply);
                    }}
                  >
                    {moveNumberLabel(ply).trim()}
                    {withFigurines(review.san, review.color)}
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  function content() {
    if (summary === null) {
      return (
        <p className="panel-section-note">
          {analyses.length === 0
            ? 'Analise a partida para ver o que ela ensina.'
            : 'A análise ainda não está completa: o aprendizado aparece quando todos os lances forem analisados.'}
        </p>
      );
    }
    const { strengths, weaknesses, challenge } = summary;
    if (strengths.length === 0 && weaknesses.length === 0 && challenge === null) {
      return (
        <p className="panel-section-note">
          Esta partida não deu evidência suficiente para apontar um padrão deste lado.
        </p>
      );
    }
    return (
      <>
        <div className="analysis-card learning-strengths">
          <h3>Pontos fortes</h3>
          {points(strengths)}
        </div>
        <div className="analysis-card learning-weaknesses">
          <h3>Pontos para melhorar</h3>
          {points(weaknesses)}
        </div>
        {challenge === null ? null : (
          <div className="analysis-card learning-challenge">
            <h3>Desafio para a próxima partida</h3>
            <p>{challenge}</p>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="learning-panel">
      <div className="learning-sides" role="group" aria-label="Lado analisado">
        {SIDES.map((side) => (
          <button
            key={side.color}
            type="button"
            aria-pressed={side.color === color}
            onClick={() => {
              setColor(side.color);
            }}
          >
            {side.label}
          </button>
        ))}
      </div>
      {content()}
    </div>
  );
}
