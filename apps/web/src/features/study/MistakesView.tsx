/**
 * A lista dos erros do jogador, resolvidos ou nao, e o treino a partir dela. As
 * partidas chegam em paginas, so quando faltam erros para mostrar.
 */
import { useEffect, useRef, useState } from 'react';

import athena from '../../assets/study/athena-books.png';
import mistakesArt from '../../assets/study/mistakes.png';
import solvedIcon from '../../assets/study/solved.png';
import unsolvedIcon from '../../assets/study/unsolved.png';
import type { AccountDto, ApiClient } from '../../services/api.js';
import { formatPlayedOn } from '../history/historyRows.js';
import { withFigurines } from '../review/candidates.js';
import { CLASSIFICATION_DISPLAY } from '../review/classification.js';
import { ClassificationIcon } from '../review/ClassificationIcon.js';
import { fetchOpeningBook } from '../review/openingBookSource.js';
import { Icon } from '../ui/Icon.js';
import {
  buildMistakeExercises,
  listMistakes,
  MISTAKE_CATEGORIES,
  moveNumberLabel,
  type MistakeCategory,
  type MistakeExercise,
  type MistakeFilter,
} from './mistakes.js';
import { MistakeTraining } from './MistakeTraining.js';
import { isSolved, type StudyProgress } from './progress.js';

/** O maximo de partidas por pedido que a API aceita. */
const GAMES_PAGE = 20;
/** Erros a mais na tela a cada "Mostrar mais". */
const ROWS = 20;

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
  const [category, setCategory] = useState<MistakeCategory | null>(null);
  const [shown, setShown] = useState(ROWS);
  // Fila fixada na entrada do treino: resolver nao tira o exercicio da tela.
  const [training, setTraining] = useState<{
    queue: readonly MistakeExercise[];
    start: number;
  } | null>(null);
  const offset = useRef(0);
  const loading = useRef(false);

  const matching = listMistakes(found, progress, filter, category);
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

  function chooseCategory(next: MistakeCategory | null): void {
    setCategory(next);
    setShown(ROWS);
  }

  return (
    <>
      <header className="profile-card mistakes-hero">
        <img className="mistakes-art" src={mistakesArt} alt="" />
        <div>
          <h2>Seus erros</h2>
          <p>
            Revise as posições em que você errou e transforme os erros em aprendizado.
          </p>
        </div>
        <img className="mistakes-cat" src={athena} alt="" />
      </header>

      <div className="mistakes-filters">
        <div className="choice-row" role="group" aria-label="Categoria">
          <button
            type="button"
            aria-pressed={category === null}
            onClick={() => chooseCategory(null)}
          >
            Todos
          </button>
          {MISTAKE_CATEGORIES.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={category === id}
              onClick={() => chooseCategory(id)}
            >
              <span className="class-badge">
                <ClassificationIcon classification={id} />
              </span>
              {CLASSIFICATION_DISPLAY[id].label}
            </button>
          ))}
        </div>
        <label className="review-toggle">
          <input
            type="checkbox"
            checked={filter === 'unresolved'}
            onChange={(event) => {
              setFilter(event.target.checked ? 'unresolved' : 'all');
              setShown(ROWS);
            }}
          />
          Só não resolvidos
        </label>
        <button
          type="button"
          className="study-primary mistakes-train"
          disabled={rows.length === 0}
          onClick={() => setTraining({ queue: rows, start: 0 })}
        >
          <Icon name="play" />
          Treinar em sequência
        </button>
      </div>

      <section className="profile-card">
        {rows.length > 0 ? (
          <table className="mistakes-table">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">Lance</th>
                <th scope="col" className="mistakes-wide">
                  Categoria
                </th>
                <th scope="col">Status</th>
                <th scope="col" className="mistakes-wide">
                  Data
                </th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {rows.map((mistake, index) => {
                const { review } = mistake;
                const solved = isSolved(progress, mistake.itemId);
                const label = CLASSIFICATION_DISPLAY[review.classification].label;
                return (
                  <tr key={mistake.itemId}>
                    <td>
                      <span className="class-badge" title={label}>
                        <ClassificationIcon classification={review.classification} />
                      </span>
                    </td>
                    <td>
                      <strong>
                        {moveNumberLabel(review)}{' '}
                        {withFigurines(review.san, review.color)}
                      </strong>
                    </td>
                    <td className="mistakes-wide">{label}</td>
                    <td className={solved ? 'mistakes-solved' : 'mistakes-unsolved'}>
                      <img src={solved ? solvedIcon : unsolvedIcon} alt="" />
                      {solved ? 'Resolvido' : 'Não resolvido'}
                    </td>
                    <td className="mistakes-wide">{formatPlayedOn(mistake.playedAt)}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setTraining({ queue: rows, start: index })}
                      >
                        <Icon name="play" />
                        Treinar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}

        {status === 'failed' ? (
          <>
            <p className="history-row-error">Não foi possível carregar as partidas.</p>
            <button type="button" className="mistakes-more" onClick={loadPage}>
              Tentar de novo
            </button>
          </>
        ) : status === 'loading' ? (
          <p role="status">Carregando...</p>
        ) : matching.length > shown || status === 'more' ? (
          <button
            type="button"
            className="mistakes-more"
            onClick={() => setShown(shown + ROWS)}
          >
            Mostrar mais
          </button>
        ) : found.length === 0 ? (
          <p>
            Nenhum erro por aqui. Analise suas partidas terminadas; nas importadas,
            informe no perfil o seu nome no PGN.
          </p>
        ) : rows.length === 0 ? (
          <p>
            {category === null && filter === 'unresolved'
              ? 'Você já resolveu todos os seus erros.'
              : 'Nenhum erro neste filtro.'}
          </p>
        ) : null}
      </section>
    </>
  );
}
