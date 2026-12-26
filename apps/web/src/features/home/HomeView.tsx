/** Tela inicial (`#/`): o que continuar, com quem jogar e o que treinar. */
import { useEffect, useState } from 'react';

import sleeping from '../../assets/athena-sleeping.png';
import knightIcon from '../../assets/games/knight.png';
import logo from '../../assets/logo.png';
import bookIcon from '../../assets/nav/book.png';
import listIcon from '../../assets/nav/list.png';
import playIcon from '../../assets/nav/play.png';
import usersIcon from '../../assets/nav/users.png';
import darkKnight from '../../assets/pieces/bN.png';
import darkQueen from '../../assets/pieces/bQ.png';
import pawnIcon from '../../assets/pieces/wP.png';
import boltIcon from '../../assets/stats/bolt.png';
import targetIcon from '../../assets/stats/target.png';
import trophyIcon from '../../assets/stats/trophy.png';
import bulbIcon from '../../assets/study/bulb.png';
import type {
  AccountDto,
  ApiClient,
  GameDto,
  PlayerDetailsDto,
  PlayerDto,
} from '../../services/api.js';
import { GameLine } from '../history/GameRow.js';
import { describeOpponent, formatPlayedAt } from '../history/historyRows.js';
import { speedIcon } from '../history/speedIcon.js';
import { routeToHash } from '../navigation/route.js';
import { loadAllPages } from '../profile/loadGames.js';
import { percent } from '../profile/PlayerStats.js';
import { SPEEDS } from '../profile/RatingSection.js';
import {
  accuracyHistory,
  averageOf,
  computeStats,
  scorePercent,
} from '../stats/stats.js';
import { LESSONS, MISTAKES_ITEM, TRACK_LABELS } from '../study/lessons.js';
import { toProgress, type StudyProgress } from '../study/progress.js';
import { fetchPuzzles, type PuzzleSet } from '../study/puzzles.js';
import { recommendLessons } from '../study/recommend.js';
import { TRACK_ART, TRACK_BADGES } from '../study/trackArt.js';
import { Avatar } from '../ui/Avatar.js';
import { Icon, IconButton } from '../ui/Icon.js';
import { Panel } from '../ui/Panel.js';
import { ProgressBar } from '../ui/ProgressBar.js';
import { StatTiles, type Stat } from '../ui/StatTiles.js';
import {
  describeChange,
  describeOngoing,
  describeSuggestion,
  finishedGames,
  lessonsProgress,
  mainRating,
  ongoingGames,
  ratingChange,
  solvedCount,
  suggestOpponents,
  trackProgress,
  type OngoingGame,
} from './home.js';
import { MiniBoard } from './MiniBoard.js';

const ONGOING = 4;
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
  me: PlayerDetailsDto | null;
  players: readonly PlayerDto[];
  /** `null` quando o progresso ou os exercicios nao carregaram. */
  progress: StudyProgress | null;
  puzzles: PuzzleSet | null;
}

