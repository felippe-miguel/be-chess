/** Dois jogadores: o placar entre eles e os numeros lado a lado. */
import { useEffect, useState } from 'react';

import type { ApiClient, GameDto, PlayerDto } from '../../services/api.js';
import { GameList } from '../history/GameList.js';
import { routeToHash } from '../navigation/route.js';
import { loadPlayerGames } from '../profile/loadGames.js';
import { OutcomeBars } from '../profile/OutcomeBars.js';
import { FilterSelect } from '../stats/FilterSelect.js';
import { Avatar } from '../ui/Avatar.js';
import { Panel } from '../ui/Panel.js';
import { computeStats } from '../stats/stats.js';
import { filterGames, type StatsFilter } from '../stats/statsFilter.js';
import { compareSides } from './comparison.js';

interface CompareViewProps {
  client: ApiClient;
  viewerId: string;
  a: string;
  b: string;
  onOpenGame(id: string): void;
}

interface Loaded {
  a: { player: PlayerDto; games: GameDto[] };
  b: { player: PlayerDto; games: GameDto[] };
  versus: GameDto[];
}

export function CompareView({ client, viewerId, a, b, onOpenGame }: CompareViewProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatsFilter>('all');

  useEffect(() => {
    let active = true;
    async function side(id: string) {
      const [details, games] = await Promise.all([
        client.findPlayer(id),
        loadPlayerGames(client, id),
      ]);
      if (details === null) {
        throw new Error('PLAYER_NOT_FOUND');
      }
      return { player: details.player, games };
    }
    Promise.all([side(a), side(b), client.listVersus(a, b)]).then(
      ([first, second, versus]) => {
        if (active) {
          setLoaded({ a: first, b: second, versus });
        }
      },
      () => {
        if (active) {
          setError('Não foi possível carregar a comparação.');
        }
      },
    );
    return () => {
      active = false;
    };
  }, [client, a, b]);

  if (loaded === null) {
    return (
      <div className="history-view">
        <p className={error === null ? 'history-empty' : 'history-row-error'}>
          {error ?? 'Carregando...'}
        </p>
      </div>
    );
  }

  const names = [loaded.a.player.name, loaded.b.player.name] as const;
  // As partidas do confronto vem do ponto de vista de `a`.
  const score = computeStats(loaded.versus, []);
  const sections = compareSides(
    {
      games: filterGames(loaded.a.games, filter),
      names: loaded.a.player.importNames,
    },
    {
      games: filterGames(loaded.b.games, filter),
      names: loaded.b.player.importNames,
    },
  );

  return (
    <div className="history-view history-view-wide">
      <header className="versus">
        <a href={routeToHash({ name: 'player', id: a })}>
          <Avatar name={names[0]} avatarUrl={loaded.a.player.avatarUrl} />
          {names[0]}
        </a>
        <p className="versus-score">
          {loaded.versus.length === 0
            ? '×'
            : `${String(score.total.wins + score.total.draws / 2)} × ${String(score.total.losses + score.total.draws / 2)}`}
        </p>
        <a href={routeToHash({ name: 'player', id: b })}>
          <Avatar name={names[1]} avatarUrl={loaded.b.player.avatarUrl} />
          {names[1]}
        </a>
      </header>

      <Panel title="Confronto direto" icon="chart">
        {loaded.versus.length === 0 ? (
          <p className="panel-section-note">Vocês ainda não jogaram entre si.</p>
        ) : (
          <>
            <p className="panel-section-note">
              Vitórias, empates e derrotas de {names[0]}.
            </p>
            <OutcomeBars groups={[[score.total], score.byColor, score.bySpeed]} />
            <GameList
              games={loaded.versus}
              viewerId={viewerId}
              owner={loaded.a.player}
              onOpenGame={onOpenGame}
            />
          </>
        )}
      </Panel>

      <FilterSelect value={filter} onChange={setFilter} />

      <div className="panel-grid">
        {sections.map((section) => (
          <section key={section.title} className="profile-card">
            <h3>{section.title}</h3>
            <table className="compare-table">
              <thead>
                <tr>
                  <th />
                  <th>{names[0]}</th>
                  <th>{names[1]}</th>
                </tr>
              </thead>
              <tbody>
                {section.rows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td>{row.a}</td>
                    <td>{row.b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}
