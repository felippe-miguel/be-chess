/** Uma licao: texto, exemplos no tabuleiro e os exercicios. */
import { useEffect, useState } from 'react';

import { parseUci } from '@chesslab/chess-core';

import { BoardPanel } from '../game/BoardPanel.js';
import { useChessGame } from '../game/useChessGame.js';
import type { Exercise } from './exercise.js';
import { ExerciseView } from './ExerciseView.js';
import type { Lesson, LessonExample } from './lessons.js';
import { isSolved, unresolvedFirst, type StudyProgress } from './progress.js';

function ExampleView({ example }: { example: LessonExample }) {
  const game = useChessGame();

  useEffect(() => {
    game.loadHistory(example.fen, example.moves);
    game.goToPly(0);
    game.setOrientation(example.fen.split(' ')[1] === 'b' ? 'black' : 'white');
  }, []);

  const next = parseUci(example.moves[game.viewPly] ?? '');

  return (
    <figure className="study-example">
      <BoardPanel
        game={game}
        canHumanMove={() => false}
        overlay={{
          mark: null,
          arrow: next === null ? null : { from: next.from, to: next.to },
        }}
      />
      <figcaption>{example.caption}</figcaption>
      <div className="choice-row">
        <button type="button" disabled={game.viewPly === 0} onClick={game.prev}>
          Voltar
        </button>
        <button type="button" disabled={game.isLive} onClick={game.next}>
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
      <div className="profile-card">
        <h3>{lesson.title}</h3>
        <p>{lesson.text}</p>
        <button type="button" disabled={queue.length === 0} onClick={() => setIndex(0)}>
          Praticar ({queue.length} exercícios)
        </button>
      </div>
      {lesson.examples.map((example) => (
        <ExampleView key={example.fen} example={example} />
      ))}
    </div>
  );
}
