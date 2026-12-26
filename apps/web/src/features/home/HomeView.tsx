/** Tela inicial (`#/`): o que continuar, com quem jogar e o que treinar. */
import { useEffect, useState } from 'react';

import logo from '../../assets/logo.png';
import athenaBoard from '../../assets/home/athena-board.png';
import athenaWaving from '../../assets/home/athena-waving.png';
import crownStone from '../../assets/home/crown-stone.png';
import knightStone from '../../assets/home/knight-stone.png';
import puzzleIcon from '../../assets/home/puzzle.png';
import knightIcon from '../../assets/games/knight.png';
import listIcon from '../../assets/nav/list.png';
import playIcon from '../../assets/nav/play.png';
import usersIcon from '../../assets/nav/users.png';
import blackKing from '../../assets/pieces/bK.png';
import whiteKing from '../../assets/pieces/wK.png';
import pawnIcon from '../../assets/pieces/wP.png';
import boltIcon from '../../assets/stats/bolt.png';
import targetIcon from '../../assets/stats/target.png';
import trophyIcon from '../../assets/stats/trophy.png';
import type {
  AccountDto,
  ApiClient,
  GameDto,
  PlayerDetailsDto,
  PlayerDto,
} from '../../services/api.js';
import { playedAt } from '../history/gameOrigin.js';
import { GameLine } from '../history/GameRow.js';
import { describeOpponent, formatPlayedAt } from '../history/historyRows.js';
import { speedIcon } from '../history/speedIcon.js';
import { routeToHash } from '../navigation/route.js';
import { accuracyTrend } from '../profile/chart.js';
import { loadAllPages } from '../profile/loadGames.js';
import { percent } from '../profile/PlayerStats.js';
import { SPEEDS } from '../profile/RatingSection.js';
import {
  accuracyHistory,
  averageOf,
  computeStats,
  outcomeOf,
  ownColor,
  scorePercent,
} from '../stats/stats.js';
import { LESSONS, MISTAKES_ITEM } from '../study/lessons.js';
import { toProgress, type StudyProgress } from '../study/progress.js';
import { fetchPuzzles, type PuzzleSet } from '../study/puzzles.js';
import { recommendLessons } from '../study/recommend.js';
import { TRACK_BADGES } from '../study/trackArt.js';
import { Avatar } from '../ui/Avatar.js';
import { Icon, IconButton } from '../ui/Icon.js';
import { Panel } from '../ui/Panel.js';
import { ProgressBar } from '../ui/ProgressBar.js';
import { achievements } from './achievements.js';
import { WEEKS } from './activity.js';
import {
  bestRating,
  describeChange,
  describeOngoing,
  describePlayed,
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
import { HomeAside } from './HomeAside.js';
import { MiniBoard } from './MiniBoard.js';

const ONGOING = 3;
const RECENT = 4;
const OPPONENTS = 3;
/** A mesma janela que a ala de estudos usa para recomendar. */
const STUDY_GAMES = 30;
/** O maximo que a busca de jogadores devolve. */
const PLAYER_POOL = 50;
const OUTCOME_SCORE = { wins: 100, draws: 50, losses: 0 } as const;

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

      <div className="home-layout">
        <div className="home-main">
          <header className="home-hero">
            <Avatar name={account.name} avatarUrl={account.avatarUrl} />
            <div className="home-hello">
              <h2>Olá, {account.name}!</h2>
              <p>{account.bio ?? 'Continue sua jornada no xadrez.'}</p>
              <a href={routeToHash({ name: 'profile' })}>Ver perfil</a>
            </div>
            {data === null ? null : <Highlights data={data} />}
          </header>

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

          {failed ? (
            <p className="history-row-error">Não foi possível carregar o seu resumo.</p>
          ) : data === null ? (
            <p className="history-empty">Carregando...</p>
          ) : (
            <HomeSummary data={data} account={account} onOpenGame={onOpenGame} />
          )}
        </div>

        {data === null ? null : <Aside data={data} account={account} />}
      </div>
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
        <img src={puzzleIcon} alt="" />
        <dt>Exercícios resolvidos</dt>
        <dd>{progress === null ? '—' : solvedCount(progress)}</dd>
      </div>
    </dl>
  );
}

