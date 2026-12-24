import { describe, expect, it } from 'vitest';

import { STARTING_FEN } from '@chesslab/chess-core';

import { restoreGame } from './restoreGame.js';

const PGN = [
  '[Site "Chess.com"]',
  '[White "alice"]',
  '',
  '1. e4 {[%clk 0:09:59]} e5 {[%clk 0:09:58]} *',
].join('\n');

describe('restoreGame', () => {
  it('keeps headers and clocks of the source pgn', () => {
    const pgn = restoreGame(STARTING_FEN, ['e2e4', 'e7e5'], PGN)?.toPgn();
    expect(pgn).toContain('[Site "Chess.com"]');
    expect(pgn).toContain('[%clk 0:09:58]');
  });

  it('follows the saved moves when they diverge from the source', () => {
    const game = restoreGame(STARTING_FEN, ['e2e4', 'c7c5'], PGN);
    expect(game?.history().map((move) => move.uci)).toEqual(['e2e4', 'c7c5']);
    expect(game?.pgnHeaders().white).toBe('alice');
    expect(game?.moveClocks()).toEqual([599_000, null]);
  });

  it('is null for an illegal move', () => {
    expect(restoreGame(STARTING_FEN, ['e2e5'])).toBeNull();
  });
});
