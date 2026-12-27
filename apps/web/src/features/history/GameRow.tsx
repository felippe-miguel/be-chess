/**
 * O bloco de uma partida salva, igual no historico, no perfil e na tela inicial.
 * Cada coisa tem lugar fixo, para nada andar conforme o texto muda: desfecho,
 * ritmo e origem; jogadores com a precisao, e data; detalhes e acoes.
 */
import type { ReactNode } from 'react';

import chesscom from '../../assets/games/chesscom.png';
import draw from '../../assets/games/draw.png';
import lichess from '../../assets/games/lichess.png';
import loss from '../../assets/games/loss.png';
import native from '../../assets/games/native.png';
import win from '../../assets/games/win.png';
import blackKing from '../../assets/pieces/bK.png';
import whiteKing from '../../assets/pieces/wK.png';
import scroll from '../../assets/stats/scroll.png';
import type { GameDto, PlayerColor } from '../../services/api.js';
import { routeToHash } from '../navigation/route.js';
import { Avatar } from '../ui/Avatar.js';
import { describeGameSpeed, gameOrigin, playedAt } from './gameOrigin.js';
import { Icon } from '../ui/Icon.js';
import {
  bottomColor,
  describeOpponent,
  describeResult,
  formatPlayedAt,
  formatPlayedOn,
  gameBadge,
  gameDetails,
  gameSide,
  type ListOwner,
} from './historyRows.js';
import { speedIcon } from './speedIcon.js';

const RESULT_ICONS: Readonly<Record<string, string>> = { win, draw, loss };
const ORIGIN_ICONS: Readonly<Record<string, string>> = {
  Nativa: native,
  'Chess.com': chesscom,
  Lichess: lichess,
  Importada: scroll,
};
const precise = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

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
  // Sem lado conhecido, as brancas primeiro, como no tabuleiro.
  const first = known ?? 'w';
  const badge = gameBadge(game, known);
  const speed = describeGameSpeed(game);
  const icon = speedIcon(speed);
  const opening = game.accuracy?.opening ?? null;
  const date = playedAt(game);

  return (
    <li className={`history-row game-row${isActive ? ' history-row-active' : ''}`}>
      <div className="game-row-top">
        {badge === null ? (
          <span className="game-result">{describeResult(game)}</span>
        ) : (
          <span className={`game-result game-result-${badge.tone}`}>
            {RESULT_ICONS[badge.tone] === undefined ? null : (
              <img src={RESULT_ICONS[badge.tone]} alt="" />
            )}
            {badge.label}
          </span>
        )}
        {speed === null ? null : (
          <span className="game-row-tag">
            {icon === undefined ? null : <img src={icon} alt="" />}
            {speed}
          </span>
        )}
        <span className="game-row-tag">
          <img src={ORIGIN_ICONS[origin]} alt="" />
          {origin}
        </span>
        <time className="history-row-date" dateTime={date} title={formatPlayedAt(date)}>
          {formatPlayedOn(date)}
        </time>
      </div>

      <div className="game-row-main">
        <Side game={game} color={first} known={known} owner={owner} />
        <span className="game-row-versus">vs</span>
        <Side game={game} color={first === 'w' ? 'b' : 'w'} known={known} owner={owner} />
      </div>

      <div className="game-row-bottom">
        <div className="game-row-details">
          {opening !== null ? (
            <span className="game-row-opening" title={`${opening.eco} ${opening.name}`}>
              <Icon name="book" />
              {/* A familia basta; a variante inteira fica no `title`. */}
              {opening.name.split(':')[0]} ({opening.eco})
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

/** Um jogador: foto, a cor com que jogou, nome e precisao. */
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
  const label = color === 'w' ? 'Brancas' : 'Pretas';
  const href =
    side.playerId === null
      ? undefined
      : routeToHash({ name: 'player', id: side.playerId });
  return (
    <div className="game-row-side">
      {/* O nome ja e o link para teclado e leitor de tela. */}
      <a className="game-row-link" href={href} tabIndex={-1} aria-hidden="true">
        <Avatar name={side.name} avatarUrl={side.avatarUrl} />
      </a>
      <div>
        <span className="game-row-player">
          <img src={color === 'w' ? whiteKing : blackKing} alt={label} title={label} />
          <a className="game-row-link game-row-name" href={href} title={side.name}>
            {side.name}
          </a>
          {side.elo !== null ? (
            <span className="history-row-date">({side.elo})</span>
          ) : null}
        </span>
        <span className="history-row-date">
          Precisão: {accuracy === undefined ? '—' : `${precise.format(accuracy)}%`}
        </span>
      </div>
    </div>
  );
}

/** A mesma partida numa linha so, para resumos: desfecho, adversario e precisao. */
export function GameLine({ game, viewerId, owner, children }: GameRowProps) {
  const known = bottomColor(game, viewerId, owner.importNames);
  const badge = gameBadge(game, known);
  const opponent =
    known === null
      ? describeOpponent(game)
      : gameSide(game, known === 'w' ? 'b' : 'w', null).name;
  const accuracy = known === 'b' ? game.accuracy?.black : game.accuracy?.white;
  const date = playedAt(game);
  const speed = describeGameSpeed(game);
  const icon = speedIcon(speed);

  return (
    <li className="history-row game-line">
      {badge === null ? (
        // Sem lado conhecido nao ha vitoria nem derrota: vai o placar.
        <span className="game-result" title={describeResult(game)}>
          {game.result === '1/2-1/2' ? '½-½' : (game.result ?? '—')}
        </span>
      ) : (
        <span className={`game-result game-result-${badge.tone}`}>{badge.label}</span>
      )}
      <span className="game-line-name">
        {icon === undefined ? null : <img src={icon} alt="" title={speed ?? ''} />}
        <span className="game-row-name">{opponent}</span>
      </span>
      <span className="game-row-accuracy" title="Sua precisão na partida">
        {known === null || accuracy === undefined
          ? ''
          : `${String(Math.round(accuracy))}%`}
      </span>
      <time dateTime={date} title={formatPlayedAt(date)}>
        {formatPlayedOn(date)}
      </time>
      {children}
    </li>
  );
}
