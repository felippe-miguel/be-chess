/** Icones ao lado do tabuleiro: valem em qualquer aba. */
import { Icon } from '../ui/Icon.js';

interface BoardToolsProps {
  onFlip: () => void;
  soundEnabled: boolean;
  onSoundEnabledChange: (enabled: boolean) => void;
}

export function BoardTools({
  onFlip,
  soundEnabled,
  onSoundEnabledChange,
}: BoardToolsProps) {
  const soundLabel = soundEnabled ? 'Desligar o som' : 'Ligar o som';

  return (
    <div className="board-tools">
      <button
        type="button"
        onClick={onFlip}
        aria-label="Girar o tabuleiro"
        title="Girar o tabuleiro"
      >
        <Icon name="flip" />
      </button>
      <button
        type="button"
        onClick={() => {
          onSoundEnabledChange(!soundEnabled);
        }}
        aria-label={soundLabel}
        title={soundLabel}
      >
        <Icon name={soundEnabled ? 'soundOn' : 'soundOff'} />
      </button>
    </div>
  );
}
