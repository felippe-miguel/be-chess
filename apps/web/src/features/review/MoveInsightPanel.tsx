/** Modo Mentor: o que o lance fez, a alternativa e o conceito por tras. */
import type { ReactNode } from 'react';

import type { Color, San } from '@bechess/chess-core';

import { withFigurines } from './candidates.js';
import { pointable, type OnPoint } from './InsightChips.js';
import { InsightMark } from './InsightMark.js';
import { INSIGHTS, type Insight } from './insights.js';

export function MoveInsightPanel({
  hasReview,
  insights,
  alternative,
  opening,
  onPoint,
}: {
  /** Ha um lance analisado na tela. */
  hasReview: boolean;
  insights: readonly Insight[];
  /** `null` quando nao ha o que sugerir no lugar do lance. */
  alternative: {
    readonly san: San;
    readonly color: Color;
    readonly detail: string;
    readonly onShow: () => void;
  } | null;
  opening: ReactNode;
  onPoint: OnPoint;
}) {
  return (
    <div className="analysis-card about-move">
      <h3>Sobre este lance</h3>

      {insights.length > 0 ? (
        <section className="about-section about-does">
          <h4>O que este lance faz</h4>
          <ul>
            {insights.map((insight) => {
              const { id, text } = insight;
              const tone = INSIGHTS[id]?.tone ?? 'neutral';
              return (
                <li
                  key={id}
                  className={`insight-${tone}`}
                  {...pointable(insight, onPoint)}
                >
                  <InsightMark tone={tone} />
                  {text}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {alternative === null ? null : (
        <section className="about-section about-alternative">
          <h4>Alternativa sugerida</h4>
          <p>
            <strong>{withFigurines(alternative.san, alternative.color)}</strong>
            {alternative.detail === '' ? null : <span>{alternative.detail}</span>}
          </p>
          <button type="button" onClick={alternative.onShow}>
            Ver variante no tabuleiro
            <span aria-hidden="true">▶</span>
          </button>
        </section>
      )}

      {insights.length === 0 && alternative === null ? (
        <p className="review-verdict-pending">
          {hasReview
            ? 'Sem destaques neste lance.'
            : 'Escolha um lance analisado para ver os detalhes.'}
        </p>
      ) : null}

      {opening}
    </div>
  );
}

/** A primeira etiqueta com o que ensinar; num lance ruim, as ruins vem antes. */
export function ConceptCard({
  insights,
  isMistake,
}: {
  insights: readonly Insight[];
  isMistake: boolean;
}) {
  const teachable = insights.flatMap(({ id }) => {
    const definition = INSIGHTS[id];
    return definition === undefined || definition.concept === null ? [] : [definition];
  });
  const featured =
    (isMistake ? teachable.find(({ tone }) => tone === 'bad') : undefined) ??
    teachable[0];
  if (featured === undefined) {
    return null;
  }

  return (
    <div className="analysis-card concept-card">
      <h3>Conceito em destaque</h3>
      <h4>{featured.label}</h4>
      <p>{featured.concept}</p>
    </div>
  );
}
