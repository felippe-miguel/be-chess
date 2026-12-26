/** O treino com os proprios erros, um depois do outro, a partir da lista. */
import { useState } from 'react';

import mistakesArt from '../../assets/study/mistakes.png';
import { withFigurines } from '../review/candidates.js';
import { CLASSIFICATION_DISPLAY } from '../review/classification.js';
import { explainCorrection, explainMove } from '../review/coach.js';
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
  const mistake = explainMove(review, analyses);
  const number = moveNumberLabel(review);

  return (
    <ExerciseView
      key={current.itemId}
      exercise={current}
      title={`Seus erros · ${index + 1} de ${queue.length}`}
      badge={mistakesArt}
      back={{ label: 'Voltar à lista', onClick: onExit }}
      context={
        <p>
          Partida de {new Date(current.playedAt).toLocaleDateString('pt-BR')}: você jogou{' '}
          <strong>
            {number} {withFigurines(review.san, review.color)}
          </strong>
          , que {CLASSIFICATION_DISPLAY[review.classification].phrase}. Ache um lance
          melhor.
        </p>
      }
      footer={
        isSolved(progress, current.itemId) ? (
          <p className="panel-section-note">Já resolvido.</p>
        ) : null
      }
      onResult={(solved) => onResult(current.itemId, solved)}
      onNext={() => {
        if (index + 1 < queue.length) {
          setIndex(index + 1);
        } else {
          onExit();
        }
      }}
      explain={(move) => (
        <>
          <p>
            Lance certo,{' '}
            <strong>
              {number} {withFigurines(move.san, move.color)}
            </strong>
            :{' '}
            {explainCorrection(move, review.ply, analyses) ?? 'Evita o erro da partida.'}
          </p>
          {/* So o motivo: o contraste com o melhor lance ja esta acima. */}
          {mistake === null ? null : (
            <p className="study-mistake">
              Lance da partida,{' '}
              <strong>
                {number} {withFigurines(review.san, review.color)}
              </strong>
              : {mistake.reason}
            </p>
          )}
          <a href={`#/partidas/${encodeURIComponent(current.gameId)}`}>
            Abrir a partida (lance {Math.ceil(review.ply / 2)})
          </a>
        </>
      )}
    />
  );
}
