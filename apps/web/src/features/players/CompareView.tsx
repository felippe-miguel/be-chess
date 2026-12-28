/** Dois jogadores: o placar, o confronto direto e os numeros lado a lado. */
import { useEffect, useState } from 'react';

import scoreBanner from '../../assets/compare/score-banner.webp';
import drawIcon from '../../assets/games/draw.png';
import lossIcon from '../../assets/games/loss.png';
import winIcon from '../../assets/games/win.png';
import swordsIcon from '../../assets/stats/swords.png';
import type { ApiClient, GameDto, PlayerDto } from '../../services/api.js';
import { matchKey } from '../history/historyRows.js';
import { mainRating } from '../home/home.js';
import { routeToHash } from '../navigation/route.js';
import { loadPlayerGames } from '../profile/loadGames.js';
import { OutcomeBars } from '../profile/OutcomeBars.js';
import { SPEEDS } from '../profile/RatingSection.js';
import { computeStats } from '../stats/stats.js';
import { FilterSelect } from '../stats/FilterSelect.js';
import { filterGames, type StatsFilter } from '../stats/statsFilter.js';
import { Avatar } from '../ui/Avatar.js';
import { Crumbs } from '../ui/Crumbs.js';
import { Icon } from '../ui/Icon.js';
import { Panel } from '../ui/Panel.js';
import { CompareStats } from './CompareStats.js';
import { compareSides } from './comparison.js';
import { VersusList } from './VersusList.js';

/** O empate vale meio ponto. */
const points = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** Um dos lados do duelo: foto, nome e o rating do ritmo que mais joga. */
function Duelist({ player }: { player: PlayerDto }) {
  const main = mainRating(player);
  const speed = SPEEDS.find(({ id }) => id === main?.speed);
  return (
    <a href={routeToHash({ name: 'player', id: player.id })}>
      <Avatar name={player.name} avatarUrl={player.avatarUrl} />
      <span className="duel-name">
        <strong>{player.name}</strong>
        {main === null ? null : (
          <span className="duel-rating">
            <Icon name="chart" />
            {Math.round(main.rating)}
            <small>{speed?.label}</small>
          </span>
        )}
      </span>
    </a>
  );
}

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
  const [filter, setFilter] = useState<StatsFilter | 'versus'>('all');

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
  const { wins, draws, losses } = score.total;
  const decided = wins + draws + losses;
  const versusKeys = new Set(loaded.versus.map(matchKey));
  // Entre os dois, cada lado usa a sua propria copia da partida.
  const considered = (games: readonly GameDto[]) =>
    filter === 'versus'
      ? games.filter((game) => versusKeys.has(matchKey(game)))
      : filterGames(games, filter);
  const comparison = compareSides(
    { games: considered(loaded.a.games), names: loaded.a.player.importNames },
    { games: considered(loaded.b.games), names: loaded.b.player.importNames },
  );

  const results = [
    { icon: winIcon, label: `Vitórias de ${names[0]}`, count: wins, fill: 'fill-a' },
    { icon: drawIcon, label: 'Empates', count: draws, fill: 'fill-draw' },
    { icon: lossIcon, label: `Vitórias de ${names[1]}`, count: losses, fill: 'fill-b' },
  ];

  return (
    <div className="history-view compare-view">
      <Crumbs
        icon="users"
        root={{ label: 'Jogadores', href: routeToHash({ name: 'players' }) }}
        path={['Comparação']}
        onBack={() => {
          window.location.hash = routeToHash({ name: 'players' });
        }}
      />

      <header className="profile-card duel">
        <Duelist player={loaded.a.player} />
        <div className="duel-score">
          <img src={scoreBanner} alt="" />
          <p>
            {loaded.versus.length === 0
              ? '×'
              : `${points.format(wins + draws / 2)} × ${points.format(losses + draws / 2)}`}
          </p>
        </div>
        <Duelist player={loaded.b.player} />
      </header>

      <div className="compare-layout">
        <Panel
          title="Confronto direto"
          icon="chart"
          art={swordsIcon}
          subtitle={`Resultados entre ${names[0]} e ${names[1]}.`}
        >
          {loaded.versus.length === 0 ? (
            <p className="panel-section-note">Vocês ainda não jogaram entre si.</p>
          ) : (
            <>
              <ul className="duel-results">
                {results.map(({ icon, label, count, fill }) => {
                  const share = decided === 0 ? 0 : (100 * count) / decided;
                  return (
                    <li key={fill}>
                      <img src={icon} alt="" />
                      <span>{label}</span>
                      <strong>{count}</strong>
                      <span className="bar-track">
                        <span className={fill} style={{ width: `${String(share)}%` }} />
                      </span>
                      <span>{Math.round(share)}%</span>
                    </li>
                  );
                })}
              </ul>
              <details className="duel-section" open>
                <summary>
                  <Icon name="chevron" />
                  Partidas entre os dois ({loaded.versus.length})
                </summary>
                <VersusList
                  games={loaded.versus}
                  viewerId={viewerId}
                  owner={loaded.a.player}
                  names={names}
                  onOpenGame={onOpenGame}
                />
              </details>
              <details className="duel-section">
                <summary>
                  <Icon name="chevron" />
                  Por cor e ritmo, para {names[0]}
                </summary>
                <OutcomeBars groups={[score.byColor, score.bySpeed]} />
              </details>
            </>
          )}
        </Panel>

        <div className="compare-stats">
          <div className="profile-card compare-filter">
            <Icon name="filter" />
            <FilterSelect
              value={filter}
              onChange={setFilter}
              extra={{ id: 'versus', label: 'Apenas entre os dois' }}
            />
          </div>
          <CompareStats comparison={comparison} names={names} />
        </div>
      </div>
    </div>
  );
}
