/**
 * Os exercicios das licoes, buscados de `public/puzzles.json`. No formato do
 * Lichess a FEN e a posicao antes do lance do adversario: o primeiro lance e o
 * preparo e a solucao comeca no segundo.
 */
import type { Exercise } from './exercise.js';

export const PUZZLES_URL = '/puzzles.json';

export type PuzzleSet = ReadonlyMap<string, readonly Exercise[]>;

function toExercise(value: unknown): Exercise | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { id, fen, moves } = value as Record<string, unknown>;
  if (typeof id !== 'string' || typeof fen !== 'string' || typeof moves !== 'string') {
    return null;
  }
  const [first, ...solution] = moves.split(' ');
  if (first === undefined || solution.length === 0) {
    return null;
  }
  return {
    itemId: `puzzle:${id}`,
    fen,
    setup: [first],
    solution,
    alternatives: [],
  };
}

/** `null` quando o conteudo nao tem o formato esperado. */
export function parsePuzzles(value: unknown): PuzzleSet | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { lessons } = value as { lessons?: unknown };
  if (typeof lessons !== 'object' || lessons === null) {
    return null;
  }
  const set = new Map<string, readonly Exercise[]>();
  for (const [lessonId, puzzles] of Object.entries(lessons)) {
    if (!Array.isArray(puzzles)) {
      return null;
    }
    const exercises = puzzles.map(toExercise);
    if (exercises.some((exercise) => exercise === null)) {
      return null;
    }
    set.set(lessonId, exercises as Exercise[]);
  }
  return set.size === 0 ? null : set;
}

/** O conteudo e validado: arquivo ausente vira `index.html` com 200 (ADR-010). */
export async function fetchPuzzles(
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<PuzzleSet | null> {
  try {
    const response = await fetchImpl(PUZZLES_URL);
    return parsePuzzles(await response.json());
  } catch {
    return null;
  }
}
