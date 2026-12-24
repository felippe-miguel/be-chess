/** Icones ao lado do tabuleiro: valem em qualquer aba. */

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
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4" />
        </svg>
      </button>
      <button
        type="button"
        onClick={() => {
          onSoundEnabledChange(!soundEnabled);
        }}
        aria-label={soundLabel}
        title={soundLabel}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9v6h4l5 4V5L8 9H4z" />
          <path
            d={
              soundEnabled
                ? 'M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11'
                : 'M16 9l6 6M22 9l-6 6'
            }
          />
        </svg>
      </button>
    </div>
  );
}
