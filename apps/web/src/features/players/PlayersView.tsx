/** Busca de jogadores e ranking por ritmo. */
import { useEffect, useState } from 'react';

import type { ApiClient, PlayerDto, RankingRowDto, Speed } from '../../services/api.js';
import { routeToHash } from '../navigation/route.js';
import { Avatar } from '../ui/Avatar.js';
import { Panel } from '../ui/Panel.js';
import { SPEEDS } from '../profile/RatingSection.js';

const SEARCH_DELAY_MS = 300;

function PlayerLink({
  player,
  detail,
  rank,
  rating,
}: {
  player: { id: string; name: string; avatarUrl: string | null };
  detail: string;
  /** Posicao no ranking; ausente na busca. */
  rank?: number;
  rating?: number;
}) {
  return (
    <li className="history-row player-row">
      {rank === undefined ? null : <span className="player-rank">{rank}º</span>}
      <a className="player-link" href={routeToHash({ name: 'player', id: player.id })}>
        <Avatar name={player.name} avatarUrl={player.avatarUrl} />
        {player.name}
      </a>
      <span className="history-row-date">{detail}</span>
      {rating === undefined ? null : <span className="player-rating">{rating}</span>}
    </li>
  );
}

export function PlayersView({ client }: { client: ApiClient }) {
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState<PlayerDto[] | null>(null);
  const [speed, setSpeed] = useState<Speed>('blitz');
  const [ranking, setRanking] = useState<RankingRowDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function fail(): void {
    setError('Não foi possível carregar os jogadores.');
  }

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      client.searchPlayers(query.trim()).then((found) => {
        if (active) {
          setPlayers(found);
        }
      }, fail);
    }, SEARCH_DELAY_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [client, query]);

  useEffect(() => {
    let active = true;
    setRanking(null);
    client.ranking(speed).then((rows) => {
      if (active) {
        setRanking(rows);
      }
    }, fail);
    return () => {
      active = false;
    };
  }, [client, speed]);

  return (
    <div className="history-view history-view-wide">
      <header className="history-header">
        <h2>Jogadores</h2>
      </header>
      {error !== null ? <p className="history-row-error">{error}</p> : null}

      <div className="panel-grid">
        <Panel title="Buscar" icon="users">
          <input
            className="text-input"
            type="search"
            placeholder="Parte do nome"
            aria-label="Buscar jogador"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {players === null ? (
            <p className="panel-section-note">Carregando...</p>
          ) : players.length === 0 ? (
            <p className="panel-section-note">Ninguém encontrado.</p>
          ) : (
            <ul className="history-list">
              {players.map((player) => (
                <PlayerLink
                  key={player.id}
                  player={player}
                  detail={SPEEDS.flatMap(({ id, label }) => {
                    const rating = player.ratings[id];
                    return rating === null ? [] : [`${label} ${String(rating.rating)}`];
                  }).join(' · ')}
                />
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Ranking" icon="crown">
          <div className="choice-row">
            {SPEEDS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={id === speed}
                onClick={() => {
                  setSpeed(id);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {ranking === null ? (
            <p className="panel-section-note">Carregando...</p>
          ) : ranking.length === 0 ? (
            <p className="panel-section-note">Ninguém tem rating neste ritmo ainda.</p>
          ) : (
            <ol className="history-list">
              {ranking.map((row, index) => (
                <PlayerLink
                  key={row.player.id}
                  player={row.player}
                  rank={index + 1}
                  rating={row.rating}
                  detail={`${String(row.games)} partidas`}
                />
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}
