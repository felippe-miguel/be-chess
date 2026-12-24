/**
 * Painel de review: dispara a analise (pelo botao ou a cada lance, com o
 * review ao vivo ligado), mostra o progresso, o grafico de avaliacao, as
 * medias por lado e os momentos-chave da partida. A contagem por categoria saiu
 * daqui para a primeira coluna (ver `ClassificationBreakdown`).
 *
 * Nenhum calculo aqui — tudo vem pronto de `useGameReview` e `reviewModel`.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import type { Fen, Uci } from '@chesslab/chess-core';

import {
  CANDIDATE_COUNT,
  formatLine,
  withFigurines,
  type CandidateMove,
} from './candidates.js';
import { CLASSIFICATION_DISPLAY } from './classification.js';
import { ClassificationIcon } from './ClassificationIcon.js';
import { explainMove, keyMoments, type KeyMoment } from './coach.js';
import { EvalGraph } from './EvalGraph.js';
import { openingAtPly, type OpeningEntry } from './openingBook.js';
import {
  formatEvaluation,
  moveVerdicts,
  type MoveReview,
  type MoveVerdict,
  type PositionAnalysis,
  type ReviewSummary,
} from './reviewModel.js';
import type { ReviewStatus } from './useGameReview.js';

interface ReviewPanelProps {
  status: ReviewStatus;
  /** Passada rapida: grafico e contagem. */
  analyses: readonly PositionAnalysis[];
  /** Melhor leitura de cada posicao: placar e linhas. */
  bestAnalyses: readonly PositionAnalysis[];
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
  /** Comeca uma linha alternativa com um dos melhores lances. */
  onPlayMove: (uci: Uci) => void;
  /** Lance do resumo sob o mouse. Precisa ser estavel: e dependencia de efeito. */
  onHoverMoveChange: (hoverMove: MoveAtPly | null) => void;
}

/** Um lance preso ao ply em que a seta dele faz sentido. */
export interface MoveAtPly {
  readonly ply: number;
  readonly uci: Uci;
}

export function ReviewPanel({
  status,
  analyses,
  bestAnalyses,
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
  onHoverMoveChange,
  onPlayMove,
}: ReviewPanelProps) {
  const isRunning = status === 'running';
  const currentReview = reviews.find((review) => review.ply === viewPly);
  const currentAnalysis = bestAnalyses.find((analysis) => analysis.ply === viewPly);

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
  const verdicts =
    viewedReview === undefined ? null : moveVerdicts(viewedReview, analyses);
  // Memorizado porque rejoga as duas linhas, e o painel renderiza a cada avanco
  // da analise funda.
  const explanation = useMemo(
    () => (viewedReview === undefined ? null : explainMove(viewedReview, analyses)),
    [viewedReview, analyses],
  );
  const moments = useMemo(() => keyMoments(reviews, analyses), [reviews, analyses]);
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

      <EvalGraph
        analyses={analyses}
        reviews={reviews}
        viewPly={viewPly}
        goToPly={goToPly}
      />

      {/* Tambem sempre no DOM, pelo mesmo motivo do progresso. Ao vivo, o que
          aparece aqui e o conteudo congelado (ver `heldRef`); so antes da
          primeira analise da partida a linha fica em branco — sem aviso
          nenhum, porque o aviso e que fazia o painel piscar. */}
      <div className="review-verdicts">
        {verdicts !== null ? (
          <>
            <VerdictRow
              verdict={verdicts.played}
              ply={viewedReview?.ply ?? 0}
              onHoverMoveChange={onHoverMoveChange}
            />
            {verdicts.better !== null ? (
              <VerdictRow
                verdict={verdicts.better}
                ply={viewedReview?.ply ?? 0}
                onHoverMoveChange={onHoverMoveChange}
              />
            ) : null}
          </>
        ) : (
          <p className="review-verdict review-verdict-pending">
            {viewedAnalysis?.ply === 0
              ? 'Posição inicial'
              : isLive
                ? // Ao vivo sao decimos de segundo: anunciar so piscaria.
                  ' '
                : viewedAnalysis !== undefined
                  ? 'Classificando o lance...'
                  : isRunning
                    ? 'Analisando esta posição...'
                    : 'Posição ainda não analisada'}
          </p>
        )}
        {/* Sempre no DOM: a altura reservada evita o pulo entre um lance com
            explicacao e outro sem. */}
        <div className="review-coach">
          <p>{explanation?.reason}</p>
          <p className="review-coach-detail">{explanation?.detail}</p>
        </div>
      </div>

      <CandidateMoves
        fen={viewedAnalysis?.fen ?? null}
        candidates={viewedAnalysis?.candidates ?? []}
        // Com alguma analise na mao, a lista fica na tela mesmo vazia: some a
        // cada lance seria a mesma piscada. Sem analise nenhuma, nao ha bloco.
        reserveSpace={bestAnalyses.length > 0}
        previewMove={previewMove}
        onPreviewMoveChange={onPreviewMoveChange}
        onPlayMove={onPlayMove}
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

      <KeyMoments moments={moments} goToPly={goToPly} />
    </section>
  );
}

