import { describe, expect, it } from 'vitest';

import type { GameDto, PlayerDto } from '../../services/api.js';
import {
  describeSuggestion,
  finishedGames,
  ongoingGames,
  suggestOpponents,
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
    expect(found.map(describeSuggestion)).toEqual([
      'Rating 1900 · 1 partida entre vocês',
      'Rating 1350',
      'Rating 1700',
      'Sem rating',
    ]);
  });
});
