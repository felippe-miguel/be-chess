/** Tela inicial (`#/`): o que continuar, com quem jogar e o que treinar. */
import { useEffect, useState } from 'react';

import type { AccountDto, ApiClient, GameDto, PlayerDto } from '../../services/api.js';
import { GameRow } from '../history/GameRow.js';
import { IconButton } from '../history/Icon.js';
import { describeOpponent, formatPlayedAt } from '../history/historyRows.js';
import { routeToHash } from '../navigation/route.js';
import { Avatar } from '../profile/Avatar.js';
import { loadAllPages } from '../profile/loadGames.js';
import { percent } from '../profile/PlayerStats.js';
import { SPEEDS } from '../profile/RatingSection.js';
import {
  accuracyHistory,
  averageOf,
  computeStats,
  scorePercent,
} from '../stats/stats.js';
import { LESSONS, MISTAKES_ITEM } from '../study/lessons.js';
import { recommendLessons } from '../study/recommend.js';
import {
  describeOngoing,
  describeSuggestion,
  finishedGames,
  ongoingGames,
  suggestOpponents,
} from './home.js';

const ONGOING = 5;
const RECENT = 5;
const OPPONENTS = 4;
const LESSON_COUNT = 2;
/** A mesma janela que a ala de estudos usa para recomendar. */
const STUDY_GAMES = 30;
/** O maximo que a busca de jogadores devolve. */
const PLAYER_POOL = 50;

interface HomeViewProps {
  client: ApiClient;
  account: AccountDto;
  onOpenGame(id: string): void;
}

interface HomeData {
  games: readonly GameDto[];
  me: PlayerDto | null;
  players: readonly PlayerDto[];
}

