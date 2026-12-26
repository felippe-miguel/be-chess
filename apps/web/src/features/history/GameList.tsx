/** Lista de partidas com "Abrir", paginada na tela. */
import { useState } from 'react';

import type { GameDto } from '../../services/api.js';
import { GameRow } from './GameRow.js';
import type { ListOwner } from './historyRows.js';
import { IconButton } from '../ui/Icon.js';

const PAGE = 10;

interface GameListProps {
  games: readonly GameDto[];
  viewerId: string;
  owner: ListOwner;
  onOpenGame(id: string): void;
}

export function GameList({ games, viewerId, owner, onOpenGame }: GameListProps) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(games.length / PAGE));
  const current = Math.min(page, pages - 1);

  if (games.length === 0) {
    return <p className="panel-section-note">Nenhuma partida.</p>;
  }

  return (
    <>
      <ul className="history-list history-cards">
        {games.slice(current * PAGE, (current + 1) * PAGE).map((game) => (
          <GameRow key={game.id} game={game} viewerId={viewerId} owner={owner}>
            <IconButton icon="open" label="Abrir" onClick={() => onOpenGame(game.id)} />
          </GameRow>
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
