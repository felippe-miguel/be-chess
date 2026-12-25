import { describe, expect, it } from 'vitest';

import type { GameDto, OpponentType } from '../../services/api.js';
import { filterGames, type StatsFilter } from './statsFilter.js';

function game(
  id: string,
  opponentType: OpponentType,
  sourcePgn: string | null = null,
): GameDto {
  return {
    id,
    opponentType,
    sourcePgn,
    whiteName: null,
    blackName: null,
    createdAt: '2026-01-01',
  } as GameDto;
}

const GAMES = [
  game('online', 'online'),
  game('engine', 'engine'),
  game('local', 'human'),
  game('cc', 'human', '[Site "Chess.com"]'),
  game('li', 'human', '[Site "https://lichess.org/x"]'),
  game('pgn', 'human', '[Site "?"]'),
];

describe('filterGames', () => {
  it.each<[StatsFilter, string[]]>([
    ['all', ['online', 'engine', 'local', 'cc', 'li', 'pgn']],
    ['native', ['online', 'engine', 'local']],
    ['native-online', ['online']],
    ['native-engine', ['engine']],
    ['native-local', ['local']],
    ['imported', ['cc', 'li', 'pgn']],
    ['chesscom', ['cc']],
    ['lichess', ['li']],
    ['other-pgn', ['pgn']],
  ])('%s', (filter, ids) => {
    expect(filterGames(GAMES, filter).map((item) => item.id)).toEqual(ids);
  });
});
