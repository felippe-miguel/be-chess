/** As partidas entre os dois, uma por linha, paginadas na tela. */
import { useState } from 'react';

import draw from '../../assets/games/draw.png';
import loss from '../../assets/games/loss.png';
import win from '../../assets/games/win.png';
import type { GameDto } from '../../services/api.js';
import { describeGameSpeed, playedAt } from '../history/gameOrigin.js';
import {
  bottomColor,
  formatPlayedOn,
  gameBadge,
  type ListOwner,
} from '../history/historyRows.js';
import { speedIcon } from '../history/speedIcon.js';
import { Icon } from '../ui/Icon.js';

const PAGE = 10;
const RESULT_ICONS: Readonly<Record<string, string>> = { win, draw, loss };

interface VersusListProps {
  games: readonly GameDto[];
  viewerId: string;
  /** De quem e o resultado mostrado. */
  owner: ListOwner;
  names: readonly [string, string];
  onOpenGame(id: string): void;
}

export function VersusList({
  games,
  viewerId,
  owner,
  names,
  onOpenGame,
}: VersusListProps) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(games.length / PAGE));
  const current = Math.min(page, pages - 1);

  return (
    <>
      <ul className="versus-list">
        {games.slice(current * PAGE, (current + 1) * PAGE).map((game) => {
          const badge = gameBadge(game, bottomColor(game, viewerId, owner.importNames));
          const speed = describeGameSpeed(game);
          const icon = speedIcon(speed);
          return (
            <li key={game.id}>
              <button type="button" onClick={() => onOpenGame(game.id)}>
                <span>
                  {badge === null || RESULT_ICONS[badge.tone] === undefined ? null : (
                    <img src={RESULT_ICONS[badge.tone]} alt={badge.label} />
                  )}
                </span>
                <span className="versus-names">
                  {names[0]} <small>vs</small> {names[1]}
                </span>
                <span className="versus-speed">
                  {icon === undefined ? null : <img src={icon} alt="" />}
                  {speed}
                </span>
                <span>{formatPlayedOn(playedAt(game))}</span>
                <Icon name="chevron" />
              </button>
            </li>
          );
        })}
      </ul>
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
