/**
 * Os dois relogios da partida, com indicacao visual de qual lado esta
 * correndo e destaque quando o tempo de um lado esta baixo. So e exibido
 * quando a partida tem relogio (ver `GameView.tsx` - partida sem relogio
 * nao renderiza este componente).
 */
import type { PlayerColor } from '../../services/api.js';
import { formatClock } from './clockDisplay.js';

/** Abaixo deste valor o relogio entra no destaque visual de tempo baixo. */
const LOW_TIME_THRESHOLD_MS = 10_000;

interface ClockPanelProps {
  whiteMs: number;
  blackMs: number;
  /** Lado cujo relogio esta correndo; null = parado (partida nao comecou ou acabou). */
  running: PlayerColor | null;
}

interface ClockSideProps {
  label: string;
  ms: number;
  isRunning: boolean;
  /**
   * `data-testid` so para a suite e2e (Playwright): nao ha texto/role
   * acessivel unico para "o relogio das brancas" versus "o relogio das
   * pretas" sem depender de classe CSS, que muda com estilo.
   */
  testId: string;
}

function ClockSide({ label, ms, isRunning, testId }: ClockSideProps) {
  const isLow = ms < LOW_TIME_THRESHOLD_MS;
  const classNames = ['clock-side'];
  if (isRunning) {
    classNames.push('clock-side-running');
  }
  if (isLow) {
    classNames.push('clock-side-low');
  }

  return (
    <div className={classNames.join(' ')} data-testid={testId}>
      <span className="clock-side-label">{label}</span>
      <span className="clock-side-value">{formatClock(ms)}</span>
    </div>
  );
}

export function ClockPanel({ whiteMs, blackMs, running }: ClockPanelProps) {
  return (
    <div className="clock-panel" data-testid="clock-panel">
      <ClockSide
        label="Brancas"
        ms={whiteMs}
        isRunning={running === 'w'}
        testId="clock-white"
      />
      <ClockSide
        label="Pretas"
        ms={blackMs}
        isRunning={running === 'b'}
        testId="clock-black"
      />
    </div>
  );
}
