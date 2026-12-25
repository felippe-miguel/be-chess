/** O que a tela inicial escolhe mostrar, a partir do que a API ja devolve. Puro. */
import type { GameDto, PlayerDto, Speed } from '../../services/api.js';
import { playedAt } from '../history/gameOrigin.js';
import { opponentName } from '../online/onlineSync.js';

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

export function describeSuggestion({ player, played }: OpponentSuggestion): string {
  const ratings = SPEED_IDS.flatMap((speed) => player.ratings[speed]?.rating ?? []);
  const best =
    ratings.length === 0 ? 'Sem rating' : `Rating ${String(Math.max(...ratings))}`;
  if (played === 0) {
    return best;
  }
  return `${best} · ${String(played)} ${played === 1 ? 'partida' : 'partidas'} entre vocês`;
}
