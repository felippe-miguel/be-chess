/**
 * O desenho dentro do selo de uma categoria.
 *
 * Quase toda categoria e um glifo de texto (`CLASSIFICATION_DISPLAY.symbol`):
 * estrela, interrogacao, exclamacao. Duas precisam de desenho de verdade —
 * livro (teoria) e joinha (excelente) —, e emoji nao serve: `📖` e `👍` vem
 * coloridos da fonte do sistema, e o selo pede um icone de uma cor so sobre o
 * fundo da categoria. Para essas duas, SVG inline com `fill: currentColor`.
 *
 * O selo em si (circulo, cor de fundo, tamanho) e CSS — ver `.class-badge` em
 * `styles/legacy.css`. Aqui so o conteudo.
 */
import { CLASSIFICATION_DISPLAY, type MoveClassification } from './classification.js';

interface ClassificationIconProps {
  classification: MoveClassification;
}

export function ClassificationIcon({ classification }: ClassificationIconProps) {
  if (classification === 'book') {
    return (
      <svg
        className="class-icon"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M3.5 5h5A2.5 2.5 0 0 1 11 7.5v11.7a3.4 3.4 0 0 0-2.5-1h-5a.5.5 0 0 1-.5-.5v-12a.5.5 0 0 1 .5-.5Zm17 0h-5A2.5 2.5 0 0 0 13 7.5v11.7a3.4 3.4 0 0 1 2.5-1h5a.5.5 0 0 0 .5-.5v-12a.5.5 0 0 0-.5-.5Z" />
      </svg>
    );
  }
  if (classification === 'excellent') {
    return (
      <svg
        className="class-icon"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M8.5 10.2 12.8 4a1.7 1.7 0 0 1 3 1.4L15 9.6h3.9a2 2 0 0 1 1.95 2.45l-1.5 6.5A2 2 0 0 1 17.4 20H8.5v-9.8ZM3 10.5h3.2V20H3.9A1 1 0 0 1 3 19V10.5Z" />
      </svg>
    );
  }
  return (
    <span className="class-icon-glyph">
      {CLASSIFICATION_DISPLAY[classification].symbol}
    </span>
  );
}
