/** Uma licao: texto, exemplos no tabuleiro e os exercicios. */
import { useEffect, useState } from 'react';

import { parseUci } from '@bechess/chess-core';

import endgamesArt from '../../assets/study/endgames.png';
import forkArt from '../../assets/study/fork.png';
import matesArt from '../../assets/study/mates.png';
import tacticsArt from '../../assets/study/tactics.png';
import { BoardPanel } from '../game/BoardPanel.js';
import { useChessGame } from '../game/useChessGame.js';
import { Icon } from '../ui/Icon.js';
import type { Exercise } from './exercise.js';
import { ExerciseView } from './ExerciseView.js';
import type { Lesson, LessonExample, Track } from './lessons.js';
import { isSolved, unresolvedFirst, type StudyProgress } from './progress.js';

const TRACK_ART: Readonly<Record<Track, string>> = {
  mates: matesArt,
  tactics: tacticsArt,
  endgames: endgamesArt,
};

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
}

export function LessonView({ lesson, exercises, progress, onResult }: LessonViewProps) {
  // Ordem fixada na entrada: resolver nao embaralha a fila.
  const [queue] = useState(() => unresolvedFirst(exercises, progress));
  const [index, setIndex] = useState<number | null>(null);
  const current = index === null ? undefined : queue[index];

  if (index !== null && current !== undefined) {
    return (
      <ExerciseView
        key={current.itemId}
        exercise={current}
        title={`${lesson.title} · ${index + 1} de ${queue.length}`}
        onResult={(solved) => onResult(current.itemId, solved)}
        onNext={() => setIndex((index + 1) % queue.length)}
      >
        {isSolved(progress, current.itemId) ? <p>Já resolvido antes.</p> : null}
        <button type="button" className="history-link" onClick={() => setIndex(null)}>
          Voltar à explicação
        </button>
      </ExerciseView>
    );
  }

  return (
    <div className="study-lesson">
      <section className="profile-card study-lesson-intro">
        <img src={LESSON_ART[lesson.id] ?? TRACK_ART[lesson.track]} alt="" />
        <div>
          <h2>{lesson.title}</h2>
          <p>{lesson.text}</p>
          <button
            type="button"
            className="study-primary"
            disabled={queue.length === 0}
            onClick={() => setIndex(0)}
          >
            <Icon name="play" />
            Praticar ({queue.length} exercícios)
          </button>
        </div>
      </section>
      <div className="study-examples">
        {lesson.examples.map((example, position) => (
          <ExampleView key={example.fen} example={example} number={position + 1} />
        ))}
      </div>
    </div>
  );
}
