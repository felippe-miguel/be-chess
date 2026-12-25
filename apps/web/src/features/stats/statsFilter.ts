/** Filtro de origem das estatisticas (puro, ADR-008). */
import type { GameDto } from '../../services/api.js';
import { gameOrigin } from '../history/gameOrigin.js';

type Filtered = Pick<
  GameDto,
  'opponentType' | 'sourcePgn' | 'whiteName' | 'blackName' | 'createdAt'
>;

export const STATS_FILTER_GROUPS = [
  { label: null, options: [{ id: 'all', label: 'Todas' }] },
  {
    label: 'Nativas',
    options: [
      { id: 'native', label: 'Nativas: todas' },
      { id: 'native-online', label: 'Contra jogadores' },
      { id: 'native-engine', label: 'Contra o computador' },
      { id: 'native-local', label: 'Dois no mesmo tabuleiro' },
    ],
  },
  {
    label: 'Importadas',
    options: [
      { id: 'imported', label: 'Importadas: todas' },
      { id: 'chesscom', label: 'Chess.com' },
      { id: 'lichess', label: 'Lichess' },
      { id: 'other-pgn', label: 'Outros PGN' },
    ],
  },
] as const;

export type StatsFilter = (typeof STATS_FILTER_GROUPS)[number]['options'][number]['id'];

export function matchesFilter(game: Filtered, filter: StatsFilter): boolean {
  if (filter === 'all') {
    return true;
  }
  const origin = gameOrigin(game);
  switch (filter) {
    case 'native':
      return origin === null;
    case 'native-online':
      return origin === null && game.opponentType === 'online';
    case 'native-engine':
      return origin === null && game.opponentType === 'engine';
    case 'native-local':
      return origin === null && game.opponentType === 'human';
    case 'imported':
      return origin !== null;
    case 'chesscom':
      return origin === 'Chess.com';
    case 'lichess':
      return origin === 'Lichess';
    case 'other-pgn':
      return origin === 'Importada';
  }
}

export function filterGames<T extends Filtered>(
  games: readonly T[],
  filter: StatsFilter,
): T[] {
  return games.filter((game) => matchesFilter(game, filter));
}
