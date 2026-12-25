/** Progresso de estudos a partir dos itens gravados no servidor. Puro. */
import type { StudyItemDto } from '../../services/api.js';

export type StudyProgress = ReadonlyMap<string, StudyItemDto>;

export function toProgress(items: readonly StudyItemDto[]): StudyProgress {
  return new Map(items.map((item) => [item.itemId, item]));
}

export function isSolved(progress: StudyProgress, itemId: string): boolean {
  return (progress.get(itemId)?.solvedAt ?? null) !== null;
}

/** A tentativa aplicada localmente, como o servidor faz (acerto nunca volta). */
export function withAttempt(
  progress: StudyProgress,
  itemId: string,
  solved: boolean,
  now: string,
): StudyProgress {
  const current = progress.get(itemId);
  return new Map(progress).set(itemId, {
    itemId,
    attempts: (current?.attempts ?? 0) + 1,
    solvedAt: current?.solvedAt ?? (solved ? now : null),
    lastAttemptAt: now,
  });
}

/** Percentual de exercicios ja resolvidos, de 0 a 100. */
export function percentSolved(
  progress: StudyProgress,
  itemIds: readonly string[],
): number {
  if (itemIds.length === 0) {
    return 0;
  }
  const solved = itemIds.filter((id) => isSolved(progress, id)).length;
  return Math.round((100 * solved) / itemIds.length);
}

/** Nao resolvidos primeiro, mantendo a ordem dentro de cada grupo. */
export function unresolvedFirst<T extends { readonly itemId: string }>(
  exercises: readonly T[],
  progress: StudyProgress,
): T[] {
  return [
    ...exercises.filter((exercise) => !isSolved(progress, exercise.itemId)),
    ...exercises.filter((exercise) => isSolved(progress, exercise.itemId)),
  ];
}
