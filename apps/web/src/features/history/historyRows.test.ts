import { describe, expect, it } from 'vitest';

import type { GameDto } from '../../services/api.js';
import {
  canDeleteGame,
  describeOpponent,
  describeResult,
  formatPlayedAt,
  removeGameRow,
} from './historyRows.js';

function makeGame(overrides: Partial<GameDto> = {}): GameDto {
  return {
    id: 'game-1',
    playerId: 'player-1',
    opponentType: 'human',
    playerColor: null,
    engine: null,
    whiteName: null,
    blackName: null,
    whiteElo: null,
    blackElo: null,
    sourcePgn: null,
    initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    currentFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    status: 'in_progress',
    result: null,
    resultReason: null,
    timeControl: null,
    clock: null,
    whitePlayer: null,
    blackPlayer: null,
    inviteCode: null,
    drawOfferedBy: null,
    rematchGameId: null,
    viewerRole: 'participant',
    createdAt: '2026-01-15T10:30:00.000Z',
    updatedAt: '2026-01-15T10:30:00.000Z',
    ...overrides,
  };
}

describe('describeOpponent', () => {
  it('describes a hot-seat game', () => {
    expect(describeOpponent(makeGame({ opponentType: 'human' }))).toBe('Hot-seat');
  });

  it('names the players of an imported game', () => {
    const game = makeGame({ whiteName: 'alice', blackName: 'bob' });
    expect(describeOpponent(game)).toBe('alice × bob');
  });

  it('fills in the side whose name the pgn did not carry', () => {
    expect(describeOpponent(makeGame({ whiteName: 'alice' }))).toBe('alice × Pretas');
    expect(describeOpponent(makeGame({ blackName: 'bob' }))).toBe('Brancas × bob');
  });

  it('describes an engine game using the ladder label', () => {
    const game = makeGame({
      opponentType: 'engine',
      engine: { name: 'Stockfish', elo: 1600, level: 'club' },
    });
    expect(describeOpponent(game)).toBe('Computador — Clube (~1600 Elo)');
  });

  it('falls back to the Elo when the level no longer exists in the ladder', () => {
    const game = makeGame({
      opponentType: 'engine',
      engine: { name: 'Stockfish', elo: 1450, level: 'nivel-removido' },
    });
    expect(describeOpponent(game)).toBe('Computador — ~1450 Elo');
  });

  it('falls back to a generic label when the level is unknown and elo is null', () => {
    const game = makeGame({
      opponentType: 'engine',
      engine: { name: 'Stockfish', elo: null, level: 'nivel-removido' },
    });
    expect(describeOpponent(game)).toBe('Computador');
  });

  it('falls back to a generic label when engine metadata is entirely missing', () => {
    const game = makeGame({ opponentType: 'engine', engine: null });
    expect(describeOpponent(game)).toBe('Computador');
  });
});

