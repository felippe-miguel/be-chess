/** Uma licao: texto, exemplos no tabuleiro e os exercicios. */
import { useEffect, useState } from 'react';

import { parseUci } from '@bechess/chess-core';

import forkArt from '../../assets/study/fork.png';
import { BoardPanel } from '../game/BoardPanel.js';
import { useChessGame } from '../game/useChessGame.js';
import { Icon } from '../ui/Icon.js';
import { Crumbs } from './Crumbs.js';
import type { Exercise } from './exercise.js';
import { ExerciseView } from './ExerciseView.js';
import { TRACK_LABELS, type Lesson, type LessonExample } from './lessons.js';
import { isSolved, resumeIndex, type StudyProgress } from './progress.js';
import { TRACK_ART, TRACK_BADGES } from './trackArt.js';

/** Licoes com desenho proprio; as outras usam o da trilha. */
const LESSON_ART: Readonly<Record<string, string>> = { garfo: forkArt };

/** Laranja: se destaca no verde e nas casas claras. */
const ARROW = '#ff9f1a';

function ExampleView({ example, number }: { example: LessonExample; number: number }) {
  const game = useChessGame();

  useEffect(() => {
    game.loadHistory(example.fen, example.moves);
    game.goToPly(0);
    game.setOrientation(example.fen.split(' ')[1] === 'b' ? 'black' : 'white');
  }, []);

  const next = parseUci(example.moves[game.viewPly] ?? '');

  return (
    <figure className="profile-card study-example">
      <h3>Exemplo {number}</h3>
      <div className="study-example-board">
        <BoardPanel
          game={game}
          canHumanMove={() => false}
          arrowColor={ARROW}
          overlay={{
            mark: null,
            arrow: next === null ? null : { from: next.from, to: next.to },
          }}
        />
        <figcaption>{example.caption}</figcaption>
      </div>
      <div className="study-example-actions">
        <button type="button" disabled={game.viewPly === 0} onClick={game.prev}>
          <Icon name="back" />
          Voltar
        </button>
        <button
          type="button"
          className="study-primary"
          disabled={game.isLive}
          onClick={game.next}
        >
          <Icon name="play" />
          Ver lance
        </button>
      </div>
    </figure>
  );
}

interface LessonViewProps {
  lesson: Lesson;
  exercises: readonly Exercise[];
  progress: StudyProgress;
  onResult(itemId: string, solved: boolean): void;
  /** Volta ao indice dos estudos. */
  onExit(): void;
}

export function LessonView({
  lesson,
  exercises,
  progress,
  onResult,
  onExit,
}: LessonViewProps) {
  const [index, setIndex] = useState<number | null>(null);
  const current = index === null ? undefined : exercises[index];
  const itemIds = exercises.map((exercise) => exercise.itemId);
  const resume = resumeIndex(itemIds, progress);
  const solved = itemIds.filter((id) => isSolved(progress, id)).length;

  if (index !== null && current !== undefined) {
    const explanation = () => setIndex(null);
    return (
      <>
        <Crumbs path={[TRACK_LABELS[lesson.track], lesson.title]} onBack={explanation} />
        <ExerciseView
          key={current.itemId}
          exercise={current}
          title={`${lesson.title} · ${index + 1} de ${exercises.length}`}
          badge={TRACK_BADGES[lesson.track]}
          back={{ label: 'Voltar à explicação', onClick: explanation }}
          footer={
            isSolved(progress, current.itemId) ? (
              <p className="panel-section-note">Já resolvido.</p>
            ) : null
          }
          onResult={(solved) => onResult(current.itemId, solved)}
          onNext={() => setIndex((index + 1) % exercises.length)}
        />
      </>
    );
  }

  return (
    <div className="study-lesson">
      <Crumbs path={[TRACK_LABELS[lesson.track]]} onBack={onExit} />
      <section className="profile-card study-lesson-intro">
        <img src={LESSON_ART[lesson.id] ?? TRACK_ART[lesson.track]} alt="" />
        <div>
          <h2>{lesson.title}</h2>
          <p>{lesson.text}</p>
          <button
            type="button"
            className="study-primary"
            disabled={exercises.length === 0}
            onClick={() => setIndex(resume)}
          >
            <Icon name="play" />
            {resume === 0
              ? `Praticar (${exercises.length} exercícios)`
              : `Continuar do ${resume + 1} de ${exercises.length}`}
          </button>
        </div>
      </section>
      {exercises.length > 0 ? (
        <section className="profile-card">
          <h3>
            Exercícios · {solved} de {exercises.length} resolvidos
          </h3>
          <ol className="study-exercise-list">
            {itemIds.map((itemId, position) => {
              const status = isSolved(progress, itemId)
                ? { tone: 'solved', label: 'Resolvido' }
                : progress.has(itemId)
                  ? { tone: 'unsolved', label: 'Tentar de novo' }
                  : { tone: 'new', label: 'Novo' };
              return (
                <li key={itemId}>
                  <button
                    type="button"
                    className={`study-exercise-${status.tone}`}
                    onClick={() => setIndex(position)}
                  >
                    <strong>{position + 1}</strong>
                    <small>{status.label}</small>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}
      <div className="study-examples">
        {lesson.examples.map((example, position) => (
          <ExampleView key={example.fen} example={example} number={position + 1} />
        ))}
      </div>
    </div>
  );
}
