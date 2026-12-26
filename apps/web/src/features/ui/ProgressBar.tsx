interface ProgressBarProps {
  value: number;
  max: number;
  /** O que a barra mede, para o leitor de tela. */
  label: string;
}

export function ProgressBar({ value, max, label }: ProgressBarProps) {
  return (
    <span
      className="progress-bar"
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <span style={{ width: `${String(max === 0 ? 0 : (100 * value) / max)}%` }} />
    </span>
  );
}
