/** Jogadores: o podio e o ranking de um ritmo, e a busca. */
import { useEffect, useState } from 'react';

import crownIcon from '../../assets/study/crown.png';
import type { ApiClient, PlayerDto, RankingRowDto, Speed } from '../../services/api.js';
import { routeToHash } from '../navigation/route.js';
import { SPEED_ICONS, SPEEDS } from '../profile/RatingSection.js';
import { Avatar } from '../ui/Avatar.js';
import { Icon } from '../ui/Icon.js';
import { Panel } from '../ui/Panel.js';
import { Podium, PODIUM_SIZE, RankingList } from './RankedPlayers.js';

const SEARCH_DELAY_MS = 300;

function FoundPlayer({ player }: { player: PlayerDto }) {
  return (
    <li className="found-player">
      <a className="player-link" href={routeToHash({ name: 'player', id: player.id })}>
        <Avatar name={player.name} avatarUrl={player.avatarUrl} />
        <div>
          <strong>{player.name}</strong>
          {player.bio === null ? null : <small>{player.bio}</small>}
        </div>
      </a>
      <ul className="found-ratings">
        {SPEEDS.map(({ id, label }) => (
          <li key={id} title={label}>
            <img src={SPEED_ICONS[id]} alt={label} />
            {player.ratings[id]?.rating ?? '—'}
          </li>
        ))}
      </ul>
    </li>
  );
}

interface PlayersViewProps {
  client: ApiClient;
  viewerId: string;
}

export function PlayersView({ client, viewerId }: PlayersViewProps) {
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

  const speedLabel = SPEEDS.find(({ id }) => id === speed)?.label ?? '';
  const others = ranking?.slice(PODIUM_SIZE) ?? [];

  return (
    <div className="history-view players-view">
      {error !== null ? <p className="history-row-error">{error}</p> : null}

      <header className="profile-card podium-hall">
        <div className="page-title">
          <Icon name="users" />
          <div>
            <h2>Jogadores</h2>
            <p>Os melhores do reino</p>
          </div>
        </div>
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
              <img src={SPEED_ICONS[id]} alt="" />
              {label}
            </button>
          ))}
        </div>
        <Podium rows={ranking?.slice(0, PODIUM_SIZE) ?? []} viewerId={viewerId} />
      </header>

      <div className="players-columns">
        <Panel title={`Ranking ${speedLabel}`} icon="crown" art={crownIcon}>
          {others.length > 0 ? (
            <RankingList rows={others} viewerId={viewerId} />
          ) : (
            <p className="panel-section-note">
              {ranking === null
                ? 'Carregando...'
                : ranking.length === 0
                  ? 'Ninguém tem rating neste ritmo ainda.'
                  : 'Quem tem rating neste ritmo já está no pódio.'}
            </p>
          )}
        </Panel>

        <Panel title="Buscar jogador" icon="search">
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
            <ul className="player-list">
              {players.map((player) => (
                <FoundPlayer key={player.id} player={player} />
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
