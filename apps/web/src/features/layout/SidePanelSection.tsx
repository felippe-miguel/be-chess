/**
 * Bloco comprimivel da barra lateral.
 *
 * Usa `<details>/<summary>` nativo de proposito: nao ha estado de aberto/
 * fechado em React, e o navegador ja da teclado (Enter/Espaco), foco e
 * semantica de expandir/recolher sem nenhum `aria-expanded` escrito a mao.
 * `defaultOpen` vira o atributo `open` — o estado depois disso e do DOM, e
 * nao e persistido entre sessoes.
 */
import type { ReactNode } from 'react';

interface SidePanelSectionProps {
  title: string;
  /** Aberto na primeira renderizacao do bloco. */
  defaultOpen?: boolean;
  /** Texto curto a direita do titulo (ex. tempo restante, numero de lances). */
  hint?: string | null;
  children: ReactNode;
}

export function SidePanelSection({
  title,
  defaultOpen = true,
  hint = null,
  children,
}: SidePanelSectionProps) {
  return (
    <details className="panel-section" open={defaultOpen}>
      <summary className="panel-section-summary">
        <span className="panel-section-title">{title}</span>
        {hint !== null ? <span className="panel-section-hint">{hint}</span> : null}
      </summary>
      <div className="panel-section-body">{children}</div>
    </details>
  );
}
