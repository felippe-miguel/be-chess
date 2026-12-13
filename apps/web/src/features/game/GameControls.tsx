/**
 * Botoes de acao da partida: novo jogo, desfazer e girar o tabuleiro.
 *
 * A navegacao do historico mora em `MoveNavigation.tsx` e os atalhos de
 * teclado em `useHistoryKeys.ts` — separados porque cada um aparece numa aba
 * diferente da barra lateral, e os atalhos precisam valer com qualquer aba
 * aberta (ver `GameView.tsx`).
 */

interface GameControlsProps {
  isLive: boolean;
  historyLength: number;
  reset: () => void;
  undo: () => void;
  flip: () => void;
}

export function GameControls({
  isLive,
  historyLength,
  reset,
  undo,
  flip,
}: GameControlsProps) {
  return (
    <div className="game-controls-main">
      <button type="button" onClick={reset} aria-label="Comecar um novo jogo">
        Novo jogo
      </button>
      <button
        type="button"
        onClick={undo}
        disabled={!isLive || historyLength === 0}
        aria-label="Desfazer o ultimo lance"
      >
        Desfazer
      </button>
      <button type="button" onClick={flip} aria-label="Girar o tabuleiro">
        Girar tabuleiro
      </button>
    </div>
  );
}
