/**
 * Navegacao do historico: inicio, anterior, reproduzir, proximo e lance atual.
 * Os atalhos de teclado equivalentes NAO vivem aqui (ver `useHistoryKeys.ts`):
 * este bloco pode estar numa aba fechada e as setas tem de continuar
 * funcionando.
 */
import { useEffect, useState } from 'react';

import { IconButton } from '../ui/Icon.js';

const PLAY_STEP_MS = 1200;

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
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) {
      return;
    }
    if (viewPly >= historyLength) {
      setPlaying(false);
      return;
    }
    // `next` fica fora das dependencias: muda a cada render, e o relogio da
    // partida renderiza dez vezes por segundo — o passo nunca chegaria.
    const timer = setTimeout(next, PLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, viewPly, historyLength]);

  return (
    <div className="game-controls-nav" role="group" aria-label="Navegação do histórico">
      <IconButton
        icon="first"
        label="Ir para o início"
        onClick={first}
        disabled={atStart}
      />
      <IconButton icon="prev" label="Lance anterior" onClick={prev} disabled={atStart} />
      <IconButton
        icon={playing ? 'pause' : 'play'}
        label={playing ? 'Pausar' : 'Reproduzir a partida'}
        disabled={historyLength === 0}
        onClick={() => {
          if (!playing && atEnd) {
            first();
          }
          setPlaying(!playing);
        }}
      />
      <IconButton icon="next" label="Próximo lance" onClick={next} disabled={atEnd} />
      <IconButton
        icon="last"
        label="Ir para o lance atual"
        onClick={last}
        disabled={atEnd}
      />
    </div>
  );
}
