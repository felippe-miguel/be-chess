/** A ala de estudos (`#/estudos/:item`): recomendado, licoes e treino com os erros. */
import { useEffect, useState } from 'react';

import type { AccountDto, ApiClient, GameDto } from '../../services/api.js';
import { LessonView } from './LessonView.js';
import { Crumbs } from './Crumbs.js';
import { LESSONS, MISTAKES_ITEM, type Lesson } from './lessons.js';
import { MistakesView } from './MistakesView.js';
import { playerPatterns } from './patterns.js';
import {
  percentSolved,
  toProgress,
  withAttempt,
  type StudyProgress,
} from './progress.js';
import { fetchPuzzles, type PuzzleSet } from './puzzles.js';
import { recommendLessons } from './recommend.js';
import { dueReviews, REVIEW_ITEM } from './review.js';
import { ReviewSession } from './ReviewSession.js';
import { StudyHub } from './StudyHub.js';
import { useInsightBackfill } from './useInsightBackfill.js';

/** O maximo da API: os padroes pedem 20 partidas analisadas. */
const LISTED_GAMES = 100;
/** A janela do recomendado. */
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
  const backfill = useInsightBackfill(client, account, recent);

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
      .listPlayerGames(account.id, { limit: LISTED_GAMES })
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
  const recommended = recommendLessons(
    recent.slice(0, RECENT_GAMES),
    account.importNames,
    LESSONS,
  );
  const patterns = playerPatterns(backfill.games, account.importNames);
  const withReason = recommended.lessons.filter((entry) => entry.reason !== null);
  const suggestions = (withReason.length > 0 ? withReason : recommended.lessons).slice(
    0,
    RECOMMENDED,
  );

  function percentOf(lessons: readonly Lesson[]): number {
    return percentSolved(
      progress ?? new Map(),
      lessons.flatMap((entry) => exercisesOf(entry).map((exercise) => exercise.itemId)),
    );
  }

  const dueCount = dueReviews(progress, puzzles ?? new Map(), Date.now()).length;

  return (
    <div className="history-view history-view-wide study-view">
      {open === MISTAKES_ITEM ? (
        <Crumbs path={['Seus erros']} onBack={() => onOpen(null)} />
      ) : null}

      {warning !== null ? <p className="history-row-error">{warning}</p> : null}

      {open === MISTAKES_ITEM ? (
        <MistakesView
          client={client}
          account={account}
          progress={progress}
          onResult={record}
        />
      ) : open === REVIEW_ITEM && puzzles !== null ? (
        <ReviewSession
          progress={progress}
          puzzles={puzzles}
          onResult={record}
          onExit={() => onOpen(null)}
        />
      ) : lesson !== undefined ? (
        <LessonView
          key={lesson.id}
          lesson={lesson}
          exercises={exercisesOf(lesson)}
          progress={progress}
          onResult={record}
          onExit={() => onOpen(null)}
        />
      ) : (
        <>
          {puzzles === null ? (
            <p className="history-row-error">Não foi possível carregar os exercícios.</p>
          ) : null}
          <StudyHub
            suggestions={suggestions}
            patterns={patterns}
            reading={backfill.progress}
            note={
              withReason.length > 0
                ? null
                : recommended.personalized
                  ? 'Seus erros recentes não apontam para uma lição específica. Os mates básicos são sempre um bom começo.'
                  : 'Comece pelos mates básicos. Analise suas partidas para a trilha se ajustar aos seus erros.'
            }
            percentOf={percentOf}
            onOpen={onOpen}
            onOpenMistakes={() => onOpen(MISTAKES_ITEM)}
            dueReviewCount={dueCount}
            onOpenReview={() => onOpen(REVIEW_ITEM)}
          />
        </>
      )}
    </div>
  );
}
