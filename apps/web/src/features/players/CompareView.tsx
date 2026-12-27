/** Dois jogadores: o placar entre eles e os numeros lado a lado. */
import { useEffect, useState } from 'react';

import drawIcon from '../../assets/games/draw.png';
import knight from '../../assets/games/knight.png';
import lossIcon from '../../assets/games/loss.png';
import nativeIcon from '../../assets/games/native.png';
import winIcon from '../../assets/games/win.png';
import pawnIcon from '../../assets/pieces/wP.png';
import bookIcon from '../../assets/nav/book.png';
import targetIcon from '../../assets/stats/target.png';
import trophyIcon from '../../assets/stats/trophy.png';
import type { ApiClient, GameDto, PlayerDto } from '../../services/api.js';
import { routeToHash } from '../navigation/route.js';
import { loadPlayerGames } from '../profile/loadGames.js';
import { OutcomeBars } from '../profile/OutcomeBars.js';
import { computeStats } from '../stats/stats.js';
import { FilterSelect } from '../stats/FilterSelect.js';
import { filterGames, type StatsFilter } from '../stats/statsFilter.js';
import { Avatar } from '../ui/Avatar.js';
import { Crumbs } from '../ui/Crumbs.js';
import { Icon, type IconName } from '../ui/Icon.js';
import { Panel } from '../ui/Panel.js';
import { compareSides, type ComparisonSection } from './comparison.js';
import { VersusList } from './VersusList.js';
import { matchKey } from '../history/historyRows.js';

/** As duas tabelas do lado do confronto; o resto vai embaixo. */
const FEATURED: Readonly<Record<string, { icon: IconName; subtitle: string }>> = {
  'Comparativo geral': {
    icon: 'chart',
    subtitle: 'Resultados nas partidas consideradas.',
  },
  'Desempenho médio': {
    icon: 'target',
    subtitle: 'Médias das partidas consideradas.',
  },
};

const ROW_ICONS: Readonly<Record<string, string>> = {
  Partidas: nativeIcon,
  Vitórias: winIcon,
  Empates: drawIcon,
  Derrotas: lossIcon,
  Aproveitamento: trophyIcon,
  'Precisão média': targetIcon,
  'Lances por partida': pawnIcon,
  'Aberturas diferentes': bookIcon,
};

/** O empate vale meio ponto. */
const points = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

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
  const versusKeys = new Set(loaded.versus.map(matchKey));
  // Entre os dois, cada lado usa a sua propria copia da partida.
  const considered = (games: readonly GameDto[]) =>
    filter === 'versus'
      ? games.filter((game) => versusKeys.has(matchKey(game)))
      : filterGames(games, filter);
  const sections = compareSides(
    { games: considered(loaded.a.games), names: loaded.a.player.importNames },
    { games: considered(loaded.b.games), names: loaded.b.player.importNames },
  );

  const table = ({ title, rows }: ComparisonSection) => (
    <div className="compare-frame">
      <table className="compare-table">
        <thead>
          <tr>
            <th scope="col">Indicador</th>
            <th scope="col">{names[0]}</th>
            <th scope="col">{names[1]}</th>
          </tr>
        </thead>
        <tbody aria-label={title}>
          {rows.map((row) => {
            const icon = ROW_ICONS[row.label];
            return (
              <tr key={row.label}>
                <th scope="row">
                  {icon === undefined ? null : <img src={icon} alt="" />}
                  {row.label}
                </th>
                <td className={row.best === 'a' ? 'compare-best' : undefined}>{row.a}</td>
                <td className={row.best === 'b' ? 'compare-best' : undefined}>{row.b}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const results = [
    { icon: winIcon, label: `Vitórias de ${names[0]}`, count: wins, tone: 'wins' },
    { icon: drawIcon, label: 'Empates', count: draws, tone: 'draws' },
    { icon: lossIcon, label: `Vitórias de ${names[1]}`, count: losses, tone: 'losses' },
  ];

  return (
    <div className="history-view history-view-wide">
      <Crumbs
        icon="users"
        root={{ label: 'Jogadores', href: routeToHash({ name: 'players' }) }}
        path={['Comparação']}
        onBack={() => {
          window.location.hash = routeToHash({ name: 'players' });
        }}
      />

      <header className="profile-card duel">
        <a href={routeToHash({ name: 'player', id: a })}>
          <Avatar name={names[0]} avatarUrl={loaded.a.player.avatarUrl} />
          <strong>{names[0]}</strong>
        </a>
        <div className="duel-score">
          <img src={knight} alt="" />
          <p>
            {loaded.versus.length === 0
              ? '×'
              : `${points.format(wins + draws / 2)} × ${points.format(losses + draws / 2)}`}
          </p>
        </div>
        <a href={routeToHash({ name: 'player', id: b })}>
          <Avatar name={names[1]} avatarUrl={loaded.b.player.avatarUrl} />
          <strong>{names[1]}</strong>
        </a>
      </header>

      <div className="compare-columns">
        <Panel
          title="Confronto direto"
          icon="chart"
          subtitle={`Resultados entre ${names[0]} e ${names[1]}.`}
        >
          {loaded.versus.length === 0 ? (
            <p className="panel-section-note">Vocês ainda não jogaram entre si.</p>
          ) : (
            <>
              <ul className="duel-results">
                {results.map(({ icon, label, count, tone }) => (
                  <li key={tone}>
                    <img src={icon} alt="" />
                    <span>{label}</span>
                    <strong>{count}</strong>
                    <span className="bar-track">
                      <span
                        className={`outcome-${tone}`}
                        style={{
                          width: `${String((100 * count) / Math.max(1, wins + draws + losses))}%`,
                        }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
              <details className="duel-breakdown">
                <summary>Por cor e ritmo, do ponto de vista de {names[0]}</summary>
                <OutcomeBars groups={[score.byColor, score.bySpeed]} />
              </details>
              <h4>Partidas entre os dois ({loaded.versus.length})</h4>
              <VersusList
                games={loaded.versus}
                viewerId={viewerId}
                owner={loaded.a.player}
                names={names}
                onOpenGame={onOpenGame}
              />
            </>
          )}
        </Panel>

        <div className="compare-side">
          <div className="profile-card compare-filter">
            <Icon name="filter" />
            <FilterSelect
              value={filter}
              onChange={setFilter}
              extra={{ id: 'versus', label: 'Apenas entre os dois' }}
            />
          </div>
          {sections
            .filter((section) => FEATURED[section.title] !== undefined)
            .map((section) => (
              <Panel
                key={section.title}
                title={section.title}
                icon={FEATURED[section.title]?.icon ?? 'chart'}
                subtitle={FEATURED[section.title]?.subtitle ?? ''}
              >
                {table(section)}
              </Panel>
            ))}
        </div>
      </div>

      <div className="panel-grid">
        {sections
          .filter((section) => FEATURED[section.title] === undefined)
          .map((section) => (
            <section key={section.title} className="profile-card">
              <h3>{section.title}</h3>
              {table(section)}
            </section>
          ))}
      </div>
    </div>
  );
}
