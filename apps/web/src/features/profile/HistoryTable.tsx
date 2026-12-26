/** O historico do perfil em tabela, uma partida por linha, paginado na tela. */
import { useState } from 'react';

import type { GameDto } from '../../services/api.js';
import { describeGameSpeed, gameOrigin, playedAt } from '../history/gameOrigin.js';
import {
  bottomColor,
  describeOpponent,
  describeResult,
  formatPlayedAt,
  gameBadge,
  gameSide,
  moveCount,
  type ListOwner,
} from '../history/historyRows.js';
import { Icon } from '../ui/Icon.js';

const PAGE = 10;

interface HistoryTableProps {
  games: readonly GameDto[];
  viewerId: string;
  owner: ListOwner;
  onOpenGame(id: string): void;
}

export function HistoryTable({ games, viewerId, owner, onOpenGame }: HistoryTableProps) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(games.length / PAGE));
  const current = Math.min(page, pages - 1);

  if (games.length === 0) {
    return <p className="panel-section-note">Nenhuma partida.</p>;
  }

  return (
    <>
      <div className="history-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Modo</th>
              <th scope="col">Adversário</th>
              <th scope="col">Resultado</th>
              <th scope="col">Precisão</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {games.slice(current * PAGE, (current + 1) * PAGE).map((game) => {
              const known = bottomColor(game, viewerId, owner.importNames);
              const badge = gameBadge(game, known);
              const opponent =
                known === null
                  ? describeOpponent(game)
                  : gameSide(game, known === 'w' ? 'b' : 'w', null).name;
              const accuracy =
                known === 'b' ? game.accuracy?.black : game.accuracy?.white;
              const moves = moveCount(game);
              const details = [
                game.accuracy?.opening?.name.split(':')[0],
                moves > 0 ? `${String(moves)} lances` : null,
                gameOrigin(game) ?? 'Nativa',
              ].filter(Boolean);
              return (
                <tr key={game.id} onClick={() => onOpenGame(game.id)}>
                  <td>{formatPlayedAt(playedAt(game))}</td>
                  <td>{describeGameSpeed(game) ?? '—'}</td>
                  <td>
                    {opponent}
                    <small>{details.join(' · ')}</small>
                  </td>
                  <td>
                    {badge === null ? (
                      describeResult(game)
                    ) : (
                      <span className={`result result-${badge.tone}`}>{badge.label}</span>
                    )}
                  </td>
                  <td>
                    {known === null || accuracy === undefined
                      ? '—'
                      : `${String(Math.round(accuracy))}%`}
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label="Abrir"
                      title="Abrir"
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpenGame(game.id);
                      }}
                    >
                      <Icon name="chevron" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div className="pager">
          <button
            type="button"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            Anterior
          </button>
          <span>
            {current + 1} de {pages}
          </span>
          <button
            type="button"
            disabled={current === pages - 1}
            onClick={() => setPage(current + 1)}
          >
            Próxima
          </button>
        </div>
      ) : null}
    </>
  );
}
