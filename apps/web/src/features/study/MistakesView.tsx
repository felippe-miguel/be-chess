/**
 * A lista dos erros do jogador, resolvidos ou nao, e o treino a partir dela. As
 * partidas chegam em paginas, so quando faltam erros para mostrar.
 */
import { useEffect, useRef, useState } from 'react';

import type { AccountDto, ApiClient } from '../../services/api.js';
import { withFigurines } from '../review/candidates.js';
import { CLASSIFICATION_DISPLAY } from '../review/classification.js';
import { ClassificationIcon } from '../review/ClassificationIcon.js';
import { fetchOpeningBook } from '../review/openingBookSource.js';
import {
  buildMistakeExercises,
  listMistakes,
  moveNumberLabel,
  type MistakeExercise,
  type MistakeFilter,
} from './mistakes.js';
import { MistakeTraining } from './MistakeTraining.js';
import { isSolved, type StudyProgress } from './progress.js';

/** O maximo de partidas por pedido que a API aceita. */
const GAMES_PAGE = 20;
/** Erros a mais na tela a cada "Mostrar mais". */
const ROWS = 20;

const FILTERS: readonly { id: MistakeFilter; label: string }[] = [
  { id: 'unresolved', label: 'Não resolvidos' },
  { id: 'all', label: 'Todos' },
];

interface MistakesViewProps {
  client: ApiClient;
  account: AccountDto;
  progress: StudyProgress;
  onResult(itemId: string, solved: boolean): void;
}

export function MistakesView({ client, account, progress, onResult }: MistakesViewProps) {
  const [found, setFound] = useState<readonly MistakeExercise[]>([]);
  const [status, setStatus] = useState<'loading' | 'more' | 'all' | 'failed'>('more');
  const [filter, setFilter] = useState<MistakeFilter>('unresolved');
  const [shown, setShown] = useState(ROWS);
  // Fila fixada na entrada do treino: resolver nao tira o exercicio da tela.
  const [training, setTraining] = useState<{
    queue: readonly MistakeExercise[];
    start: number;
  } | null>(null);
  const offset = useRef(0);
  const loading = useRef(false);

  const matching = listMistakes(found, progress, filter);
  const rows = matching.slice(0, shown);

  function loadPage(): void {
    if (loading.current) {
      return;
    }
    loading.current = true;
    setStatus('loading');
    Promise.all([
      client.listTrainingGames({ limit: GAMES_PAGE, offset: offset.current }),
      fetchOpeningBook(),
    ]).then(
      ([games, book]) => {
        loading.current = false;
        offset.current += games.length;
        const page = buildMistakeExercises(games, account.importNames, book);
        setFound((current) => [...current, ...page]);
        setStatus(games.length < GAMES_PAGE ? 'all' : 'more');
      },
      () => {
        loading.current = false;
        setStatus('failed');
      },
    );
  }

  // Uma pagina pode vir so com erros resolvidos: segue ate encher a lista.
  useEffect(() => {
    if (status === 'more' && matching.length < shown) {
      loadPage();
    }
  }, [status, matching.length, shown]);

  if (training !== null) {
    return (
      <MistakeTraining
        queue={training.queue}
        start={training.start}
        progress={progress}
        onResult={onResult}
        onExit={() => setTraining(null)}
      />
    );
  }

  return (
    <div className="profile-card">
      <h3>Seus erros</h3>
      <div className="choice-row">
        {FILTERS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === filter}
            onClick={() => {
              setFilter(id);
              setShown(ROWS);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {rows.length > 0 ? (
        <>
          <button type="button" onClick={() => setTraining({ queue: rows, start: 0 })}>
            Treinar em sequência
          </button>
          <ul className="history-list">
            {rows.map((mistake, index) => (
              <MistakeRow
                key={mistake.itemId}
                mistake={mistake}
                solved={isSolved(progress, mistake.itemId)}
                onTrain={() => setTraining({ queue: rows, start: index })}
              />
            ))}
          </ul>
        </>
      ) : null}

      {status === 'failed' ? (
        <>
          <p className="history-row-error">Não foi possível carregar as partidas.</p>
          <button type="button" className="history-link" onClick={loadPage}>
            Tentar de novo
          </button>
        </>
      ) : status === 'loading' ? (
        <p role="status">Carregando...</p>
      ) : matching.length > shown || status === 'more' ? (
        <button
          type="button"
          className="history-link"
          onClick={() => setShown(shown + ROWS)}
        >
          Mostrar mais
        </button>
      ) : found.length === 0 ? (
        <p>
          Nenhum erro por aqui. Analise suas partidas terminadas; nas importadas, informe
          no perfil o seu nome no PGN.
        </p>
      ) : rows.length === 0 ? (
        <p>Você já resolveu todos os seus erros.</p>
      ) : null}
    </div>
  );
}

function MistakeRow({
  mistake,
  solved,
  onTrain,
}: {
  mistake: MistakeExercise;
  solved: boolean;
  onTrain(): void;
}) {
  const { review } = mistake;
  return (
    <li className="history-row">
      <span className="mistake-move">
        <span className={`class-badge class-badge-${review.classification}`}>
          <ClassificationIcon classification={review.classification} />
        </span>
        <span>
          <strong>
            {moveNumberLabel(review)} {withFigurines(review.san, review.color)}
          </strong>{' '}
          · {CLASSIFICATION_DISPLAY[review.classification].label}
        </span>
      </span>
      <span className="history-row-actions">
        <span className="history-row-date">
          {solved ? 'Resolvido' : 'Não resolvido'} ·{' '}
          {new Date(mistake.playedAt).toLocaleDateString('pt-BR')}
        </span>
        <button type="button" onClick={onTrain}>
          Treinar
        </button>
      </span>
    </li>
  );
}