describe('describeResult', () => {
  it('describes a game in progress', () => {
    expect(describeResult(makeGame({ status: 'in_progress' }))).toBe('Em andamento');
  });

  it('describes an abandoned game', () => {
    expect(describeResult(makeGame({ status: 'abandoned' }))).toBe('Abandonada');
  });

  it('describes checkmate won by white', () => {
    const game = makeGame({
      status: 'finished',
      result: '1-0',
      resultReason: 'checkmate',
    });
    expect(describeResult(game)).toBe('Vitória das brancas (xeque-mate)');
  });

  it('describes checkmate won by black', () => {
    const game = makeGame({
      status: 'finished',
      result: '0-1',
      resultReason: 'checkmate',
    });
    expect(describeResult(game)).toBe('Vitória das pretas (xeque-mate)');
  });

  it('describes stalemate', () => {
    const game = makeGame({
      status: 'finished',
      result: '1/2-1/2',
      resultReason: 'stalemate',
    });
    expect(describeResult(game)).toBe('Empate (afogamento)');
  });

  it('describes insufficient material', () => {
    const game = makeGame({
      status: 'finished',
      result: '1/2-1/2',
      resultReason: 'insufficient_material',
    });
    expect(describeResult(game)).toBe('Empate (material insuficiente)');
  });

  it('describes threefold repetition', () => {
    const game = makeGame({
      status: 'finished',
      result: '1/2-1/2',
      resultReason: 'threefold_repetition',
    });
    expect(describeResult(game)).toBe('Empate (repetição tripla)');
  });

  it('describes the fifty-move rule', () => {
    const game = makeGame({
      status: 'finished',
      result: '1/2-1/2',
      resultReason: 'fifty_move_rule',
    });
    expect(describeResult(game)).toBe('Empate (regra dos 50 movimentos)');
  });

  it('describes a result declared by the pgn, without a reason', () => {
    const declared = (result: GameDto['result']) =>
      describeResult(makeGame({ status: 'finished', result, resultReason: null }));
    expect(declared('1-0')).toBe('Vitória das brancas');
    expect(declared('0-1')).toBe('Vitória das pretas');
    expect(declared('1/2-1/2')).toBe('Empate');
  });

  it('falls back when finished without a result/reason', () => {
    const game = makeGame({ status: 'finished', result: null, resultReason: null });
    expect(describeResult(game)).toBe('Finalizada');
  });
});

describe('removeGameRow', () => {
  it('removes the game with the matching id', () => {
    const games = [makeGame({ id: 'game-1' }), makeGame({ id: 'game-2' })];
    expect(removeGameRow(games, 'game-1')).toEqual([makeGame({ id: 'game-2' })]);
  });

  it('returns an equivalent list when the id is not found', () => {
    const games = [makeGame({ id: 'game-1' })];
    expect(removeGameRow(games, 'game-2')).toEqual(games);
  });

  it('does not mutate the original list', () => {
    const games = [makeGame({ id: 'game-1' }), makeGame({ id: 'game-2' })];
    removeGameRow(games, 'game-1');
    expect(games).toHaveLength(2);
  });
});

describe('formatPlayedAt', () => {
  it('formats a valid ISO 8601 date', () => {
    const formatted = formatPlayedAt('2026-01-15T10:30:00.000Z');
    expect(formatted.length).toBeGreaterThan(0);
  });

  it('returns an empty string for invalid input, never throwing', () => {
    expect(formatPlayedAt('nao-e-uma-data')).toBe('');
    expect(formatPlayedAt('')).toBe('');
  });
});

describe('partida online', () => {
  const online = (overrides: Partial<GameDto> = {}) =>
    makeGame({
      opponentType: 'online',
      playerColor: 'b',
      whitePlayer: { id: 'a', name: 'Ana', avatarUrl: null },
      ...overrides,
    });

  it('nomeia o adversario', () => {
    expect(describeOpponent(online())).toBe('Online — Ana');
    expect(describeOpponent(online({ playerColor: 'w' }))).toBe('Online');
  });

  it('descreve espera, cancelamento e os motivos novos', () => {
    expect(describeResult(online({ status: 'waiting' }))).toBe('Aguardando adversário');
    expect(describeResult(online({ status: 'abandoned' }))).toBe('Cancelada');
    const finished = { status: 'finished', result: '0-1' } as const;
    expect(describeResult(online({ ...finished, resultReason: 'resignation' }))).toBe(
      'Vitória das pretas (desistência)',
    );
    expect(describeResult(online({ ...finished, resultReason: 'abandonment' }))).toBe(
      'Vitória das pretas (abandono)',
    );
    expect(
      describeResult(
        online({ status: 'finished', result: '1/2-1/2', resultReason: 'agreement' }),
      ),
    ).toBe('Empate (acordo)');
  });

  it('nao deixa excluir a que tambem e do adversario', () => {
    expect(canDeleteGame(online())).toBe(false);
    expect(canDeleteGame(online({ status: 'finished' }))).toBe(false);
    expect(canDeleteGame(online({ status: 'waiting' }))).toBe(true);
    expect(canDeleteGame(makeGame())).toBe(true);
  });
});
