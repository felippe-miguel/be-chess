/**
 * Atalhos de teclado da navegacao do historico (setas, Home/End).
 *
 * Montado uma unica vez pelo `GameView`, nao pelo bloco de navegacao: com a
 * barra lateral em abas, aquele bloco pode nao estar na tela, e perder as
 * setas por causa da aba aberta seria uma regressao.
 */
import { useEffect } from 'react';

interface HistoryKeysHandlers {
  first: () => void;
  prev: () => void;
  next: () => void;
  last: () => void;
}

/** Verdadeiro quando o foco esta num campo de texto, para nao roubar teclas digitadas. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export function useHistoryKeys({ first, prev, next, last }: HistoryKeysHandlers): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (isTypingTarget(event.target)) {
        return;
      }
      switch (event.key) {
        case 'ArrowLeft':
          prev();
          break;
        case 'ArrowRight':
          next();
          break;
        case 'ArrowUp':
        case 'Home':
          first();
          break;
        case 'ArrowDown':
        case 'End':
          last();
          break;
        default:
          break;
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [prev, next, first, last]);
}
