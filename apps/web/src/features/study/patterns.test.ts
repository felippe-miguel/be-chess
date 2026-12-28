import { describe, expect, it, vi } from 'vitest';

import { chessRules } from '@bechess/chess-core';

import type { AccuracyDto, GameDto, TrainingGameDto } from '../../services/api.js';
import { INSIGHTS } from '../review/insights.js';
import type { PositionAnalysis } from '../review/reviewModel.js';
import { backfillInsights, backfillTargets } from './backfill.js';
import { LESSONS } from './lessons.js';
import { PATTERN_LESSONS, playerPatterns } from './patterns.js';

type Counts = Record<string, number>;

function game(day: number, white: Counts | null, extra: Partial<GameDto> = {}): GameDto {
  return {
    id: `g${String(day)}`,
    opponentType: 'human',
    playerColor: 'w',
    whiteName: null,
    blackName: 'Bia',
    blackPlayer: null,
    whitePlayer: null,
    sourcePgn: null,
    createdAt: `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`,
    accuracy: {
      white: 80,
      black: 80,
      ...(white === null ? {} : { insights: { white, black: { fork: 9 } } }),
    },
    ...extra,
  } as GameDto;
}

describe('playerPatterns', () => {
  it('pede mais partidas antes de falar em padrao', () => {
    const games = [game(1, { 'hanging-piece': 2 }), game(2, { 'hanging-piece': 1 })];
    expect(playerPatterns(games, [])).toEqual({
      games: 2,
      missing: 1,
      weaknesses: [],
      strengths: [],
      advice: null,
    });
  });

  it('ordena por partidas, nao pelo total, e liga a licao e o conselho', () => {
    const { weaknesses, strengths, advice } = playerPatterns(
      [
        game(1, { 'allowed-fork': 9, 'hanging-piece': 1, developed: 4 }),
        game(2, { 'allowed-fork': 9, 'hanging-piece': 1, fork: 1 }),
        game(3, { 'hanging-piece': 1, 'early-queen': 5 }),
        game(4, { fork: 1 }),
        game(5, {}),
      ],
      [],
    );
    expect(
      weaknesses.map((point) => [point.id, point.games.length, point.total]),
    ).toEqual([
      ['hanging-piece', 3, 3],
      ['allowed-fork', 2, 18],
    ]);
    expect(weaknesses[0]).toMatchObject({
      text: 'Deixou peças penduradas',
      lessonId: 'peca-sem-defesa',
    });
    expect(weaknesses[0]?.games.map(({ id }) => id)).toEqual(['g3', 'g2', 'g1']);
    expect(weaknesses[0]?.games[0]?.label).toBe('vs Bia, 03/01');
    expect(advice).toContain('atacada');
    // Desenvolver em 1 de 5 e corriqueiro demais para ser forca.
    expect(strengths.map(({ id }) => id)).toEqual(['fork']);
    expect(strengths[0]?.lessonId).toBeNull();
  });

  it('poe o corriqueiro depois do que e mais raro', () => {
    const games = [
      game(1, { developed: 4, fork: 1 }),
      game(2, { developed: 4, fork: 1 }),
      game(3, { developed: 4 }),
    ];
    expect(playerPatterns(games, []).strengths.map(({ id }) => id)).toEqual([
      'fork',
      'developed',
    ]);
  });

  it('olha so as 20 recentes, do lado certo, sem hot-seat', () => {
    const old = Array.from({ length: 2 }, (_, i) => game(i + 1, { fork: 1 }));
    const recent = Array.from({ length: 20 }, (_, i) => game(i + 3, {}));
    const hotSeat = game(30, { fork: 1 }, { playerColor: null });
    const patterns = playerPatterns([...old, ...recent, hotSeat], []);
    expect(patterns.games).toBe(20);
    expect(patterns.strengths).toEqual([]);
    // Na importada o nome diz o lado: aqui o jogador esta de pretas.
    const black = [1, 2, 3].map((day) =>
      game(day, {}, { playerColor: null, whiteName: 'Ana', blackName: 'Eu' }),
    );
    expect(playerPatterns(black, ['Eu']).strengths[0]?.total).toBe(27);
  });

  it('so cita licoes e etiquetas que existem', () => {
    const lessons = new Set(LESSONS.map((lesson) => lesson.id));
    for (const [id, lesson] of Object.entries(PATTERN_LESSONS)) {
      expect(INSIGHTS[id]?.tone, id).toBe('bad');
      expect(lessons.has(lesson), lesson).toBe(true);
    }
  });
});

/** Uma partida de dois lances com todas as posicoes analisadas. */
function training(id: string): TrainingGameDto {
  const chess = chessRules.createGame();
  const initialFen = chess.snapshot().fen;
  const moves = ['e4', 'e5'].map((san) => chess.move(san)!);
  const positions: PositionAnalysis[] = [initialFen, ...moves.map((m) => m.fenAfter)].map(
    (fen, ply) => ({
      ply,
      fen,
      cpWhitePov: 0,
      bestMove: null,
      candidates: [],
      depth: 12,
    }),
  );
  return {
    game: { id, initialFen, sourcePgn: null } as GameDto,
    moves: moves.map(({ uci }) => ({ uci })) as TrainingGameDto['moves'],
    positions,
  };
}

describe('backfill', () => {
  it('escolhe as analisadas recentes que ainda nao tem etiquetas', () => {
    const games = [
      game(1, null),
      game(2, {}),
      game(3, null, { playerColor: null }),
      game(4, null, { accuracy: null }),
    ];
    expect(backfillTargets(games, [])).toEqual(['g1']);
  });

  function run(client: Partial<Parameters<typeof backfillInsights>[0]['client']>) {
    const saveAnalysis = vi.fn(async () => undefined);
    const read = new Map<string, AccuracyDto>();
    const progress: number[] = [];
    const done = backfillInsights({
      client: {
        listTrainingGames: async () => ['mine', 'other', 'partial', 'bad'].map(training),
        findAnalysis: async (id) => {
          if (id === 'bad') {
            throw new Error('rede');
          }
          const positions = training(id).positions;
          return [
            {
              player: { id: id === 'other' ? 'p2' : 'p1', name: '' },
              positions: id === 'partial' ? positions.slice(0, 2) : positions,
              accuracy: null,
              updatedAt: '',
            },
          ];
        },
        saveAnalysis,
        ...client,
      },
      accountId: 'p1',
      targets: ['bad', 'mine', 'other', 'partial'],
      loadBook: async () => ({ lookup: () => null }) as never,
      isCancelled: () => false,
      onProgress: ({ done: count }) => progress.push(count),
      onAccuracy: (id, accuracy) => read.set(id, accuracy),
    });
    return { done, saveAnalysis, read, progress };
  }

  it('grava so a minha analise completa; a de outro entra sem gravar', async () => {
    const { done, saveAnalysis, read, progress } = run({});
    await done;
    expect([...read.keys()].sort()).toEqual(['mine', 'other']);
    expect(read.get('mine')?.insights?.white).toBeDefined();
    expect(saveAnalysis).toHaveBeenCalledTimes(1);
    expect(saveAnalysis).toHaveBeenCalledWith(
      'mine',
      expect.objectContaining({ length: 3 }),
      read.get('mine'),
    );
    expect(progress).toEqual([0, 1, 2, 3, 4]);
  });
});