export function HomeView({ client, account, onOpenGame }: HomeViewProps) {
  const [data, setData] = useState<HomeData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadAllPages((page) => client.listGames(page)),
      client.findPlayer(account.id),
      // Sem as sugestoes o resto da tela continua util.
      client.searchPlayers('', PLAYER_POOL).catch(() => []),
    ]).then(
      ([games, details, players]) => {
        if (active) {
          setData({ games, me: details?.player ?? null, players });
        }
      },
      () => {
        if (active) {
          setFailed(true);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [client, account.id]);

  return (
    <div className="history-view home-view">
      <section className="profile-card profile-user">
        <Avatar name={account.name} avatarUrl={account.avatarUrl} />
        <div>
          <strong>{account.name}</strong>
          {account.bio === null ? null : <p className="profile-bio">{account.bio}</p>}
        </div>
        <a className="button-link" href={routeToHash({ name: 'profile' })}>
          Ver perfil
        </a>
      </section>

      <div className="choice-row">
        <a
          className="button-link button-link-primary"
          href={routeToHash({ name: 'newGame', invite: false })}
        >
          Nova partida
        </a>
        <a className="button-link" href={routeToHash({ name: 'newGame', invite: true })}>
          Convidar jogador
        </a>
        <a
          className="button-link"
          href={routeToHash({ name: 'study', item: MISTAKES_ITEM })}
        >
          Treinar com meus erros
        </a>
      </div>

      {failed ? (
        <p className="history-row-error">Não foi possível carregar o seu resumo.</p>
      ) : data === null ? (
        <p className="history-empty">Carregando...</p>
      ) : (
        <HomeSummary data={data} account={account} onOpenGame={onOpenGame} />
      )}
    </div>
  );
}

interface HomeSummaryProps {
  data: HomeData;
  account: AccountDto;
  onOpenGame(id: string): void;
}

function HomeSummary({ data, account, onOpenGame }: HomeSummaryProps) {
  const { games, me, players } = data;
  const { importNames } = account;
  const ongoing = ongoingGames(games);
  const finished = finishedGames(games);
  const accuracy = averageOf(
    accuracyHistory(finished, importNames).map((point) => point.accuracy),
  );
  const opponents =
    me === null ? [] : suggestOpponents(me, players, games).slice(0, OPPONENTS);
  // Na ordem da API, para recomendar o mesmo que a ala de estudos.
  const lessons = recommendLessons(
    games.filter((game) => game.status === 'finished').slice(0, STUDY_GAMES),
    importNames,
    LESSONS,
  ).lessons.slice(0, LESSON_COUNT);

  const tiles = [
    { label: 'Partidas', value: String(finished.length) },
    {
      label: 'Aproveitamento',
      value: percent(scorePercent(computeStats(finished, importNames).total)),
    },
    { label: 'Precisão média', value: percent(accuracy) },
    ...SPEEDS.flatMap(({ id, label }) => {
      const rating = me?.ratings[id] ?? null;
      return rating === null
        ? []
        : [{ label: `Rating ${label}`, value: String(rating.rating) }];
    }),
  ];

  return (
    <>
      <dl className="stat-tiles">
        {tiles.map((tile) => (
          <div key={tile.label} className="stat-tile">
            <dt>{tile.label}</dt>
            <dd>{tile.value}</dd>
          </div>
        ))}
      </dl>

      <div className="home-grid">
        <section className="profile-card">
          <h3>Em andamento</h3>
          {ongoing.length === 0 ? (
            <p className="panel-section-note">Nenhuma partida em andamento.</p>
          ) : (
            <ul className="history-list">
              {ongoing.slice(0, ONGOING).map((entry) => (
                <li
                  key={entry.game.id}
                  className={
                    entry.state === 'my-turn'
                      ? 'history-row history-row-active'
                      : 'history-row'
                  }
                >
                  <div className="history-row-info">
                    <span>{describeOpponent(entry.game)}</span>
                    <span className="history-row-date">
                      {describeOngoing(entry)} · {formatPlayedAt(entry.game.updatedAt)}
                    </span>
                  </div>
                  <button type="button" onClick={() => onOpenGame(entry.game.id)}>
                    Continuar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="profile-card">
          <h3>Próximo treino</h3>
          {lessons.map(({ lesson, reason }) => (
            <a
              key={lesson.id}
              className="button-link study-item"
              href={routeToHash({ name: 'study', item: lesson.id })}
            >
              <span>
                {lesson.title}
                {reason === null ? null : <small>{reason}</small>}
              </span>
            </a>
          ))}
          <a href={routeToHash({ name: 'study', item: null })}>Todos os estudos</a>
        </section>

        <section className="profile-card home-grid-wide">
          <h3>Últimas partidas</h3>
          {finished.length === 0 ? (
            <p className="panel-section-note">Nenhuma partida terminada ainda.</p>
          ) : (
            <ul className="history-list">
              {finished.slice(0, RECENT).map((game) => (
                <GameRow key={game.id} game={game} viewerId={account.id} owner={account}>
                  <IconButton
                    icon="eye"
                    label="Abrir"
                    onClick={() => onOpenGame(game.id)}
                  />
                </GameRow>
              ))}
            </ul>
          )}
          <a href={routeToHash({ name: 'history' })}>Todas as partidas</a>
        </section>

        <section className="profile-card home-grid-wide">
          <h3>Com quem jogar</h3>
          {opponents.length === 0 ? (
            <p className="panel-section-note">Nenhum outro jogador por aqui ainda.</p>
          ) : (
            <>
              <p className="panel-section-note">
                Convidar cria um link: envie para a pessoa escolhida.
              </p>
              <ul className="history-list">
                {opponents.map((suggestion) => (
                  <li key={suggestion.player.id} className="history-row">
                    <a
                      className="player-link"
                      href={routeToHash({ name: 'player', id: suggestion.player.id })}
                    >
                      <Avatar
                        name={suggestion.player.name}
                        avatarUrl={suggestion.player.avatarUrl}
                      />
                      {suggestion.player.name}
                    </a>
                    <span className="history-row-date">
                      {describeSuggestion(suggestion)}
                    </span>
                    <a
                      className="button-link"
                      href={routeToHash({ name: 'newGame', invite: true })}
                    >
                      Convidar
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <a href={routeToHash({ name: 'players' })}>Todos os jogadores</a>
        </section>
      </div>
    </>
  );
}
