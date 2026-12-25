/** De quem e a analise na tela, quando outros tambem tem uma (ADR-052). */
import type { PlayerAnalysisDto } from '../../services/api.js';

/** `'mine'` ou o id de quem analisou. */
export type AnalysisSourceId = string;

export interface AnalysisChoice {
  mine: PlayerAnalysisDto | null;
  /** A do adversario; para quem so assiste, as dos dois participantes. */
  others: readonly PlayerAnalysisDto[];
}

export function splitAnalyses(
  analyses: readonly PlayerAnalysisDto[],
  myId: string | null,
): AnalysisChoice {
  return {
    mine: analyses.find((analysis) => analysis.player.id === myId) ?? null,
    others: analyses.filter((analysis) => analysis.player.id !== myId),
  };
}

/** A minha; so sem ela a primeira dos outros. */
export function defaultSource(choice: AnalysisChoice): AnalysisSourceId {
  return choice.mine === null ? (choice.others[0]?.player.id ?? 'mine') : 'mine';
}

export function analysisOf(
  choice: AnalysisChoice,
  source: AnalysisSourceId,
): PlayerAnalysisDto | null {
  return source === 'mine'
    ? choice.mine
    : (choice.others.find((analysis) => analysis.player.id === source) ?? null);
}
