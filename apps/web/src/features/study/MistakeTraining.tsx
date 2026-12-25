/** "Treinar com os seus erros", carregando as partidas em paginas. */
import { useEffect, useRef, useState } from 'react';

import type { AccountDto, ApiClient } from '../../services/api.js';
import { withFigurines } from '../review/candidates.js';
import { CLASSIFICATION_DISPLAY } from '../review/classification.js';
import { explainMove } from '../review/coach.js';
import { fetchOpeningBook } from '../review/openingBookSource.js';
import { ExerciseView } from './ExerciseView.js';
import { buildMistakeExercises, type MistakeExercise } from './mistakes.js';
import { isSolved, unresolvedFirst, type StudyProgress } from './progress.js';

/** O maximo que a API aceita. */
const PAGE_SIZE = 20;

interface MistakeTrainingProps {
  client: ApiClient;
  account: AccountDto;
  progress: StudyProgress;
  onResult(itemId: string, solved: boolean): void;
}

export function MistakeTraining({
  client,
  account,
  progress,
  onResult,
}: MistakeTrainingProps) {
  const [queue, setQueue] = useState<readonly MistakeExercise[]>([]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<'loading' | 'more' | 'all' | 'failed'>('loading');
  const offset = useRef(0);
  const loading = useRef(false);

  function loadPage(): void {
    if (loading.current) {
      return;
    }
    loading.current = true;
    setStatus('loading');
    Promise.all([
      client.listTrainingGames({ limit: PAGE_SIZE, offset: offset.current }),
      fetchOpeningBook(),
    ])
      .then(([games, book]) => {
        offset.current += games.length;
        const found = buildMistakeExercises(games, account.importNames, book);
        setQueue((current) => [...current, ...unresolvedFirst(found, progress)]);
        setStatus(games.length < PAGE_SIZE ? 'all' : 'more');
      })
      .catch(() => setStatus('failed'))
      .finally(() => {
        loading.current = false;
      });
  }

  useEffect(loadPage, []);

  const current = queue[index];
  const loadMore =
    status === 'more' || status === 'failed' ? (
      <button type="button" className="history-link" onClick={loadPage}>
        {status === 'failed' ? 'Tentar de novo' : 'Carregar partidas mais antigas'}
      </button>
    ) : null;

  if (current === undefined) {
    return (
      <div className="profile-card">
        <p>
          {status === 'loading'
            ? 'Carregando...'
            : status === 'failed'
              ? 'Não foi possível carregar as partidas.'
              : 'Nenhum erro para treinar por aqui. Analise suas partidas terminadas; nas importadas, informe no perfil o seu nome no PGN.'}
        </p>
        {loadMore}
      </div>
    );
  }

  const { review, analyses } = current;
  const explanation = explainMove(review, analyses);
  const moveNumber = Math.ceil(review.ply / 2);

  return (
    <ExerciseView
      key={current.itemId}
      exercise={current}
      title={`Seus erros · ${index + 1} de ${queue.length}`}
      onResult={(solved) => onResult(current.itemId, solved)}
      onNext={() => setIndex((index + 1) % queue.length)}
      explanation={
        <>
          {explanation === null ? null : <p>{explanation.reason}</p>}
          {explanation?.detail == null ? null : <p>{explanation.detail}</p>}
          <a href={`#/partidas/${encodeURIComponent(current.gameId)}`}>
            Abrir a partida (lance {moveNumber})
          </a>
        </>
      }
    >
      <p>
        Partida de {new Date(current.playedAt).toLocaleDateString('pt-BR')}: você jogou{' '}
        <strong>
          {moveNumber}
          {review.color === 'w' ? '.' : '...'} {withFigurines(review.san, review.color)}
        </strong>
        , que {CLASSIFICATION_DISPLAY[review.classification].phrase}. Ache um lance
        melhor.
      </p>
      {isSolved(progress, current.itemId) ? <p>Já resolvido antes.</p> : null}
      {loadMore}
    </ExerciseView>
  );
}
