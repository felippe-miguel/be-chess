import { describe, expect, it } from 'vitest';

import type { StudyItemDto } from '../../services/api.js';
import type { Exercise } from './exercise.js';
import { LESSONS } from './lessons.js';
import type { PuzzleSet } from './puzzles.js';
import { toProgress } from './progress.js';
import { advanceReviewQueue, dueReviews, type DueReview } from './review.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-01-08T00:00:00.000Z');

const [lessonA, lessonB] = LESSONS;

function exercise(itemId: string): Exercise {
  return {
    itemId,
    fen: '7k/8/8/8/8/8/8/6RK w - - 0 1',
    setup: [],
    solution: ['g1g8'],
    alternatives: [],
  };
}

function item(itemId: string, overrides: Partial<StudyItemDto>): StudyItemDto {
  return {
    itemId,
    attempts: 1,
    solvedAt: null,
    lastAttemptAt: new Date(NOW).toISOString(),
    ...overrides,
  };
}

function iso(deltaDays: number): string {
  return new Date(NOW - deltaDays * DAY).toISOString();
}

describe('dueReviews', () => {
  const puzzles: PuzzleSet = new Map([
    [lessonA!.id, [exercise('puzzle:a1'), exercise('puzzle:a2')]],
    [lessonB!.id, [exercise('puzzle:b1')]],
  ]);

  it('limite exato: 7 dias conta, 6 dias e 23h nao', () => {
    const progress = toProgress([
      item('puzzle:a1', { solvedAt: iso(10), lastAttemptAt: iso(7) }),
      item('puzzle:a2', { solvedAt: iso(10), lastAttemptAt: iso(6.99) }),
    ]);
    const due = dueReviews(progress, puzzles, NOW);
    expect(due.map((d) => d.exercise.itemId)).toEqual(['puzzle:a1']);
  });

  it('ordena do mais antigo tentado ao mais recente', () => {
    const progress = toProgress([
      item('puzzle:a1', { solvedAt: iso(20), lastAttemptAt: iso(8) }),
      item('puzzle:a2', { solvedAt: iso(20), lastAttemptAt: iso(15) }),
      item('puzzle:b1', { solvedAt: iso(20), lastAttemptAt: iso(9) }),
    ]);
    const due = dueReviews(progress, puzzles, NOW);
    expect(due.map((d) => d.exercise.itemId)).toEqual([
      'puzzle:a2',
      'puzzle:b1',
      'puzzle:a1',
    ]);
  });

  it('nao resolvido fica fora, mesmo com tentativa antiga', () => {
    const progress = toProgress([
      item('puzzle:a1', { solvedAt: null, lastAttemptAt: iso(30) }),
    ]);
    expect(dueReviews(progress, puzzles, NOW)).toEqual([]);
  });

  it('id de progresso sem exercicio no conjunto fica fora', () => {
    const progress = toProgress([
      item('puzzle:zzz', { solvedAt: iso(30), lastAttemptAt: iso(30) }),
    ]);
    expect(dueReviews(progress, puzzles, NOW)).toEqual([]);
  });
});

describe('advanceReviewQueue', () => {
  const queue: readonly DueReview[] = [
    { exercise: exercise('puzzle:a1'), lesson: lessonA! },
    { exercise: exercise('puzzle:a2'), lesson: lessonA! },
    { exercise: exercise('puzzle:b1'), lesson: lessonB! },
  ];

  it('errou: o primeiro vai para o fim da fila', () => {
    const next = advanceReviewQueue(queue, false);
    expect(next.map((d) => d.exercise.itemId)).toEqual([
      'puzzle:a2',
      'puzzle:b1',
      'puzzle:a1',
    ]);
  });

  it('acertou: o primeiro sai da fila', () => {
    const next = advanceReviewQueue(queue, true);
    expect(next.map((d) => d.exercise.itemId)).toEqual(['puzzle:a2', 'puzzle:b1']);
  });

  it('pulou sem tentar: mesmo efeito de errar, so nao grava tentativa (isso e papel do chamador)', () => {
    const next = advanceReviewQueue(queue, false);
    expect(next.map((d) => d.exercise.itemId)).toEqual([
      'puzzle:a2',
      'puzzle:b1',
      'puzzle:a1',
    ]);
  });

  it('fila vazia nao quebra', () => {
    expect(advanceReviewQueue([], false)).toEqual([]);
    expect(advanceReviewQueue([], true)).toEqual([]);
  });
});