function Aside({ data, account }: { data: HomeData; account: AccountDto }) {
  const { games, me, progress, puzzles } = data;
  const finished = finishedGames(games);
  const study = puzzles === null || progress === null ? null : { puzzles, progress };
  const main = me === null ? null : mainRating(me.player);
  const since = Date.now() - WEEKS * 7 * 24 * 60 * 60 * 1000;
  const rated =
    me?.ratingHistory.filter(
      (point) => point.speed === main?.speed && Date.parse(point.at) >= since,
    ) ?? [];

  return (
    <HomeAside
      times={[
        ...finished.map((game) => Date.parse(playedAt(game))),
        ...[...(progress?.values() ?? [])].map((item) => Date.parse(item.lastAttemptAt)),
      ]}
      points={
        rated.length === 0 ? null : rated.reduce((sum, point) => sum + point.delta, 0)
      }
      awards={achievements({
        finished,
        names: account.importNames,
        solved: progress === null ? 0 : solvedCount(progress),
        tracks:
          study === null ? [] : trackProgress(LESSONS, study.puzzles, study.progress),
      })}
      study={study}
    />
  );
}

/** Diferenca dos ultimos 30 dias para os 30 anteriores, quando ha as duas. */
function Trend({ value }: { value: number | null }) {
  return value === null ? null : (
    <small
      className={value < 0 ? 'home-trend home-down' : 'home-trend home-up'}
      title="Últimos 30 dias contra os 30 anteriores"
    >
      {value < 0 ? '▼' : '▲'} {Math.abs(Math.round(value))}%
    </small>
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
  const accuracies = accuracyHistory(finished, importNames);
  const scores = finished.flatMap((game) => {
    const color = ownColor(game, importNames);
    const outcome = color === null ? null : outcomeOf(game, color);
    return outcome === null
      ? []
      : [{ playedAt: playedAt(game), accuracy: OUTCOME_SCORE[outcome] }];
  });
  const opponents =
    me === null ? [] : suggestOpponents(me.player, players, games).slice(0, OPPONENTS);
  // Na ordem da API, para recomendar o mesmo que a ala de estudos.
  const training = recommendLessons(
    games.filter((game) => game.status === 'finished').slice(0, STUDY_GAMES),
    importNames,
    LESSONS,
  ).lessons[0];
  const done =
    training === undefined || puzzles === null || progress === null
      ? null
      : lessonsProgress([training.lesson], puzzles, progress);
  const main = me === null ? null : mainRating(me.player);
  const now = Date.now();

  // O ritmo principal ja esta no topo; os outros ratings ficam aqui.
  const stats = [
    { label: 'Partidas', value: String(finished.length), icon: pawnIcon, trend: null },
    {
      label: 'Aproveitamento',
      value: percent(scorePercent(computeStats(finished, importNames).total)),
      icon: trophyIcon,
      trend: accuracyTrend(scores, now),
    },
    {
      label: 'Precisão média',
      value: percent(averageOf(accuracies.map((point) => point.accuracy))),
      icon: targetIcon,
      trend: accuracyTrend(accuracies, now),
    },
    ...SPEEDS.flatMap(({ id, label }) => {
      const rating = id === main?.speed ? null : (me?.player.ratings[id] ?? null);
      return rating === null
        ? []
        : [
            {
              label: `Rating ${label}`,
              value: String(rating.rating),
              icon: speedIcon(label) ?? boltIcon,
              trend: null,
            },
          ];
    }),
  ];

  return (
    <>
      <dl className="profile-card home-stats">
        {stats.map(({ label, value, icon, trend }) => (
          <div key={label}>
            <img src={icon} alt="" />
            <dt>{label}</dt>
            <dd>
              {value}
              <Trend value={trend} />
            </dd>
          </div>
        ))}
      </dl>

      <div className="home-grid">
        <Panel title="Em andamento" icon="play" art={knightIcon} className="home-ongoing">
          {featured === undefined ? (
            <div className="home-empty">
              <img src={athenaBoard} alt="" />
              <p className="panel-section-note">Nenhuma partida em andamento.</p>
            </div>
          ) : (
            <>
              <img className="home-deco" src={knightStone} alt="" />
              <Featured entry={featured} onOpenGame={onOpenGame} />
            </>
          )}
          {others.length === 0 ? null : (
            <ul className="home-others">
              {others.map((entry) => (
                <li key={entry.game.id}>
                  <span>{describeOpponent(entry.game)}</span>
                  <span className="home-note">{describeOngoing(entry)}</span>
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
          <img className="home-deco" src={crownStone} alt="" />
          {training === undefined ? null : (
            <a
              className="home-lesson"
              href={routeToHash({ name: 'study', item: training.lesson.id })}
            >
              <span className="home-badge">
                <img src={TRACK_BADGES[training.lesson.track]} alt="" />
              </span>
              <span className="home-lesson-text">
                <strong>{training.lesson.title}</strong>
                <small>{training.reason ?? 'Sugestão para começar.'}</small>
              </span>
              {done === null ? null : (
                <span className="home-lesson-progress">
                  <ProgressBar
                    value={done.solved}
                    max={done.total}
                    label={`Exercícios de ${training.lesson.title}`}
                  />
                  <small>
                    {done.solved} de {done.total} exercícios
                  </small>
                </span>
              )}
              <span className="home-lesson-go" aria-hidden="true">
                <Icon name="play" />
              </span>
            </a>
          )}
        </Panel>

        <Panel
          title="Últimas partidas"
          icon="list"
          art={listIcon}
          action={{ label: 'Ver todas', href: routeToHash({ name: 'history' }) }}
        >
          {finished.length === 0 ? (
            <p className="panel-section-note">Nenhuma partida terminada ainda.</p>
          ) : (
            <ul className="home-lines">
              {finished.slice(0, RECENT).map((game) => (
                <GameLine key={game.id} game={game} viewerId={account.id} owner={account}>
                  <IconButton
                    icon="play"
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
          action={{ label: 'Ver todos', href: routeToHash({ name: 'players' }) }}
        >
          {opponents.length === 0 ? (
            <div className="home-empty">
              <img src={athenaWaving} alt="" />
              <p className="panel-section-note">Nenhum outro jogador por aqui ainda.</p>
            </div>
          ) : (
            <ul className="home-lines">
              {opponents.map(({ player, played }) => {
                const rating = bestRating(player);
                return (
                  <li key={player.id} className="home-opponent">
                    <a href={routeToHash({ name: 'player', id: player.id })}>
                      <Avatar name={player.name} avatarUrl={player.avatarUrl} />
                      <span>
                        {player.name}
                        <small className="home-note">{describePlayed(played)}</small>
                      </span>
                    </a>
                    {rating === null ? null : (
                      <span className="home-rating" title="Melhor rating">
                        {rating}
                      </span>
                    )}
                    <a
                      className="button-link home-invite"
                      href={routeToHash({ name: 'newGame', invite: true })}
                      aria-label={`Convidar ${player.name}`}
                      title="Cria um link de convite para enviar à pessoa"
                    >
                      <img src={playIcon} alt="" />
                    </a>
                  </li>
                );
              })}
            </ul>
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
  const color = game.playerColor;
  return (
    <div className="home-featured">
      <MiniBoard fen={game.currentFen} color={color ?? 'w'} />
      <div className="home-featured-info">
        <strong>{describeOpponent(game)}</strong>
        <span className="home-note">{formatPlayedAt(game.updatedAt)}</span>
        {color === null ? null : (
          <span className="home-side">
            <img src={color === 'w' ? whiteKing : blackKing} alt="" />
            Você joga de {color === 'w' ? 'brancas' : 'pretas'}
          </span>
        )}
        <span className={state === 'my-turn' ? 'home-note home-up' : 'home-note'}>
          {describeOngoing(entry)}
        </span>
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