export function HomeView({ client, account, onOpenGame }: HomeViewProps) {
  const [data, setData] = useState<HomeData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadAllPages((page) => client.listGames(page)),
      client.findPlayer(account.id),
      // Sem as sugestoes e o progresso o resto da tela continua util.
      client.searchPlayers('', PLAYER_POOL).catch(() => []),
      client.listStudyItems().then(toProgress, () => null),
      fetchPuzzles(),
    ]).then(
      ([games, me, players, progress, puzzles]) => {
        if (active) {
          setData({ games, me, players, progress, puzzles });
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
      {/* No celular o menu nao tem marca: ela fica aqui. */}
      <div className="home-brand">
        <img src={logo} alt="BeChess" />
      </div>

      <div className="home-top">
        <header className="home-hero">
          <Avatar name={account.name} avatarUrl={account.avatarUrl} />
          <div className="home-hello">
            <h2>Olá, {account.name}!</h2>
            <p>{account.bio ?? 'Continue sua jornada no xadrez.'}</p>
            <a href={routeToHash({ name: 'profile' })}>Ver perfil</a>
          </div>
        </header>
        {data === null ? null : <Highlights data={data} />}

        <div className="home-actions">
          <a
            className="button-link button-link-primary"
            href={routeToHash({ name: 'newGame', invite: false })}
          >
            <img src={playIcon} alt="" />
            Nova partida
          </a>
          <a
            className="button-link"
            href={routeToHash({ name: 'newGame', invite: true })}
          >
            <img src={usersIcon} alt="" />
            Convidar jogador
          </a>
          <a
            className="button-link"
            href={routeToHash({ name: 'study', item: MISTAKES_ITEM })}
          >
            <img src={targetIcon} alt="" />
            Treinar com meus erros
          </a>
        </div>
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

/** Rating do ritmo mais jogado e exercicios resolvidos. */
function Highlights({ data }: { data: HomeData }) {
  const { me, progress } = data;
  const main = me === null ? null : mainRating(me.player);
  const change =
    me === null || main === null
      ? null
      : ratingChange(me.ratingHistory, main.speed, Date.now());
  const speed = SPEEDS.find((entry) => entry.id === main?.speed);

  return (
    <dl className="home-highlights">
      <div>
        <img src={speedIcon(speed?.label ?? null) ?? boltIcon} alt="" />
        <dt>{speed === undefined ? 'Rating' : `Rating ${speed.label}`}</dt>
        <dd>{main?.rating ?? '—'}</dd>
        <dd
          className={
            change === null || change === 0
              ? 'home-note'
              : change > 0
                ? 'home-note home-up'
                : 'home-note home-down'
          }
        >
          {main === null ? 'Jogue online para ter rating' : describeChange(change)}
        </dd>
      </div>
      <div>
        <img src={bulbIcon} alt="" />
        <dt>Exercícios resolvidos</dt>
        <dd>{progress === null ? '—' : solvedCount(progress)}</dd>
      </div>
    </dl>
  );
}

interface HomeSummaryProps {
  data: HomeData;
  account: AccountDto;
  onOpenGame(id: string): void;
}

function HomeSummary({ data, account, onOpenGame }: HomeSummaryProps) {
  const { games, me, players, progress, puzzles } = data;
  const { importNames } = account;
  const ongoing = ongoingGames(games);
  const [featured, ...others] = ongoing.slice(0, ONGOING);
  const finished = finishedGames(games);
  const accuracy = averageOf(
    accuracyHistory(finished, importNames).map((point) => point.accuracy),
  );
  const opponents =
    me === null ? [] : suggestOpponents(me.player, players, games).slice(0, OPPONENTS);
  // Na ordem da API, para recomendar o mesmo que a ala de estudos.
  const lessons = recommendLessons(
    games.filter((game) => game.status === 'finished').slice(0, STUDY_GAMES),
    importNames,
    LESSONS,
  ).lessons.slice(0, LESSON_COUNT);
  const study = puzzles === null || progress === null ? null : { puzzles, progress };
  const main = me === null ? null : mainRating(me.player);

  // O ritmo principal ja esta no topo; os outros ratings ficam aqui.
  const stats: Stat[] = [
    { label: 'Partidas', value: String(finished.length), icon: pawnIcon },
    {
      label: 'Aproveitamento',
      value: percent(scorePercent(computeStats(finished, importNames).total)),
      icon: trophyIcon,
    },
    { label: 'Precisão média', value: percent(accuracy), icon: targetIcon },
    ...SPEEDS.flatMap(({ id, label }) => {
      const rating = id === main?.speed ? null : (me?.player.ratings[id] ?? null);
      return rating === null
        ? []
        : [
            {
              label: `Rating ${label}`,
              value: String(rating.rating),
              icon: speedIcon(label) ?? boltIcon,
            },
          ];
    }),
  ];

  return (
    <>
      <StatTiles stats={stats} />

      <div className="home-grid">
        <Panel title="Em andamento" icon="play" art={knightIcon} className="home-ongoing">
          <img className="home-deco" src={darkKnight} alt="" />
          {featured === undefined ? (
            <div className="home-empty">
              <img src={sleeping} alt="" />
              <p className="panel-section-note">Nenhuma partida em andamento.</p>
            </div>
          ) : (
            <Featured entry={featured} onOpenGame={onOpenGame} />
          )}
          {others.length === 0 ? null : (
            <ul className="history-list">
              {others.map((entry) => (
                <li key={entry.game.id} className="history-row">
                  <div className="history-row-info">
                    <span>{describeOpponent(entry.game)}</span>
                    <span className="history-row-date">{describeOngoing(entry)}</span>
                  </div>
                  <IconButton
                    icon="play"
                    label="Continuar"
                    onClick={() => onOpenGame(entry.game.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Próximo treino"
          icon="target"
          art={targetIcon}
          className="home-training"
          action={{
            label: 'Todos os estudos',
            href: routeToHash({ name: 'study', item: null }),
          }}
        >
          <img className="home-deco" src={darkQueen} alt="" />
          {lessons.map(({ lesson, reason }) => {
            const done =
              study === null
                ? null
                : lessonsProgress([lesson], study.puzzles, study.progress);
            return (
              <a
                key={lesson.id}
                className="home-lesson"
                href={routeToHash({ name: 'study', item: lesson.id })}
              >
                <span className="home-badge">
                  <img src={TRACK_BADGES[lesson.track]} alt="" />
                </span>
                <span>
                  <strong>{lesson.title}</strong>
                  {reason === null ? null : <small>{reason}</small>}
                </span>
                <Icon name="chevron" />
                {done === null ? null : (
                  <>
                    <ProgressBar
                      value={done.solved}
                      max={done.total}
                      label={`Exercícios de ${lesson.title}`}
                    />
                    <small>
                      {done.solved} de {done.total} exercícios
                    </small>
                  </>
                )}
              </a>
            );
          })}
        </Panel>

        <Panel
          title="Trilhas de estudo"
          icon="book"
          art={bookIcon}
          action={{
            label: 'Ver trilhas',
            href: routeToHash({ name: 'study', item: null }),
          }}
        >
          {study === null ? (
            <p className="panel-section-note">
              Não foi possível carregar o seu progresso.
            </p>
          ) : (
            trackProgress(LESSONS, study.puzzles, study.progress).map(
              ({ track, solved, total }) => (
                <a
                  key={track}
                  className="home-track"
                  href={routeToHash({ name: 'study', item: null })}
                  title={`${String(solved)} de ${String(total)} exercícios`}
                >
                  <img className="home-track-art" src={TRACK_ART[track]} alt="" />
                  <span>{TRACK_LABELS[track]}</span>
                  <ProgressBar value={solved} max={total} label={TRACK_LABELS[track]} />
                  <span className="home-percent">
                    {total === 0 ? 0 : Math.round((100 * solved) / total)}%
                  </span>
                  <Icon name="chevron" />
                </a>
              ),
            )
          )}
        </Panel>

        <Panel
          title="Últimas partidas"
          icon="list"
          art={listIcon}
          className="home-grid-wide"
          action={{ label: 'Todas as partidas', href: routeToHash({ name: 'history' }) }}
        >
          {finished.length === 0 ? (
            <p className="panel-section-note">Nenhuma partida terminada ainda.</p>
          ) : (
            <ul className="history-list">
              {finished.slice(0, RECENT).map((game) => (
                <GameLine key={game.id} game={game} viewerId={account.id} owner={account}>
                  <IconButton
                    icon="open"
                    label="Abrir"
                    onClick={() => onOpenGame(game.id)}
                  />
                </GameLine>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Com quem jogar"
          icon="users"
          art={usersIcon}
          action={{
            label: 'Todos os jogadores',
            href: routeToHash({ name: 'players' }),
          }}
        >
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
                      <span>
                        {suggestion.player.name}
                        <small className="home-note">
                          {describeSuggestion(suggestion)}
                        </small>
                      </span>
                    </a>
                    <a
                      className="button-link home-invite"
                      href={routeToHash({ name: 'newGame', invite: true })}
                    >
                      <img src={playIcon} alt="" />
                      Convidar
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}

/** A partida que mais pede atencao, com a posicao a vista. */
function Featured({
  entry,
  onOpenGame,
}: {
  entry: OngoingGame;
  onOpenGame(id: string): void;
}) {
  const { game, state } = entry;
  return (
    <div className="home-featured">
      <MiniBoard fen={game.currentFen} color={game.playerColor ?? 'w'} />
      <div className="home-featured-info">
        <strong>{describeOpponent(game)}</strong>
        <span className={state === 'my-turn' ? 'home-note home-up' : 'home-note'}>
          {describeOngoing(entry)}
        </span>
        <span className="home-note">{formatPlayedAt(game.updatedAt)}</span>
        <button
          type="button"
          className="home-continue"
          onClick={() => onOpenGame(game.id)}
        >
          Continuar
          <Icon name="play" />
        </button>
      </div>
    </div>
  );
}
