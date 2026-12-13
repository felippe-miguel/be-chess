/**
 * Painel de review: dispara a analise, mostra o progresso, o grafico de
 * avaliacao, as medias por lado e os piores lances da partida.
 *
 * Nenhum calculo aqui — tudo vem pronto de `useGameReview` e `reviewModel`.
 */
import { EvalGraph } from './EvalGraph.js';
import {
  formatEvaluation,
  worstMoves,
  type MoveReview,
  type PositionAnalysis,
  type ReviewSummary,
} from './reviewModel.js';
import type { ReviewStatus } from './useGameReview.js';

/** Quantos lances ruins listar. Tres cabe no painel sem rolar. */
const WORST_MOVES_SHOWN = 3;

interface ReviewPanelProps {
  status: ReviewStatus;
  analyses: readonly PositionAnalysis[];
  reviews: readonly MoveReview[];
  summary: ReviewSummary | null;
  progress: { done: number; total: number };
  errorMessage: string | null;
  historyLength: number;
  viewPly: number;
  goToPly: (ply: number) => void;
  start: () => void;
  cancel: () => void;
}

export function ReviewPanel({
  status,
  analyses,
  reviews,
  summary,
  progress,
  errorMessage,
  historyLength,
  viewPly,
  goToPly,
  start,
  cancel,
}: ReviewPanelProps) {
  const isRunning = status === 'running';
  const viewedReview = reviews.find((review) => review.ply === viewPly);
  const viewedAnalysis = analyses.find((analysis) => analysis.ply === viewPly);

  return (
    <section className="review-panel">
      {/* O titulo do bloco e do acordeao que envolve este painel (ver
          `SidePanelSection` em `GameView.tsx`); aqui fica so a acao. */}
      <header className="review-header">
        {isRunning ? (
          <button type="button" onClick={cancel}>
            Interromper
          </button>
        ) : (
          <button type="button" onClick={start} disabled={historyLength === 0}>
            {status === 'idle' ? 'Analisar partida' : 'Analisar de novo'}
          </button>
        )}
      </header>

      {historyLength === 0 ? (
        <p className="review-hint">Jogue alguns lances para ter o que analisar.</p>
      ) : null}

      {isRunning ? (
        <p className="review-progress">
          Analisando posicao {progress.done} de {progress.total}...
        </p>
      ) : null}

      {errorMessage !== null ? <p className="review-error">{errorMessage}</p> : null}

      <EvalGraph analyses={analyses} viewPly={viewPly} goToPly={goToPly} />

      {viewedAnalysis !== undefined ? (
        <p className="review-current">
          <span className="review-current-eval">
            {formatEvaluation(viewedAnalysis.cpWhitePov)}
          </span>
          {viewedReview === undefined ? (
            <span className="review-current-detail">posicao inicial</span>
          ) : (
            <span className="review-current-detail">
              {viewedReview.san}
              {viewedReview.playedBest
                ? ' — melhor lance'
                : viewedReview.bestMove === null
                  ? ''
                  : ` — melhor era ${viewedReview.bestMove}`}
              {viewedReview.cpl > 0 ? ` (perdeu ${viewedReview.cpl} cp)` : ''}
            </span>
          )}
        </p>
      ) : null}

      {summary !== null ? (
        <table className="review-summary">
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">Perda media</th>
              <th scope="col">Melhor lance</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Brancas</th>
              <td>{summary.white.averageCpl} cp</td>
              <td>
                {summary.white.bestMoves}/{summary.white.moves}
              </td>
            </tr>
            <tr>
              <th scope="row">Pretas</th>
              <td>{summary.black.averageCpl} cp</td>
              <td>
                {summary.black.bestMoves}/{summary.black.moves}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}

      <WorstMoves reviews={reviews} goToPly={goToPly} />
    </section>
  );
}

function WorstMoves({
  reviews,
  goToPly,
}: {
  reviews: readonly MoveReview[];
  goToPly: (ply: number) => void;
}) {
  const worst = worstMoves(reviews, WORST_MOVES_SHOWN);
  if (worst.length === 0) {
    return null;
  }

  return (
    <div className="review-worst">
      <h4>Piores lances</h4>
      <ul>
        {worst.map((review) => (
          <li key={review.ply}>
            <button
              type="button"
              className="review-worst-move"
              onClick={() => {
                goToPly(review.ply);
              }}
            >
              <span className="review-worst-san">
                {moveNumberLabel(review.ply)}
                {review.san}
              </span>
              <span className="review-worst-cpl">-{review.cpl} cp</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "12." para lance das brancas, "12..." para as pretas — convencao do PGN. */
function moveNumberLabel(ply: number): string {
  const moveNumber = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${moveNumber}. ` : `${moveNumber}... `;
}
