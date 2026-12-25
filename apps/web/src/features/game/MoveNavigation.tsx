/**
 * Navegacao do historico: inicio, anterior, proximo e lance atual. Os
 * atalhos de teclado equivalentes NAO vivem aqui (ver `useHistoryKeys.ts`):
 * este bloco pode estar numa aba fechada e as setas tem de continuar
 * funcionando.
 */

interface MoveNavigationProps {
  historyLength: number;
  viewPly: number;
  first: () => void;
  prev: () => void;
  next: () => void;
  last: () => void;
}

export function MoveNavigation({
  historyLength,
  viewPly,
  first,
  prev,
  next,
  last,
}: MoveNavigationProps) {
  const atStart = viewPly === 0;
  const atEnd = viewPly === historyLength;

  return (
    <div className="game-controls-nav" role="group" aria-label="Navegação do histórico">
      <button
        type="button"
        onClick={first}
        disabled={atStart}
        aria-label="Ir para o início"
      >
        |&lt;
      </button>
      <button type="button" onClick={prev} disabled={atStart} aria-label="Lance anterior">
        &lt;
      </button>
      <button type="button" onClick={next} disabled={atEnd} aria-label="Próximo lance">
        &gt;
      </button>
      <button
        type="button"
        onClick={last}
        disabled={atEnd}
        aria-label="Ir para o lance atual"
      >
        &gt;|
      </button>
    </div>
  );
}
