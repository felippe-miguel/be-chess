/** O treino com os proprios erros, um depois do outro, a partir da lista. */
import { useState } from 'react';

import { withFigurines } from '../review/candidates.js';
import { CLASSIFICATION_DISPLAY } from '../review/classification.js';
import { explainMove } from '../review/coach.js';
import { ExerciseView } from './ExerciseView.js';
import { moveNumberLabel, type MistakeExercise } from './mistakes.js';
import { isSolved, type StudyProgress } from './progress.js';

interface MistakeTrainingProps {
  queue: readonly MistakeExercise[];
  /** Indice do primeiro exercicio. */
  start: number;
  progress: StudyProgress;
  onResult(itemId: string, solved: boolean): void;
  /** Volta para a lista; tambem depois do ultimo. */
  onExit(): void;
}

export function MistakeTraining({
  queue,
  start,
  progress,
  onResult,
  onExit,
}: MistakeTrainingProps) {
  const [index, setIndex] = useState(start);
  const current = queue[index];

  if (current === undefined) {
    return null;
  }

  const { review, analyses } = current;
  const explanation = explainMove(review, analyses);

  return (
    <ExerciseView
      key={current.itemId}
      exercise={current}
      title={`Seus erros · ${index + 1} de ${queue.length}`}
      onResult={(solved) => onResult(current.itemId, solved)}
      onNext={() => {
        if (index + 1 < queue.length) {
          setIndex(index + 1);
        } else {
          onExit();
        }
      }}
      explanation={
        <>
          {explanation === null ? null : <p>{explanation.reason}</p>}
          {explanation?.detail == null ? null : <p>{explanation.detail}</p>}
          <a href={`#/partidas/${encodeURIComponent(current.gameId)}`}>
            Abrir a partida (lance {Math.ceil(review.ply / 2)})
          </a>
        </>
      }
    >
      <p>
        Partida de {new Date(current.playedAt).toLocaleDateString('pt-BR')}: você jogou{' '}
        <strong>
          {moveNumberLabel(review)} {withFigurines(review.san, review.color)}
        </strong>
        , que {CLASSIFICATION_DISPLAY[review.classification].phrase}. Ache um lance
        melhor.
      </p>
      {isSolved(progress, current.itemId) ? <p>Já resolvido.</p> : null}
      <button type="button" className="history-link" onClick={onExit}>
        Voltar à lista
      </button>
    </ExerciseView>
  );
}
