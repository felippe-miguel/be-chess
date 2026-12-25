/** De quem e a analise na tela, quando o adversario tambem tem uma (ADR-052). */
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
  const { mine, other } = saved.choice;
  if (other === null) {
    return null;
  }
  const otherLabel = `Analise de ${other.player.name}`;

  if (mine === null) {
    return saved.source === 'other' ? (
      <div className="analysis-source">
        <p>
          {otherLabel} · precisao (brancas × pretas): {accuracyText(other)}
        </p>
        <button type="button" onClick={saved.runOwn}>
          Rodar a minha analise
        </button>
      </div>
    ) : null;
  }

  const options = [
    { id: 'mine', label: 'Minha analise', analysis: mine },
    { id: 'other', label: otherLabel, analysis: other },
  ] as const;

  return (
    <div className="analysis-source">
      <p>Precisao (brancas × pretas)</p>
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
    </div>
  );
}
