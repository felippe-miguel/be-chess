import { describe, expect, it } from 'vitest';

import type { GameDto, PlayerDto } from '../../services/api.js';
import { toProgress } from '../study/progress.js';
import type { PuzzleSet } from '../study/puzzles.js';
import {
  describeChange,
  bestRating,
  describePlayed,
  finishedGames,
  mainRating,
  ongoingGames,
  ratingChange,
  solvedCount,
  suggestOpponents,
  trackProgress,
} from './home.js';

const WHITE_TO_MOVE = 'x w - - 0 1';
const BLACK_TO_MOVE = 'x b - - 0 1';

function game(id: string, overrides: Partial<GameDto>): GameDto {
  return {
    id,
    status: 'in_progress',
    opponentType: 'online',
    playerColor: 'w',
    initialFen: 'start',
    currentFen: WHITE_TO_MOVE,
    sourcePgn: null,
    whiteName: null,
    blackName: null,
    whitePlayer: null,
    blackPlayer: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as GameDto;
}

function player(id: string, blitz: number | null): PlayerDto {
  const rating = blitz === null ? null : { rating: blitz, games: 5 };
  return {
    id,
    name: id,
    ratings: { bullet: null, blitz: rating, rapid: null },
  } as PlayerDto;
}

describe('ongoingGames', () => {
  it('puts the games waiting for me first', () => {
    const found = ongoingGames([
      game('local', { opponentType: 'engine' }),
      game('invite', { status: 'waiting' }),
      game('theirs', { currentFen: BLACK_TO_MOVE }),
      game('mine', { playerColor: 'b', currentFen: BLACK_TO_MOVE }),
    ]);
    expect(found.map((entry) => [entry.game.id, entry.state])).toEqual([
      ['mine', 'my-turn'],
      ['theirs', 'their-turn'],
      ['invite', 'waiting'],
      ['local', 'local'],
    ]);
  });

  it('skips finished games and local games without moves', () => {
    expect(
      ongoingGames([
        game('done', { status: 'finished' }),
        game('empty', { opponentType: 'human', currentFen: 'start' }),
      ]),
    ).toEqual([]);
  });
});

describe('finishedGames', () => {
  it('orders by when the game was played, not when it was imported', () => {
    const found = finishedGames([
      game('imported', {
        status: 'finished',
        sourcePgn: '[Date "2020.05.01"]',
        createdAt: '2026-03-01T00:00:00.000Z',
      }),
      game('native', { status: 'finished' }),
      game('open', {}),
    ]);
    expect(found.map((entry) => entry.id)).toEqual(['native', 'imported']);
  });
});

describe('suggestOpponents', () => {
  it('ranks past opponents, then the closest rating, then the unrated', () => {
    const me = player('me', 1300);
    const found = suggestOpponents(
      me,
      [
        me,
        player('unrated', null),
        player('far', 1700),
        player('near', 1350),
        player('rival', 1900),
      ],
      [
        game('g', {
          status: 'finished',
          playerColor: 'b',
          whitePlayer: { id: 'rival', name: 'rival', avatarUrl: null },
        }),
      ],
    );
    expect(found.map((entry) => entry.player.id)).toEqual([
      'rival',
      'near',
      'far',
      'unrated',
    ]);
    expect(found.map((entry) => bestRating(entry.player))).toEqual([
      1900,
      1350,
      1700,
      null,
    ]);
    expect(found.map((entry) => describePlayed(entry.played))[0]).toBe(
      '1 partida entre vocês',
    );
  });
});

describe('mainRating', () => {
  it('takes the speed with the most rated games', () => {
    const me = {
      ratings: {
        bullet: { rating: 1800, games: 1 },
        blitz: { rating: 1500, games: 9 },
        rapid: null,
      },
    } as PlayerDto;
    expect(mainRating(me)).toEqual({ speed: 'blitz', rating: 1500 });
    expect(mainRating(player('unrated', null))).toBeNull();
  });
});

describe('ratingChange', () => {
  const now = Date.parse('2026-03-01T00:00:00.000Z');
  const point = (speed: 'blitz' | 'rapid', delta: number, at: string) => ({
    gameId: at,
    speed,
    rating: 1500,
    delta,
    at,
  });

  it('adds up the last 30 days of one speed', () => {
    const history = [
      point('blitz', 40, '2026-01-01T00:00:00.000Z'),
      point('blitz', 12, '2026-02-10T00:00:00.000Z'),
      point('blitz', -4, '2026-02-20T00:00:00.000Z'),
      point('rapid', 30, '2026-02-20T00:00:00.000Z'),
    ];
    expect(ratingChange(history, 'blitz', now)).toBe(8);
    expect(ratingChange([], 'blitz', now)).toBeNull();
    expect([8, 0, -3, null].map(describeChange)).toEqual([
      '+8 em 30 dias',
      '0 em 30 dias',
      '-3 em 30 dias',
      'Sem partidas nos últimos 30 dias',
    ]);
  });
});

describe('study progress', () => {
  const exercise = (itemId: string) => ({
    itemId,
    fen: 'x',
    setup: [],
    solution: [],
    alternatives: [],
  });
  const puzzles: PuzzleSet = new Map([
    ['a', [exercise('puzzle:1'), exercise('puzzle:2')]],
    ['b', [exercise('puzzle:3')]],
  ]);
  const item = (itemId: string, solvedAt: string | null) => ({
    itemId,
    attempts: 1,
    solvedAt,
    lastAttemptAt: '2026-01-01T00:00:00.000Z',
  });
  const progress = toProgress([
    item('puzzle:1', '2026-01-01T00:00:00.000Z'),
    item('puzzle:3', null),
    item('mistake:g:4', '2026-01-01T00:00:00.000Z'),
  ]);

  it('counts solved exercises per track', () => {
    expect(
      trackProgress(
        [
          { id: 'a', track: 'mates' },
          { id: 'b', track: 'endgames' },
        ],
        puzzles,
        progress,
      ),
    ).toEqual([
      { track: 'mates', solved: 1, total: 2 },
      { track: 'endgames', solved: 0, total: 1 },
    ]);
  });

  it('counts own mistakes among the solved exercises', () => {
    expect(solvedCount(progress)).toBe(2);
  });
});
