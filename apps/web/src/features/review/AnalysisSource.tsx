/** De quem e a analise na tela, quando outros tambem tem uma (ADR-052). */
import type { PlayerAnalysisDto } from '../../services/api.js';
import type { UseSavedAnalysisResult } from './useSavedAnalysis.js';

function accuracyText(analysis: PlayerAnalysisDto): string {
  const { accuracy } = analysis;
  return accuracy === null
    ? 'incompleta'
    : `${String(Math.round(accuracy.white))}% × ${String(Math.round(accuracy.black))}%`;
}

interface AnalysisSourceProps {
  saved: UseSavedAnalysisResult;
  busy: boolean;
}

export function AnalysisSource({ saved, busy }: AnalysisSourceProps) {
  const { mine, others } = saved.choice;
  if (others.length === 0) {
    return null;
  }

  const options = [
    ...(mine === null
      ? []
      : [{ id: 'mine', label: 'Minha análise', analysis: mine } as const]),
    ...others.map((analysis) => ({
      id: analysis.player.id,
      label: `Análise de ${analysis.player.name}`,
      analysis,
    })),
  ];

  return (
    <div className="analysis-source">
      <p>Precisão (brancas × pretas)</p>
      <div className="side-tabs">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={
              saved.source === option.id ? 'side-tab side-tab-active' : 'side-tab'
            }
            aria-pressed={saved.source === option.id}
            disabled={busy}
            onClick={() => {
              saved.select(option.id);
            }}
          >
            {option.label}
            <br />
            {accuracyText(option.analysis)}
          </button>
        ))}
      </div>
      {mine === null && saved.source !== 'mine' ? (
        <button type="button" onClick={saved.runOwn}>
          Rodar a minha análise
        </button>
      ) : null}
    </div>
  );
}
