/**
 * A sessao de revisao espacada (`REVIEW_ITEM`): a fila e fixada na entrada e
 * nao muda com o progress. Errar (ou pular sem tentar) manda o exercicio para
 * o fim; acertar tira.
 */
import { useState } from 'react';

import { Crumbs } from './Crumbs.js';
import { ExerciseView } from './ExerciseView.js';
import { TRACK_LABELS } from './lessons.js';
import type { StudyProgress } from './progress.js';
import type { PuzzleSet } from './puzzles.js';
import {
  advanceReviewQueue,
  dueReviews,
  REVIEW_BATCH,
  type DueReview,
} from './review.js';
import { TRACK_BADGES } from './trackArt.js';

interface ReviewSessionProps {
  progress: StudyProgress;
  puzzles: PuzzleSet;
  onResult(itemId: string, solved: boolean): void;
  onExit(): void;
}

export function ReviewSession({
  progress,
  puzzles,
  onResult,
  onExit,
}: ReviewSessionProps) {
  // Fixada na entrada: atualizacoes do progress (gravadas durante a sessao) nao a mudam.
  const [initial] = useState<readonly DueReview[]>(() =>
    dueReviews(progress, puzzles, Date.now()).slice(0, REVIEW_BATCH),
  );
  const [queue, setQueue] = useState<readonly DueReview[]>(initial);
  // Incrementa a cada exercicio, para a `key` ficar unica mesmo repetindo o mesmo item.
  const [turn, setTurn] = useState(0);
  const [answer, setAnswer] = useState<boolean | null>(null);

  const current = queue[0];

  if (current === undefined) {
    return (
      <>
        <Crumbs path={['Revisar']} onBack={onExit} />
        <section className="profile-card study-lesson-intro">
          <div>
            <h2>Revisar</h2>
            <p>
              {initial.length === 0
                ? 'Nada para revisar por aqui agora.'
                : 'Revisão concluída! Volte outro dia para revisar mais.'}
            </p>
            <button type="button" className="study-primary" onClick={onExit}>
              Voltar aos estudos
            </button>
          </div>
        </section>
      </>
    );
  }

  const { exercise, lesson } = current;

  function next(): void {
    setQueue((q) => advanceReviewQueue(q, answer ?? false));
    setAnswer(null);
    setTurn((t) => t + 1);
  }

  return (
    <>
      <Crumbs path={['Revisar']} onBack={onExit} />
      <ExerciseView
        key={`${exercise.itemId}:${turn}`}
        exercise={exercise}
        title={`Revisar · ${TRACK_LABELS[lesson.track]} · ${queue.length} restante${
          queue.length === 1 ? '' : 's'
        }`}
        badge={TRACK_BADGES[lesson.track]}
        back={{ label: 'Voltar aos estudos', onClick: onExit }}
        onResult={(solved) => {
          setAnswer(solved);
          onResult(exercise.itemId, solved);
        }}
        onNext={next}
      />
    </>
  );
}
