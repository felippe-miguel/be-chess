/**
 * O bloco de uma partida salva, igual no historico, no perfil e na tela inicial.
 * Cada coisa tem lugar fixo, para nada andar conforme o texto muda: desfecho,
 * ritmo e origem; jogadores com a precisao, e data; detalhes e acoes.
 */
import type { ReactNode } from 'react';

import type { GameDto, PlayerColor } from '../../services/api.js';
import { Avatar } from '../profile/Avatar.js';
import { describeGameSpeed, gameOrigin, playedAt } from './gameOrigin.js';
import { Icon } from './Icon.js';
import {
  bottomColor,
  formatPlayedAt,
  formatPlayedOn,
  gameBadge,
  gameDetails,
  gameSide,
  type ListOwner,
} from './historyRows.js';

interface GameRowProps {
  game: GameDto;
  /** Quem esta olhando: numa partida dele, e ele que fica embaixo. */
  viewerId: string;
  /** De quem e a lista: fica embaixo nas partidas em que `viewerId` nao jogou. */
  owner: ListOwner;
  isActive?: boolean;
  /** Os botoes, alinhados a direita na ultima linha. */
  children: ReactNode;
}

export function GameRow({
  game,
  viewerId,
  owner,
  isActive = false,
  children,
}: GameRowProps) {
  const origin = gameOrigin(game) ?? 'Nativa';
  const known = bottomColor(game, viewerId, owner.importNames);
  // Sem lado conhecido, as brancas embaixo, como no tabuleiro.
  const bottom = known ?? 'w';
  const badge = gameBadge(game, known);
  const opening = game.accuracy?.opening ?? null;
  const date = playedAt(game);

  return (
    <li className={`history-row game-row${isActive ? ' history-row-active' : ''}`}>
      <div className="game-row-top">
        <span>
          {badge !== null ? (
            <span className={`history-row-badge history-row-badge-${badge.tone}`}>
              {badge.label}
            </span>
          ) : null}
        </span>
        <span className="game-row-speed">{describeGameSpeed(game)}</span>
        <span className={`origin-badge origin-${origin.toLowerCase().replace('.', '')}`}>
          {origin}
        </span>
      </div>

      <div className="game-row-main">
        <div className="game-row-players">
          <Side
            game={game}
            color={bottom === 'w' ? 'b' : 'w'}
            known={known}
            owner={owner}
          />
          <Side game={game} color={bottom} known={known} owner={owner} />
        </div>
        <time className="history-row-date" dateTime={date} title={formatPlayedAt(date)}>
          {formatPlayedOn(date)}
        </time>
      </div>

      <div className="game-row-bottom">
        <div className="game-row-details">
          {opening !== null ? (
            <span className="game-row-opening" title={`${opening.eco} ${opening.name}`}>
              <Icon name="book" />
              {/* A familia basta; a variante inteira fica no `title`. */}
              {opening.name.split(':')[0]}
            </span>
          ) : null}
          {gameDetails(game, badge !== null).map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
        </div>
        <div className="history-row-actions">{children}</div>
      </div>
    </li>
  );
}

/** Nome e precisao: duas celulas da grade, para as precisoes formarem coluna. */
function Side({
  game,
  color,
  known,
  owner,
}: {
  game: GameDto;
  color: PlayerColor;
  known: PlayerColor | null;
  owner: ListOwner;
}) {
  const side = gameSide(game, color, color === known ? owner : null);
  const accuracy = color === 'w' ? game.accuracy?.white : game.accuracy?.black;
  return (
    <>
      <span className="game-row-player">
        <Avatar name={side.name} avatarUrl={side.avatarUrl} />
        <ColorSquare color={color} />
        <span className="game-row-name" title={side.name}>
          {side.name}
        </span>
        {side.elo !== null ? (
          <span className="history-row-date">({side.elo})</span>
        ) : null}
      </span>
      {accuracy !== undefined ? (
        <span className="game-row-accuracy" title="Precisão na partida">
          {Math.round(accuracy)}%
        </span>
      ) : null}
    </>
  );
}

function ColorSquare({ color }: { color: PlayerColor }) {
  const label = color === 'w' ? 'Brancas' : 'Pretas';
  return (
    <span
      className={`color-square color-square-${color}`}
      role="img"
      aria-label={label}
      title={label}
    />
  );
}
