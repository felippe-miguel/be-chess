/** A ala de estudos (`#/estudos/:item`): recomendado, licoes e treino com os erros. */
import { useEffect, useState } from 'react';

import type { AccountDto, ApiClient, GameDto } from '../../services/api.js';
import { LessonView } from './LessonView.js';
import {
  LESSONS,
  MISTAKES_ITEM,
  TRACK_LABELS,
  type Lesson,
  type Track,
} from './lessons.js';
import { MistakesView } from './MistakesView.js';
import {
  percentSolved,
  toProgress,
  withAttempt,
  type StudyProgress,
} from './progress.js';
import { fetchPuzzles, type PuzzleSet } from './puzzles.js';
import { recommendLessons } from './recommend.js';

const RECENT_GAMES = 30;
const RECOMMENDED = 3;

interface StudyViewProps {
  client: ApiClient;
  account: AccountDto;
  /** `null` e o indice; senao `MISTAKES_ITEM` ou o id de uma licao. */
  open: string | null;
  onOpen(item: string | null): void;
}

export function StudyView({ client, account, open, onOpen }: StudyViewProps) {
  const [puzzles, setPuzzles] = useState<PuzzleSet | null | undefined>(undefined);
  const [progress, setProgress] = useState<StudyProgress | null>(null);
  const [recent, setRecent] = useState<readonly GameDto[] | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    void fetchPuzzles().then(setPuzzles);
    client.listStudyItems().then(
      (items) => setProgress(toProgress(items)),
      () => {
        setProgress(new Map());
        setWarning('Não foi possível carregar o seu progresso.');
      },
    );
    client
      .listPlayerGames(account.id, { limit: RECENT_GAMES })
      .then(setRecent, () => setRecent([]));
  }, [client, account.id]);

  if (progress === null || recent === null || puzzles === undefined) {
    return <p className="history-empty">Carregando...</p>;
  }

  function record(itemId: string, solved: boolean): void {
    setProgress((current) =>
      withAttempt(current ?? new Map(), itemId, solved, new Date().toISOString()),
    );
    // Falhou: o exercicio segue, so o progresso nao fica gravado.
    client.recordStudyAttempt(itemId, solved).then(
      () => setWarning(null),
      () => setWarning('Não foi possível salvar o progresso.'),
    );
  }

  const exercisesOf = (lesson: Lesson) => puzzles?.get(lesson.id) ?? [];
  const lesson = LESSONS.find((candidate) => candidate.id === open);
  const recommended = recommendLessons(recent, account.importNames, LESSONS);
  const withReason = recommended.lessons.filter((entry) => entry.reason !== null);
  const suggestions = (withReason.length > 0 ? withReason : recommended.lessons).slice(
    0,
    RECOMMENDED,
  );

  function lessonButton(entry: Lesson, reason: string | null = null) {
    const percent = percentSolved(
      progress ?? new Map(),
      exercisesOf(entry).map((exercise) => exercise.itemId),
    );
    return (
      <button
        key={entry.id}
        type="button"
        className="study-item"
        onClick={() => onOpen(entry.id)}
      >
        <span>
          {entry.title}
          {reason === null ? null : <small>{reason}</small>}
        </span>
        <span>{percent}%</span>
      </button>
    );
  }

  return (
    <div className="history-view study-view">
      <header className="history-header">
        <h2>Estudos</h2>
        {open === null ? null : (
          <button type="button" onClick={() => onOpen(null)}>
            Todos os estudos
          </button>
        )}
      </header>

      {warning !== null ? <p className="history-row-error">{warning}</p> : null}

      {open === MISTAKES_ITEM ? (
        <MistakesView
          client={client}
          account={account}
          progress={progress}
          onResult={record}
        />
      ) : lesson !== undefined ? (
        <LessonView
          key={lesson.id}
          lesson={lesson}
          exercises={exercisesOf(lesson)}
          progress={progress}
          onResult={record}
        />
      ) : (
        <>
          <div className="profile-card">
            <h3>Seus erros</h3>
            <p>
              As posições das suas partidas analisadas em que havia algo melhor, para
              treinar até resolver.
            </p>
            <button type="button" onClick={() => onOpen(MISTAKES_ITEM)}>
              Ver erros
            </button>
          </div>

          <div className="profile-card">
            <h3>Recomendado para você</h3>
            {withReason.length > 0 ? null : (
              <p>
                {recommended.personalized
                  ? 'Seus erros recentes não apontam para uma lição específica. Os mates básicos são sempre um bom começo.'
                  : 'Comece pelos mates básicos. Analise suas partidas para a trilha se ajustar aos seus erros.'}
              </p>
            )}
            {suggestions.map((entry) => lessonButton(entry.lesson, entry.reason))}
          </div>

          {puzzles === null ? (
            <p className="history-row-error">Não foi possível carregar os exercícios.</p>
          ) : null}

          {(Object.keys(TRACK_LABELS) as Track[]).map((track) => (
            <div key={track} className="profile-card">
              <h3>{TRACK_LABELS[track]}</h3>
              {LESSONS.filter((entry) => entry.track === track).map((entry) =>
                lessonButton(entry),
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
