/** Ordena as licoes pelos erros mais frequentes nas partidas recentes. Puro. */
import type { GameDto } from '../../services/api.js';
import { mistakeLabel } from '../review/mistakeKinds.js';
import { mistakeTotals } from '../stats/stats.js';
import type { Lesson } from './lessons.js';

export interface Recommendation {
  readonly lesson: Lesson;
  /** `null` quando nenhum erro das partidas aponta para a licao. */
  readonly reason: string | null;
}

export interface Recommendations {
  /** Ha partidas analisadas com tipos de erro. */
  readonly personalized: boolean;
  readonly lessons: readonly Recommendation[];
}

/** Sem dados, a ordem das licoes (mates basicos primeiro) e a sugestao. */
export function recommendLessons(
  games: readonly GameDto[],
  names: readonly string[],
  lessons: readonly Lesson[],
): Recommendations {
  const totals = mistakeTotals(games, names);
  const counts = new Map(totals.kinds.map(({ kind, count }) => [kind, count]));
  const span =
    totals.games === 1
      ? 'na última partida analisada'
      : `nas últimas ${totals.games} partidas`;

  const scored = lessons.map((lesson) => {
    const found = lesson.kinds
      .map((kind) => ({ kind, count: counts.get(kind) ?? 0 }))
      .filter((entry) => entry.count > 0)
      .sort((a, b) => b.count - a.count);
    const score = found.reduce((sum, entry) => sum + entry.count, 0);
    const reason =
      found.length === 0
        ? null
        : `${found
            .map(
              ({ kind, count }) =>
                `${mistakeLabel(kind)}: ${count} ${count === 1 ? 'vez' : 'vezes'}`,
            )
            .join(', ')} ${span}`;
    return { lesson, reason, score };
  });

  return {
    personalized: totals.games > 0,
    // `sort` e estavel: empate mantem a ordem das trilhas.
    lessons: scored
      .sort((a, b) => b.score - a.score)
      .map(({ lesson, reason }) => ({ lesson, reason })),
  };
}
