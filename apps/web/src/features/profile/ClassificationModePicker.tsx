/** O modo em que a analise abre; dentro dela da para trocar sem mudar isto. */
import type { ClassificationMode } from '../review/moveLabel.js';
import { Panel } from '../ui/Panel.js';

const MODES: readonly { id: ClassificationMode; label: string; description: string }[] = [
  {
    id: 'classic',
    label: 'Clássico',
    description: 'Todas as categorias de lance e a avaliação em números.',
  },
  {
    id: 'mentor',
    label: 'Mentor',
    description: 'Para quem está começando: menos categorias e explicação em palavras.',
  },
];

interface ClassificationModePickerProps {
  mode: ClassificationMode;
  onChange(mode: ClassificationMode): void;
}

export function ClassificationModePicker({
  mode,
  onChange,
}: ClassificationModePickerProps) {
  return (
    <Panel
      title="Análise de partidas"
      icon="chart"
      subtitle="Escolha o modo em que a análise abre. Fica salvo na sua conta."
      className="appearance"
    >
      <div className="appearance-options" role="group" aria-label="Modo de análise">
        {MODES.map((option) => (
          <button
            key={option.id}
            type="button"
            className="appearance-option mode-option"
            aria-pressed={option.id === mode}
            onClick={() => {
              onChange(option.id);
            }}
          >
            <strong>{option.label}</strong>
            <span>{option.description}</span>
          </button>
        ))}
      </div>
    </Panel>
  );
}
