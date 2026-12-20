/**
 * Painel de review: dispara a analise, mostra o progresso, o grafico de
 * avaliacao, as medias por lado e os piores lances da partida.
 *
 * Nenhum calculo aqui — tudo vem pronto de `useGameReview` e `reviewModel`.
 */
import { useEffect, useRef } from 'react';

import type { Uci } from '@chesslab/chess-core';

import { CANDIDATE_COUNT, type CandidateMove } from './candidates.js';
import {
  CLASSIFICATION_DISPLAY,
  CLASSIFICATION_ORDER,
  type ClassificationCounts,
} from './classification.js';
import { ClassificationIcon } from './ClassificationIcon.js';
import { EvalGraph } from './EvalGraph.js';
import { openingAtPly, type OpeningEntry } from './openingBook.js';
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
  /** Linha de abertura por ply, para nomear a teoria da posicao exibida. */
  openings: ReadonlyMap<number, OpeningEntry>;
  summary: ReviewSummary | null;
  progress: { done: number; total: number };
  errorMessage: string | null;
  historyLength: number;
  viewPly: number;
  goToPly: (ply: number) => void;
  start: () => void;
  cancel: () => void;
  /** Review ao vivo: cada lance novo dispara a analise sozinho. */
  isLive: boolean;
  onLiveChange: (isLive: boolean) => void;
  /** Preview do melhor lance no tabuleiro. */
  showBestMove: boolean;
  onShowBestMoveChange: (showBestMove: boolean) => void;
  /** Candidato cuja seta esta no tabuleiro agora, ou null. */
  previewMove: Uci | null;
  onPreviewMoveChange: (previewMove: Uci | null) => void;
}

export function ReviewPanel({
  status,
  analyses,
  reviews,
  openings,
  summary,
  progress,
  errorMessage,
  historyLength,
  viewPly,
  goToPly,
  start,
  cancel,
  isLive,
  onLiveChange,
  showBestMove,
  onShowBestMoveChange,
  previewMove,
  onPreviewMoveChange,
}: ReviewPanelProps) {
  const isRunning = status === 'running';
  const currentReview = reviews.find((review) => review.ply === viewPly);
  const currentAnalysis = analyses.find((analysis) => analysis.ply === viewPly);

  // Review ao vivo: enquanto a analise do lance novo nao chega, o painel fica
  // exatamente como estava — nada de "analisando...", nada de espaco vazio.
  //
  // E o que o uso pediu: a analise de um lance leva cerca de um segundo, e
  // anunciar esse segundo fazia o painel inteiro piscar a cada lance, porque o
  // aviso aparecia e sumia antes de dar tempo de ler. Congelar e honesto
  // porque cada parte diz a que lance pertence (o SAN esta ali), e a espera
  // termina sozinha.
  //
  // Vale so com o ao vivo ligado. No review manual, posicao nao analisada
  // continua dizendo que nao foi analisada: ali a espera pode ser a partida
  // inteira, ou nunca.
  const heldRef = useRef<{
    analysis: PositionAnalysis;
    review: MoveReview | undefined;
  } | null>(null);
  useEffect(() => {
    if (currentAnalysis !== undefined) {
      heldRef.current = { analysis: currentAnalysis, review: currentReview };
    }
  }, [currentAnalysis, currentReview]);

  const held = isLive && currentAnalysis === undefined ? heldRef.current : null;
  const viewedAnalysis = currentAnalysis ?? held?.analysis;
  const viewedReview = currentAnalysis === undefined ? held?.review : currentReview;
  // Carrega para tras: no lance 20 de uma Siciliana a partida ainda e uma
  // Siciliana, mesmo que a teoria tenha acabado no lance 8.
  const viewedOpening = openingAtPly(openings, viewPly);

  // A analise sobrevive a lances novos (ver `useGameReview`): o que falta sao
  // so as posicoes jogadas depois dela, e o botao diz isso em vez de prometer
  // que vai refazer a partida inteira.
  //
  // Ao vivo o rotulo fica fixo: ali o botao nao e mais o gatilho da analise, e
  // "os lances novos" apareceria e sumiria a cada lance jogado — a piscada que
  // o espaco reservado do progresso existe para evitar.
  const startLabel = isLive
    ? 'Analisar tudo de novo'
    : analyses.length === 0
      ? 'Analisar partida'
      : progress.done < progress.total
        ? 'Analisar os lances novos'
        : 'Analisar de novo';

  return (
    <section className="review-panel">
      {/* O titulo do bloco e do acordeao que envolve este painel (ver
          `SidePanelSection` em `GameView.tsx`); aqui fica so a acao. */}
      <header className="review-header">
        {isRunning && !isLive ? (
          <button type="button" onClick={cancel}>
            Interromper
          </button>
        ) : (
          // Ao vivo nao troca o botao por "Interromper": quem para a analise
          // ali e o proprio checkbox, que cancela ao ser desligado.
          <button
            type="button"
            onClick={start}
            disabled={historyLength === 0 || isRunning}
          >
            {startLabel}
          </button>
        )}
      </header>

      <label className="review-toggle">
        <input
          type="checkbox"
          checked={isLive}
          onChange={(event) => {
            onLiveChange(event.target.checked);
          }}
        />
        Analisar a cada lance
      </label>

      {historyLength === 0 ? (
        <p className="review-hint">Jogue alguns lances para ter o que analisar.</p>
      ) : null}

      {/* Sempre no DOM, com altura reservada: montar e desmontar esta linha a
          cada lance empurrava o painel inteiro para cima e para baixo. */}
      <p className="review-progress">
        {isRunning && !isLive
          ? `Analisando posicao ${String(progress.done)} de ${String(progress.total)}...`
          : ''}
      </p>

      {errorMessage !== null ? <p className="review-error">{errorMessage}</p> : null}

      {analyses.length > 0 ? (
        <label className="review-toggle">
          <input
            type="checkbox"
            checked={showBestMove}
            onChange={(event) => {
              onShowBestMoveChange(event.target.checked);
            }}
          />
          Mostrar a seta do melhor lance no tabuleiro
        </label>
      ) : null}

      <EvalGraph analyses={analyses} viewPly={viewPly} goToPly={goToPly} />

      {/* Tambem sempre no DOM, pelo mesmo motivo do progresso. Ao vivo, o que
          aparece aqui e o conteudo congelado (ver `heldRef`); so antes da
          primeira analise da partida a linha fica em branco — sem aviso
          nenhum, porque o aviso e que fazia o painel piscar. */}
      {viewedAnalysis === undefined ? (
        <p className="review-current review-current-pending">
          <span className="review-current-detail">
            {isLive
              ? ' '
              : isRunning
                ? 'analisando esta posicao...'
                : 'posicao ainda nao analisada'}
          </span>
        </p>
      ) : (
        <p className="review-current">
          <span className="review-current-eval">
            {formatEvaluation(viewedAnalysis.cpWhitePov)}
          </span>
          {viewedReview === undefined ? (
            <span className="review-current-detail">posicao inicial</span>
          ) : (
            <span className="review-current-detail">
              {viewedReview.san}
              <span className="review-current-tag">
                <span
                  className={`class-badge class-badge-${viewedReview.classification}`}
                >
                  <ClassificationIcon classification={viewedReview.classification} />
                </span>{' '}
                {CLASSIFICATION_DISPLAY[viewedReview.classification].label}
              </span>
              {viewedReview.playedBest || viewedReview.bestMove === null
                ? ''
                : ` — melhor era ${viewedReview.bestMove}`}
              {viewedReview.cpl > 0 ? ` (perdeu ${viewedReview.cpl} cp)` : ''}
            </span>
          )}
        </p>
      )}

      <CandidateMoves
        candidates={viewedAnalysis?.candidates ?? []}
        // Com alguma analise na mao, a lista fica na tela mesmo vazia: some a
        // cada lance seria a mesma piscada. Sem analise nenhuma, nao ha bloco.
        reserveSpace={analyses.length > 0}
        previewMove={previewMove}
        onPreviewMoveChange={onPreviewMoveChange}
      />

      {viewedOpening !== null ? (
        <p className="review-opening">
          <span className="review-opening-eco">{viewedOpening.eco}</span>{' '}
          {viewedOpening.name}
        </p>
      ) : null}

      {summary !== null ? (
        <table className="review-summary">
          <thead>
            <tr>
              <th scope="col" />
              <th scope="col">Precisao</th>
              <th scope="col">Perda media</th>
              <th scope="col">Melhor lance</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Brancas</th>
              <td>{formatAccuracy(summary.white.accuracy)}</td>
              <td>{summary.white.averageCpl} cp</td>
              <td>
                {summary.white.bestMoves}/{summary.white.moves}
              </td>
            </tr>
            <tr>
              <th scope="row">Pretas</th>
              <td>{formatAccuracy(summary.black.accuracy)}</td>
              <td>{summary.black.averageCpl} cp</td>
              <td>
                {summary.black.bestMoves}/{summary.black.moves}
              </td>
            </tr>
          </tbody>
        </table>
      ) : null}

      {summary !== null ? (
        <ClassificationBreakdown
          white={summary.white.counts}
          black={summary.black.counts}
        />
      ) : null}

      <WorstMoves reviews={reviews} goToPly={goToPly} />
    </section>
  );
}