/** "92.4%" — uma casa decimal basta para comparar os dois lados. */
function formatAccuracy(accuracy: number): string {
  return `${accuracy.toFixed(1)}%`;
}

/**
 * "e6 é um erro", com a avaliacao que o lance deixa e como a partida seguiria.
 * Passar o mouse no selo ou na frase desenha a seta do lance no tabuleiro.
 */
function VerdictRow({
  verdict,
  ply,
  onHoverMoveChange,
}: {
  verdict: MoveVerdict;
  ply: number;
  onHoverMoveChange: (hoverMove: MoveAtPly | null) => void;
}) {
  const { uci, san, classification, cpWhitePov, line } = verdict;

  // Efeito, e nao direto nos eventos: navegar pelo teclado com o mouse parado
  // aqui troca o lance da linha, ou a desmonta, sem disparar `mouseleave`.
  const [isHovered, setIsHovered] = useState(false);
  useEffect(() => {
    if (!isHovered) {
      return;
    }
    onHoverMoveChange({ ply, uci });
    return () => {
      onHoverMoveChange(null);
    };
  }, [isHovered, ply, uci, onHoverMoveChange]);

  return (
    <p className={`review-verdict class-badge-${classification}`}>
      <EvalChip cpWhitePov={cpWhitePov} />
      <span
        className="review-verdict-move"
        onMouseEnter={() => {
          setIsHovered(true);
        }}
        onMouseLeave={() => {
          setIsHovered(false);
        }}
      >
        <span className={`class-badge class-badge-${classification}`}>
          <ClassificationIcon classification={classification} />
        </span>
        <span className="review-verdict-text">
          {withFigurines(san, ply % 2 === 1 ? 'w' : 'b')}{' '}
          {CLASSIFICATION_DISPLAY[classification].phrase}
        </span>
      </span>
      <span className="review-candidate-line review-verdict-line" title={line}>
        {line}
      </span>
    </p>
  );
}

/** Clara com as brancas melhor, escura com as pretas, como na barra. */
function EvalChip({ cpWhitePov }: { cpWhitePov: number }) {
  return (
    <span
      className={
        cpWhitePov >= 0
          ? 'review-candidate-eval review-candidate-eval-white'
          : 'review-candidate-eval'
      }
    >
      {formatEvaluation(cpWhitePov)}
    </span>
  );
}

/**
 * Os melhores lances **a partir** da posicao exibida — a continuacao, nao o
 * lance que ja foi jogado. Clicar desenha a seta daquele lance no tabuleiro e
 * abre a linha inteira; clicar de novo desfaz os dois.
 */
export function CandidateMoves({
  fen,
  candidates,
  reserveSpace,
  previewMove,
  onPreviewMoveChange,
  onPlayMove,
}: {
  /** Posicao de onde as linhas partem, para numerar os lances. */
  fen: Fen | null;
  candidates: readonly CandidateMove[];
  reserveSpace: boolean;
  previewMove: Uci | null;
  onPreviewMoveChange: (previewMove: Uci | null) => void;
  onPlayMove: (uci: Uci) => void;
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
          <li key={candidate.uci} className="review-candidate-row">
            <button
              type="button"
              className="review-candidate"
              aria-pressed={previewMove === candidate.uci}
              onClick={() => {
                onPreviewMoveChange(previewMove === candidate.uci ? null : candidate.uci);
              }}
            >
              <EvalChip cpWhitePov={candidate.cpWhitePov} />
              <span className="review-candidate-line">
                {fen === null
                  ? candidate.san
                  : formatLine(fen, candidate.continuationSan)}
              </span>
            </button>
            <button
              type="button"
              className="review-candidate-play"
              title="Jogar este lance numa linha alternativa"
              aria-label={`Jogar ${candidate.san} numa linha alternativa`}
              onClick={() => {
                onPlayMove(candidate.uci);
              }}
            >
              ▶
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function KeyMoments({
  moments,
  goToPly,
}: {
  moments: readonly KeyMoment[];
  goToPly: (ply: number) => void;
}) {
  if (moments.length === 0) {
    return null;
  }

  return (
    <div className="review-moments">
      <h4>Momentos-chave</h4>
      <ul>
        {moments.map(({ review, reason }) => (
          <li key={review.ply}>
            <button
              type="button"
              className="review-moment"
              onClick={() => {
                goToPly(review.ply);
              }}
            >
              <span className={`class-badge class-badge-${review.classification}`}>
                <ClassificationIcon classification={review.classification} />
              </span>
              <span>
                <strong>
                  {moveNumberLabel(review.ply)}
                  {withFigurines(review.san, review.color)}
                </strong>{' '}
                {reason}
              </span>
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
