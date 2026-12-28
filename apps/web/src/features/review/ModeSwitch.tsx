/** A chavinha entre a analise classica e a do Mentor (ADR-058). */
import type { ClassificationMode } from './moveLabel.js';

export function ModeSwitch({
  mode,
  onModeChange,
}: {
  mode: ClassificationMode;
  onModeChange: (mode: ClassificationMode) => void;
}) {
  const isMentor = mode === 'mentor';
  return (
    <div className="mode-switch">
      {/* Os rotulos sao so visuais: o nome e o estado estao no proprio switch. */}
      <span aria-hidden="true" data-on={!isMentor}>
        Clássico
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={isMentor}
        aria-label="Modo Mentor"
        onClick={() => {
          onModeChange(isMentor ? 'classic' : 'mentor');
        }}
      />
      <span aria-hidden="true" data-on={isMentor}>
        Mentor
      </span>
    </div>
  );
}