/** "92.4%" — uma casa decimal basta para comparar os dois lados. */
function formatAccuracy(accuracy: number): string {
  return `${accuracy.toFixed(1)}%`;
}

/**
 * Quantos lances de cada categoria, por lado. Categoria sem nenhum lance nos
 * dois lados some da tabela: numa partida curta, metade das linhas seria zero.
 */
function ClassificationBreakdown({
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
    return null;
  }

  return (
    <div className="review-breakdown">
      <h4>Lances por categoria</h4>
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
                <span className={`review-mark-${classification}`}>
                  {CLASSIFICATION_DISPLAY[classification].symbol}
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

/**
 * Os melhores lances **a partir** da posicao exibida — a continuacao, nao o
 * lance que ja foi jogado. Clicar desenha a seta daquele lance no tabuleiro;
 * clicar de novo apaga.
 */
function CandidateMoves({
  candidates,
  reserveSpace,
  previewMove,
  onPreviewMoveChange,
}: {
  candidates: readonly CandidateMove[];
  reserveSpace: boolean;
  previewMove: Uci | null;
  onPreviewMoveChange: (previewMove: Uci | null) => void;
}) {
  if (candidates.length === 0 && !reserveSpace) {
    return null;
  }

  return (
    <div className="review-candidates">
      <h4>Melhores lances agora</h4>
      <ul>
        {candidates.length === 0
          ? Array.from({ length: CANDIDATE_COUNT }, (_unused, index) => (
              <li key={`placeholder-${String(index)}`} aria-hidden="true">
                <span className="review-candidate review-candidate-placeholder" />
              </li>
            ))
          : null}
        {candidates.map((candidate) => (
          <li key={candidate.uci}>
            <button
              type="button"
              className="review-candidate"
              aria-pressed={previewMove === candidate.uci}
              onClick={() => {
                onPreviewMoveChange(previewMove === candidate.uci ? null : candidate.uci);
              }}
            >
              <span className="review-candidate-rank">{candidate.rank}</span>
              <span className="review-candidate-san">{candidate.san}</span>
              <span className="review-candidate-eval">
                {formatEvaluation(candidate.cpWhitePov)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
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
