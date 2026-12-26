/** Contas dos graficos do perfil. Puro (ADR-008). */

/** Onde `time` cai entre o primeiro e o ultimo, de 0 a 1. */
export function timeFraction(time: number, first: number, last: number): number {
  return last === first ? 0.5 : (time - first) / (last - first);
}

/** Centenas redondas em volta dos ratings. */
export function ratingDomain(values: readonly number[]): { min: number; max: number } {
  return {
    min: Math.floor(Math.min(...values) / 100) * 100,
    max: Math.ceil((Math.max(...values) + 1) / 100) * 100,
  };
}

/** Linhas de grade de `min` a `max`, em passos multiplos de `unit`, ate seis. */
export function gridValues(min: number, max: number, unit: number): number[] {
  const step = Math.max(1, Math.ceil((max - min) / unit / 5)) * unit;
  const values: number[] = [];
  for (let value = min; value <= max; value += step) {
    values.push(value);
  }
  return values;
}

const TREND_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Quanto a precisao media dos ultimos 30 dias difere da dos 30 anteriores;
 * `null` se um dos periodos nao tem partida analisada.
 */
export function accuracyTrend(
  points: readonly { readonly playedAt: string; readonly accuracy: number }[],
  now: number,
): number | null {
  const averageBetween = (from: number, to: number): number | null => {
    const found = points.filter((point) => {
      const age = now - Date.parse(point.playedAt);
      return age >= from && age < to;
    });
    return found.length === 0
      ? null
      : found.reduce((sum, point) => sum + point.accuracy, 0) / found.length;
  };
  const recent = averageBetween(0, TREND_MS);
  const before = averageBetween(TREND_MS, 2 * TREND_MS);
  return recent === null || before === null ? null : recent - before;
}

/** "25 set": cabe no eixo. */
export function shortDate(time: number): string {
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
    .format(new Date(time))
    .replace(' de ', ' ')
    .replace('.', '');
}
