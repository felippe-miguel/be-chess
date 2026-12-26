/** O mapa de atividade das ultimas semanas. Puro (ADR-008). */
const DAY_MS = 24 * 60 * 60 * 1000;

export const WEEKS = 5;

/** O dia do calendario local, como numero: dias seguidos diferem de 1. */
export function dayNumber(time: number): number {
  const date = new Date(time);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

export interface ActivityDay {
  readonly day: number;
  /** 0 sem atividade, ate 3; -1 e um dia que ainda nao chegou. */
  readonly level: -1 | 0 | 1 | 2 | 3;
  readonly count: number;
}

/** Semanas de segunda a domingo, a ultima sendo a atual. */
export function activityGrid(times: readonly number[], now: number): ActivityDay[] {
  const today = dayNumber(now);
  // 1970-01-01 foi quinta: (dia + 3) % 7 e 0 na segunda.
  const first = today - ((today + 3) % 7) - 7 * (WEEKS - 1);
  const counts = new Map<number, number>();
  for (const time of times) {
    const day = dayNumber(time);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return Array.from({ length: 7 * WEEKS }, (_, index) => {
    const day = first + index;
    const count = counts.get(day) ?? 0;
    const level = day > today ? -1 : count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : 3;
    return { day, level, count };
  });
}
