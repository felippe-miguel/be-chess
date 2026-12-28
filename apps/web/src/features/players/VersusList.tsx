/** As partidas entre os dois, uma por linha: as ultimas e, a pedido, todas. */
import { useState } from 'react';

import draw from '../../assets/games/draw.png';
import loss from '../../assets/games/loss.png';
import win from '../../assets/games/win.png';
import type { GameDto } from '../../services/api.js';
import { describeGameSpeed, playedAt } from '../history/gameOrigin.js';
import {
  bottomColor,
  formatDayMonth,
  gameBadge,
  type ListOwner,
} from '../history/historyRows.js';
import { speedIcon } from '../history/speedIcon.js';
import { Icon } from '../ui/Icon.js';

const PREVIEW = 5;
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
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(games.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = expanded
    ? games.slice(current * PAGE, (current + 1) * PAGE)
    : games.slice(0, PREVIEW);

  return (
    <>
      <ul className="versus-list">
        {shown.map((game) => {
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
                <span className="versus-speed" title={speed ?? undefined}>
                  {icon === undefined ? null : <img src={icon} alt="" />}
                  {speed?.replace(' por lance', '')}
                </span>
                <span className="versus-date">
                  <Icon name="calendar" />
                  {formatDayMonth(playedAt(game), new Date())}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!expanded && games.length > PREVIEW ? (
        <button type="button" className="versus-all" onClick={() => setExpanded(true)}>
          Ver todas as partidas ({games.length})
          <Icon name="arrow" />
        </button>
      ) : null}
      {expanded && pages > 1 ? (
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
