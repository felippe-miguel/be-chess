/**
 * Quantos lances de cada categoria, por lado.
 *
 * Mora na **primeira** coluna da aba de review, logo abaixo do bloco "Lances"
 * (ADR-022): e a leitura resumida da mesma lista que esta ali em cima, e nao
 * depende da posicao exibida — ficar junto do grafico, na coluna do review, so
 * empurrava para baixo o que muda a cada lance.
 *
 * Nenhum calculo aqui: as contagens vem prontas de `countClassifications`.
 */
import {
  CLASSIFICATION_DISPLAY,
  CLASSIFICATION_ORDER,
  type ClassificationCounts,
} from './classification.js';
import { ClassificationIcon } from './ClassificationIcon.js';
import type { ReviewSummary } from './reviewModel.js';

interface ClassificationBreakdownProps {
  /** Medias e contagens por lado; `null` enquanto nao ha lance avaliado. */
  summary: ReviewSummary | null;
}

export function ClassificationBreakdown({ summary }: ClassificationBreakdownProps) {
  if (summary === null) {
    return <p className="panel-section-note">Analise a partida para ver a contagem.</p>;
  }
  return <BreakdownTable white={summary.white.counts} black={summary.black.counts} />;
}

/**
 * Categoria sem nenhum lance nos dois lados some da tabela: numa partida curta,
 * metade das linhas seria zero.
 */
function BreakdownTable({
  white,
  black,
}: {
  white: ClassificationCounts;
  black: ClassificationCounts;
}) {
  const rows = CLASSIFICATION_ORDER.filter(
    (classification) => white[classification] + black[classification] > 0,
  );
  if (rows.length === 0) {
    return <p className="panel-section-note">Nenhum lance avaliado ainda.</p>;
  }

  return (
    <div className="review-breakdown">
      <table>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">Brancas</th>
            <th scope="col">Pretas</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((classification) => (
            <tr key={classification}>
              <th scope="row">
                <span className={`class-badge class-badge-${classification}`}>
                  <ClassificationIcon classification={classification} />
                </span>{' '}
                {CLASSIFICATION_DISPLAY[classification].label}
              </th>
              <td>{white[classification]}</td>
              <td>{black[classification]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
