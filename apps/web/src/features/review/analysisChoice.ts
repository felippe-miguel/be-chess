/** Qual analise mostrar quando cada participante pode ter a sua (ADR-052). */
import type { PlayerAnalysisDto } from '../../services/api.js';

export type AnalysisSourceId = 'mine' | 'other';

export interface AnalysisChoice {
  mine: PlayerAnalysisDto | null;
  other: PlayerAnalysisDto | null;
}

export function splitAnalyses(
  analyses: readonly PlayerAnalysisDto[],
  myId: string | null,
): AnalysisChoice {
  return {
    mine: analyses.find((analysis) => analysis.player.id === myId) ?? null,
    other: analyses.find((analysis) => analysis.player.id !== myId) ?? null,
  };
}

/** A minha; so sem ela a do adversario. */
export function defaultSource(choice: AnalysisChoice): AnalysisSourceId {
  return choice.mine === null && choice.other !== null ? 'other' : 'mine';
}
