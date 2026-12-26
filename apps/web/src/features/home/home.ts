/** O que a tela inicial escolhe mostrar, a partir do que a API ja devolve. Puro. */
import type { GameDto, PlayerDto, RatingPointDto, Speed } from '../../services/api.js';
import { playedAt } from '../history/gameOrigin.js';
import { opponentName } from '../online/onlineSync.js';
import type { Lesson, Track } from '../study/lessons.js';
import { isSolved, type StudyProgress } from '../study/progress.js';
import type { PuzzleSet } from '../study/puzzles.js';

export type OngoingState = 'my-turn' | 'their-turn' | 'waiting' | 'local';

export interface OngoingGame {
  readonly game: GameDto;
  readonly state: OngoingState;
}

const ONGOING_ORDER: readonly OngoingState[] = [
  'my-turn',
  'their-turn',
  'waiting',
  'local',
];

function ongoingState(game: GameDto): OngoingState | null {
  if (game.status === 'waiting') {
    return 'waiting';
  }
  if (game.status !== 'in_progress') {
    return null;
  }
  if (game.opponentType !== 'online') {
    // Abrir a tela de jogo ja cria a partida: sem lance, nao ha o que retomar.
    return game.currentFen === game.initialFen ? null : 'local';
  }
  return game.currentFen.split(' ')[1] === game.playerColor ? 'my-turn' : 'their-turn';
}

/** Partidas por terminar: as que esperam por mim primeiro, depois as recentes. */
export function ongoingGames(games: readonly GameDto[]): OngoingGame[] {
  return games
    .flatMap((game) => {
      const state = ongoingState(game);
      return state === null ? [] : [{ game, state }];
    })
    .sort(
      (a, b) =>
        ONGOING_ORDER.indexOf(a.state) - ONGOING_ORDER.indexOf(b.state) ||
        Date.parse(b.game.updatedAt) - Date.parse(a.game.updatedAt),
    );
}

export function describeOngoing({ game, state }: OngoingGame): string {
  switch (state) {
    case 'my-turn':
      return 'Sua vez';
    case 'their-turn':
      return `Vez de ${opponentName(game) ?? 'adversário'}`;
    case 'waiting':
      return 'Aguardando adversário';
    case 'local':
      return 'Em andamento';
    default: {
      const exhaustiveCheck: never = state;
      return exhaustiveCheck;
    }
  }
}

export function finishedGames(games: readonly GameDto[]): GameDto[] {
  return games
    .filter((game) => game.status === 'finished')
    .sort((a, b) => Date.parse(playedAt(b)) - Date.parse(playedAt(a)));
}

export interface OpponentSuggestion {
  readonly player: PlayerDto;
  /** Partidas online encerradas entre os dois. */
  readonly played: number;
  /** Menor diferenca de rating num ritmo que os dois jogam. */
  readonly ratingGap: number | null;
}

const SPEED_IDS: readonly Speed[] = ['bullet', 'blitz', 'rapid'];

/** Atras de qualquer diferenca real; `Infinity` daria NaN na subtracao. */
const NO_GAP = 1e6;

function ratingGap(a: PlayerDto, b: PlayerDto): number | null {
  const gaps = SPEED_IDS.flatMap((speed) => {
    const mine = a.ratings[speed];
    const theirs = b.ratings[speed];
    return mine === null || theirs === null
      ? []
      : [Math.abs(mine.rating - theirs.rating)];
  });
  return gaps.length === 0 ? null : Math.min(...gaps);
}

/** Quem mais jogou comigo primeiro; depois, o rating mais proximo do meu. */
export function suggestOpponents(
  me: PlayerDto,
  players: readonly PlayerDto[],
  games: readonly GameDto[],
): OpponentSuggestion[] {
  const played = new Map<string, number>();
  for (const game of games) {
    if (game.opponentType !== 'online' || game.status !== 'finished') {
      continue;
    }
    const opponent = game.playerColor === 'b' ? game.whitePlayer : game.blackPlayer;
    if (opponent !== null) {
      played.set(opponent.id, (played.get(opponent.id) ?? 0) + 1);
    }
  }
  return players
    .filter((player) => player.id !== me.id)
    .map((player) => ({
      player,
      played: played.get(player.id) ?? 0,
      ratingGap: ratingGap(me, player),
    }))
    .sort(
      (a, b) => b.played - a.played || (a.ratingGap ?? NO_GAP) - (b.ratingGap ?? NO_GAP),
    );
}

/** O maior rating entre os ritmos; `null` para quem nao tem nenhum. */
export function bestRating(player: PlayerDto): number | null {
  const ratings = SPEED_IDS.flatMap((speed) => player.ratings[speed]?.rating ?? []);
  return ratings.length === 0 ? null : Math.max(...ratings);
}

export function describePlayed(played: number): string {
  if (played === 0) {
    return 'Ainda não jogaram';
  }
  return `${String(played)} ${played === 1 ? 'partida' : 'partidas'} entre vocês`;
}

export interface MainRating {
  readonly speed: Speed;
  readonly rating: number;
}

/** O rating do ritmo com mais partidas valendo; `null` para quem nao tem nenhum. */
export function mainRating(player: PlayerDto): MainRating | null {
  let best: MainRating | null = null;
  let most = 0;
  for (const speed of SPEED_IDS) {
    const found = player.ratings[speed];
    if (found !== null && found.games > most) {
      best = { speed, rating: found.rating };
      most = found.games;
    }
  }
  return best;
}

const RECENT_MS = 30 * 24 * 60 * 60 * 1000;

/** Quanto o rating do ritmo mudou em 30 dias; `null` sem partida no periodo. */
export function ratingChange(
  history: readonly RatingPointDto[],
  speed: Speed,
  now: number,
): number | null {
  const recent = history.filter(
    (point) => point.speed === speed && now - Date.parse(point.at) <= RECENT_MS,
  );
  return recent.length === 0 ? null : recent.reduce((sum, point) => sum + point.delta, 0);
}

export function describeChange(change: number | null): string {
  if (change === null) {
    return 'Sem partidas nos últimos 30 dias';
  }
  const signed = change > 0 ? `+${String(change)}` : String(change);
  return `${signed} em 30 dias`;
}

export interface Solved {
  readonly solved: number;
  readonly total: number;
}

/** Exercicios resolvidos de um conjunto de licoes. */
export function lessonsProgress(
  lessons: readonly Pick<Lesson, 'id'>[],
  puzzles: PuzzleSet,
  progress: StudyProgress,
): Solved {
  const exercises = lessons.flatMap((lesson) => puzzles.get(lesson.id) ?? []);
  return {
    solved: exercises.filter((exercise) => isSolved(progress, exercise.itemId)).length,
    total: exercises.length,
  };
}

export function trackProgress(
  lessons: readonly Pick<Lesson, 'id' | 'track'>[],
  puzzles: PuzzleSet,
  progress: StudyProgress,
): (Solved & { readonly track: Track })[] {
  return [...new Set(lessons.map((lesson) => lesson.track))].map((track) => ({
    track,
    ...lessonsProgress(
      lessons.filter((lesson) => lesson.track === track),
      puzzles,
      progress,
    ),
  }));
}

/** Tudo o que ja foi resolvido, das licoes e dos proprios erros. */
export function solvedCount(progress: StudyProgress): number {
  return [...progress.keys()].filter((id) => isSolved(progress, id)).length;
}
