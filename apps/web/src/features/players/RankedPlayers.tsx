/** Quem aparece no ranking: os tres do podio e as linhas do quarto em diante. */
import athena from '../../assets/players/athena.webp';
import bronzeFrame from '../../assets/players/frame-bronze.webp';
import goldFrame from '../../assets/players/frame-gold.webp';
import silverFrame from '../../assets/players/frame-silver.webp';
import podium from '../../assets/players/podium.webp';
import swordsIcon from '../../assets/stats/swords.png';
import type { RankingRowDto } from '../../services/api.js';
import { routeToHash } from '../navigation/route.js';
import { Avatar } from '../ui/Avatar.js';

/** Do primeiro ao terceiro lugar. */
const FRAMES = [goldFrame, silverFrame, bronzeFrame];

export const PODIUM_SIZE = FRAMES.length;

interface RankedPlayersProps {
  rows: readonly RankingRowDto[];
  viewerId: string;
}

function gamesLabel(games: number): string {
  return `${String(games)} ${games === 1 ? 'partida' : 'partidas'}`;
}

function YouTag() {
  return <span className="you-tag">Você</span>;
}

export function Podium({ rows, viewerId }: RankedPlayersProps) {
  return (
    <div className="podium">
      <img className="podium-stone" src={podium} alt="" />
      <img className="podium-athena" src={athena} alt="" />
      <ol aria-label="Pódio">
        {rows.map(({ player, rating, games }, index) => (
          <li key={player.id}>
            <a href={routeToHash({ name: 'player', id: player.id })}>
              <span className="podium-photo">
                <Avatar name={player.name} avatarUrl={player.avatarUrl} />
                <img src={FRAMES[index]} alt="" />
              </span>
              <span className="podium-name">
                <strong title={player.name}>{player.name}</strong>
                {player.id === viewerId ? <YouTag /> : null}
              </span>
              <span className="player-rating">{rating}</span>
              <small>{gamesLabel(games)}</small>
            </a>
            <span className="podium-place">{index + 1}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function RankingList({ rows, viewerId }: RankedPlayersProps) {
  return (
    <ol className="player-list" start={PODIUM_SIZE + 1}>
      {rows.map(({ player, rating, games }, index) => {
        const own = player.id === viewerId;
        return (
          <li
            key={player.id}
            className={own ? 'player-row player-row-own' : 'player-row'}
          >
            <span className="player-rank">{PODIUM_SIZE + index + 1}º</span>
            <a
              className="player-link"
              href={routeToHash({ name: 'player', id: player.id })}
            >
              <Avatar name={player.name} avatarUrl={player.avatarUrl} />
              <strong>{player.name}</strong>
              {own ? <YouTag /> : null}
            </a>
            <span className="player-games">{gamesLabel(games)}</span>
            <span className="player-rating">{rating}</span>
            {own ? null : (
              <a
                className="player-compare"
                href={routeToHash({ name: 'compare', a: viewerId, b: player.id })}
                aria-label={`Comparar ${player.name} comigo`}
                title="Comparar comigo"
              >
                <img src={swordsIcon} alt="" />
              </a>
            )}
          </li>
        );
      })}
    </ol>
  );
}
