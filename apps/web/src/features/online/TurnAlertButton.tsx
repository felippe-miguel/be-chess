/** Liga/desliga o aviso de "sua vez". Nada em navegador sem suporte a notificacao. */
import type { TurnAlertStatus } from './useTurnAlert.js';

export interface TurnAlertButtonProps {
  status: TurnAlertStatus;
  onToggle(): void;
}

export function TurnAlertButton({ status, onToggle }: TurnAlertButtonProps) {
  if (status === 'unsupported') {
    return null;
  }

  if (status === 'blocked') {
    return (
      <div className="game-actions">
        <button type="button" disabled>
          Notificações bloqueadas no navegador
        </button>
      </div>
    );
  }

  const on = status === 'on';
  return (
    <div className="game-actions">
      <button type="button" aria-pressed={on} onClick={onToggle}>
        {on ? 'Aviso de vez ligado' : 'Avisar quando for minha vez'}
      </button>
    </div>
  );
}
