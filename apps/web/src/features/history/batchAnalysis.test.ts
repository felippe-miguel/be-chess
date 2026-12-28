import { describe, expect, it, vi } from 'vitest';

import { chessRules } from '@bechess/chess-core';
import type { ChessEngine } from '@bechess/chess-engine';

import type { GameDto, GameWithMoves } from '../../services/api.js';
import { analyzeGame, canAnalyze } from './batchAnalysis.js';

function found(sans: string[]): GameWithMoves {
  const game = chessRules.createGame();
  const initialFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  for (const san of sans) {
    game.move(san);
  }
  return {
    game: { initialFen, sourcePgn: null },
    moves: game.history().map((move) => ({ uci: move.uci })),
  } as unknown as GameWithMoves;
}

const engine = {
  bestMove: vi.fn(async () => ({ bestMove: null, lines: [] })),
} as unknown as ChessEngine;

function run(sans: string[], isCancelled = () => false) {
  const client = {
    findGame: vi.fn(async () => found(sans)),
    saveAnalysis: vi.fn(async () => undefined),
  };
  const result = analyzeGame({
    client,
    engine,
    gameId: 'g1',
    book: null,
    isCancelled,
    onProgress: () => undefined,
  });
  return { client, result };
}

describe('analyzeGame', () => {
  it('grava todas as posicoes e a precisao', async () => {
    const { client, result } = run(['e4', 'e5', 'Nf3']);

    await expect(result).resolves.toMatchObject({ status: 'saved' });
    expect(client.saveAnalysis).toHaveBeenCalledWith(
      'g1',
      expect.objectContaining({ length: 4 }),
      expect.objectContaining({
        white: expect.any(Number),
        insights: { white: expect.any(Object), black: expect.any(Object) },
      }),
    );
  });

  it('nao grava quando interrompida', async () => {
    let checks = 0;
    const { client, result } = run(['e4', 'e5'], () => ++checks > 2);

    await expect(result).resolves.toEqual({ status: 'cancelled' });
    expect(client.saveAnalysis).not.toHaveBeenCalled();
  });

  it('pula partida sem lance dos dois lados', async () => {
    const { client, result } = run(['e4']);

    await expect(result).resolves.toEqual({ status: 'skipped' });
    expect(client.saveAnalysis).not.toHaveBeenCalled();
  });
});

describe('canAnalyze', () => {
  it('so a terminada e ainda sem precisao', () => {
    const game = (status: string, accuracy: unknown) =>
      ({ status, accuracy }) as unknown as GameDto;

    expect(canAnalyze(game('finished', null))).toBe(true);
    expect(canAnalyze(game('active', null))).toBe(false);
    expect(canAnalyze(game('finished', { white: 1, black: 1 }))).toBe(false);
  });
});
