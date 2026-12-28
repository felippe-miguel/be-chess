/**
 * Revisao espacada: exercicios de licao ja resolvidos que esfriaram voltam a
 * fila depois de `REVIEW_AFTER_DAYS` sem tentativa. Puro (ADR-008).
 */
import type { Exercise } from './exercise.js';
import { LESSONS, type Lesson } from './lessons.js';
import type { StudyProgress } from './progress.js';
import type { PuzzleSet } from './puzzles.js';

/** No lugar do id de uma licao, como `MISTAKES_ITEM`. */
export const REVIEW_ITEM = 'revisar';
export const REVIEW_AFTER_DAYS = 7;
/** Tamanho maximo da fila de uma sessao. */
export const REVIEW_BATCH = 10;

export interface DueReview {
  readonly exercise: Exercise;
  readonly lesson: Lesson;
}

/**
 * Exercicios das licoes com `solvedAt` preenchido e `lastAttemptAt` ha
 * `REVIEW_AFTER_DAYS` dias ou mais, do mais antigo tentado ao mais recente. Os
 * erros das proprias partidas (`mistake:...`) ficam de fora: exigiriam
 * carregar as partidas so para listar o que revisar.
 */
export function dueReviews(
  progress: StudyProgress,
  puzzles: PuzzleSet,
  now: number,
): readonly DueReview[] {
  const cutoff = now - REVIEW_AFTER_DAYS * 24 * 60 * 60 * 1000;
  const due: (DueReview & { lastAttemptAt: number })[] = [];
  for (const lesson of LESSONS) {
    for (const exercise of puzzles.get(lesson.id) ?? []) {
      const item = progress.get(exercise.itemId);
      if (item === undefined || item.solvedAt === null) {
        continue;
      }
      const lastAttemptAt = Date.parse(item.lastAttemptAt);
      if (lastAttemptAt > cutoff) {
        continue;
      }
      due.push({ exercise, lesson, lastAttemptAt });
    }
  }
  return due
    .sort((a, b) => a.lastAttemptAt - b.lastAttemptAt)
    .map(({ exercise, lesson }) => ({ exercise, lesson }));
}

/**
 * A fila depois do resultado do primeiro exercicio: errou (ou pulou sem
 * tentar) volta para o fim; acertou sai.
 */
export function advanceReviewQueue(
  queue: readonly DueReview[],
  solved: boolean,
): readonly DueReview[] {
  const [first, ...rest] = queue;
  if (first === undefined) {
    return queue;
  }
  return solved ? rest : [...rest, first];
}
