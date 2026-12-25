/** Lista de partidas com "Abrir", paginada na tela. */
import { useState } from 'react';

import type { GameDto } from '../../services/api.js';
import { GameSummary } from './GameSummary.js';

const PAGE = 10;

interface GameListProps {
  games: readonly GameDto[];
  onOpenGame(id: string): void;
}

export function GameList({ games, onOpenGame }: GameListProps) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(games.length / PAGE));
  const current = Math.min(page, pages - 1);

  if (games.length === 0) {
    return <p className="panel-section-note">Nenhuma partida.</p>;
  }

  return (
    <>
      <ul className="history-list">
        {games.slice(current * PAGE, (current + 1) * PAGE).map((game) => (
          <li key={game.id} className="history-row">
            <div className="history-row-info">
              <GameSummary game={game} />
            </div>
            <button type="button" onClick={() => onOpenGame(game.id)}>
              Abrir
            </button>
          </li>
        ))}
      </ul>
      {pages > 1 ? (
        <div className="pager">
          <button
            type="button"
            disabled={current === 0}
            onClick={() => {
              setPage(current - 1);
            }}
          >
            Anterior
          </button>
          <span>
            {current + 1} de {pages}
          </span>
          <button
            type="button"
            disabled={current === pages - 1}
            onClick={() => {
              setPage(current + 1);
            }}
          >
            Próxima
          </button>
        </div>
      ) : null}
    </>
  );
}
