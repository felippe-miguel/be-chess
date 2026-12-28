/**
 * A analise da partida em abas: dispara a analise (pelo botao ou a cada lance,
 * com o review ao vivo ligado) e mostra os lances. O modo Classico traz visao
 * geral, estatisticas e momentos-chave; o Mentor, aprendizado e momentos-chave.
 *
 * Nenhum calculo aqui — tudo vem pronto de `useGameReview` e `reviewModel`.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { Color, Fen, San, Uci } from '@bechess/chess-core';

import { buildAccuracy, PHASE_LABELS, type Phase } from './analysisSummary.js';
import { ClassificationBreakdown } from './ClassificationBreakdown.js';
import { GameHeader, type GameHeaderProps } from './GameHeader.js';
import { Icon, IconButton } from '../ui/Icon.js';
import {
  CANDIDATE_COUNT,
  formatLine,
  withFigurines,
  type CandidateMove,
} from './candidates.js';
import { ClassificationIcon } from './ClassificationIcon.js';
import { explainMove, keyMoments, type KeyMoment } from './coach.js';
import { EvalGraph } from './EvalGraph.js';
import { InsightChips, MAX_CHIPS } from './InsightChips.js';
import {
  INSIGHTS,
  moveInsights,
  type InsightHighlight,
  type InsightTone,
} from './insights.js';
import { LearningPanel } from './LearningPanel.js';
import { LABEL_DISPLAY, type ClassificationMode, type MoveLabel } from './moveLabel.js';
import { ConceptCard, MoveInsightPanel } from './MoveInsightPanel.js';
import { moveNumberLabel } from './moveNumber.js';
import { openingAtPly, type OpeningEntry } from './openingBook.js';
import {
  analysisAtPly,
  formatEvaluation,
  moveVerdicts,
  type MoveReview,
  type MoveVerdict,
  type PositionAnalysis,
  type ReviewSummary,
} from './reviewModel.js';
import { CHAR_MS, typingSchedule } from './typing.js';
import type { ReviewStatus } from './useGameReview.js';
import { WIZARD_ART } from './wizardArt.js';

const CLASSIC_TABS = [
  { id: 'moves', label: 'Lances' },
  { id: 'overview', label: 'Visão geral' },
  { id: 'stats', label: 'Estatísticas' },
  { id: 'moments', label: 'Momentos-chave' },
] as const;

const MENTOR_TABS = [
  { id: 'moves', label: 'Lances' },
  { id: 'learning', label: 'Aprendizado' },
  { id: 'moments', label: 'Momentos-chave' },
] as const;

type Tab = (typeof CLASSIC_TABS | typeof MENTOR_TABS)[number]['id'];

interface ReviewPanelProps {
  header: GameHeaderProps;
  /** Vez, desfecho e avisos da partida. */
  banners: ReactNode;
  /** De quem e a analise, quando ha mais de uma. */
  source: ReactNode;
  navigation: ReactNode;
  moveList: ReactNode;
  /** Ocupa o lugar da avaliacao e do coach enquanto se explora uma linha. */
  variation: ReactNode;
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
  /** Modo de classificacao desta tela; trocar aqui nao muda o padrao do perfil. */
  mode: ClassificationMode;
  onModeChange: (mode: ClassificationMode) => void;
  /** O rotulo de cada lance no modo atual (`labelsByPly`). */
  labels: ReadonlyMap<number, MoveLabel>;
  /** De que lado jogou quem esta vendo; `null` quando nao se sabe. */
  playerColor: Color | null;
  /** Abre `line` no tabuleiro como linha alternativa, saindo da posicao de `ply`. */
  onShowLine: (ply: number, line: readonly San[]) => void;
  /**
   * O destaque da etiqueta que esta em foco; `null` sem nenhuma. Precisa ser
   * estavel: e dependencia de efeito.
   */
  onHighlightChange: (highlight: HighlightAtPly | null) => void;
  /** Lance do resumo sob o mouse. Precisa ser estavel: e dependencia de efeito. */
  onHoverMoveChange: (hoverMove: MoveAtPly | null) => void;
}

/** Um lance preso ao ply em que a seta dele faz sentido. */
export interface MoveAtPly {
  readonly ply: number;
  readonly uci: Uci;
}

/** O destaque de uma etiqueta, preso ao ply em que as casas fazem sentido. */
export interface HighlightAtPly {
  readonly ply: number;
  readonly tone: InsightTone;
  readonly highlight: InsightHighlight;
}

export function ReviewPanel({
  header,
  banners,
  source,
  navigation,
  moveList,
  variation,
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
  onHighlightChange,
  onPlayMove,
  mode,
  onModeChange,
  labels,
  playerColor,
  onShowLine,
}: ReviewPanelProps) {
  const [tab, setTab] = useState<Tab>('moves');
  const isMentor = mode === 'mentor';
  const tabs = isMentor ? MENTOR_TABS : CLASSIC_TABS;
  // Trocou de modo numa aba que o outro nao tem: cai em Lances.
  if (!tabs.some(({ id }) => id === tab)) {
    setTab('moves');
  }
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
  // O rotulo do modo atual; segue o lance congelado junto com o resto.
  const label =
    viewedReview === undefined
      ? undefined
      : (labels.get(viewedReview.ply) ?? viewedReview.classification);
  const isMistake = label !== undefined && LABEL_DISPLAY[label].isMistake;
  const verdicts =
    viewedReview === undefined ? null : moveVerdicts(viewedReview, analyses, label);
  // Memorizados porque rejogam as linhas, e o painel renderiza a cada avanco da
  // analise funda.
  const explanation = useMemo(
    () =>
      viewedReview === undefined ? null : explainMove(viewedReview, analyses, label),
    [viewedReview, analyses, label],
  );
  const insights = useMemo(
    () => (viewedReview === undefined ? [] : moveInsights(viewedReview, analyses)),
    [viewedReview, analyses],
  );
  const [showHighlights, setShowHighlights] = useState(true);
  // Preso ao ply: a etiqueta some sem `mouseleave` quando o lance muda.
  const [pointed, setPointed] = useState<{ ply: number; id: string } | null>(null);
  const shownPly = viewedReview?.ply;
  const onPoint = (id: string | null) => {
    setPointed(id === null || shownPly === undefined ? null : { ply: shownPly, id });
  };
  // A apontada ou, sem nenhuma, a primeira que tem o que mostrar.
  // No Classico so as do cartao estao na tela; o Mentor lista todas.
  const listed = isMentor ? insights : insights.slice(0, MAX_CHIPS);
  const marked = listed.filter(({ highlight }) => highlight !== undefined);
  const featured =
    !showHighlights || variation !== null
      ? undefined
      : (marked.find(({ id }) => pointed?.ply === shownPly && id === pointed?.id) ??
        marked[0]);
  // A etiqueta e o mesmo objeto enquanto a analise nao muda: sem laco de render.
  useEffect(() => {
    const tone = INSIGHTS[featured?.id ?? '']?.tone;
    if (
      shownPly === undefined ||
      featured?.highlight === undefined ||
      tone === undefined
    ) {
      return;
    }
    onHighlightChange({ ply: shownPly, tone, highlight: featured.highlight });
    return () => {
      onHighlightChange(null);
    };
  }, [shownPly, featured, onHighlightChange]);
  // So com a aba aberta: rejogam a partida toda, e a analise em curso chega
  // posicao a posicao.
  const moments = useMemo(
    () => (tab === 'moments' ? keyMoments(reviews, analyses, labels) : []),
    [tab, reviews, analyses, labels],
  );
  // No Mentor a alternativa mora em "Sobre este lance", e o complemento vai junto.
  const better = verdicts?.better ?? null;
  const spoken =
    verdicts === null
      ? null
      : speech(
          isMentor ? { ...verdicts, better: null } : verdicts,
          explanation?.reason ?? '',
          isMentor && better !== null ? '' : (explanation?.detail ?? ''),
          viewedReview?.ply ?? 0,
        );
  // Carrega para tras: no lance 20 de uma Siciliana a partida ainda e uma
  // Siciliana, mesmo que a teoria tenha acabado no lance 8.
  const viewedOpening = openingAtPly(openings, viewPly);

  const phases = useMemo(
    () =>
      summary === null || tab !== 'stats'
        ? null
        : buildAccuracy(summary, reviews, analyses, openings).phases,
    [tab, summary, reviews, analyses, openings],
  );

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

  const opening =
    viewedOpening === null ? null : (
      <p className="review-opening">
        <span className="review-opening-eco">{viewedOpening.eco}</span>{' '}
        {viewedOpening.name}
      </p>
    );
  const graph = (
    <EvalGraph
      analyses={analyses}
      reviews={reviews}
      viewPly={viewPly}
      goToPly={goToPly}
    />
  );
  const summaryCard =
    summary === null ? null : (
      <div className="analysis-card summary-card">
        <h3>
          <Icon name="chart" />
          Resumo da partida
        </h3>
        <SummaryTable summary={summary} />
      </div>
    );

  let alternative = null;
  if (better !== null && viewedReview !== undefined) {
    const from = viewedReview.ply - 1;
    const line = analysisAtPly(analyses, from)?.candidates.find(
      (candidate) => candidate.uci === better.uci,
    )?.continuationSan;
    alternative = {
      san: better.san,
      color: viewedReview.color,
      detail: explanation?.detail ?? '',
      onShow: () => {
        onShowLine(from, line ?? [better.san]);
      },
    };
  }

  return (
    <section className="analysis-body">
      <GameHeader {...header} mode={mode} onModeChange={onModeChange}>
        {isRunning && !isLive ? (
          <IconButton icon="close" label="Interromper" onClick={cancel} />
        ) : analyses.length === 0 ? (
          // Sem analise ainda, o botao diz o que faz: e o que ha para fazer.
          <button
            type="button"
            onClick={start}
            disabled={historyLength === 0 || isRunning}
          >
            {startLabel}
          </button>
        ) : (
          // Ao vivo nao troca o botao por "Interromper": quem para a analise
          // ali e o proprio checkbox, que cancela ao ser desligado.
          <IconButton
            icon="refresh"
            label={startLabel}
            onClick={start}
            disabled={historyLength === 0 || isRunning}
          />
        )}
      </GameHeader>

      {banners}
      {source}

      {variation ?? (
        <div className="analysis-card coach-card">
          {/* A `key` remonta a imagem: a antiga some na hora e a nova entra. */}
          <img
            key={
              viewedReview === undefined
                ? 'idle'
                : `${String(viewedReview.ply)}-${String(label)}`
            }
            className="coach-enter"
            src={label === undefined ? WIZARD_ART.good : WIZARD_ART[label]}
            alt=""
          />
          {/* Sempre no DOM, com altura reservada: o texto muda a cada lance. Ao
              vivo, o que aparece aqui e o conteudo congelado (ver `heldRef`). */}
          <div className="review-verdicts">
            {spoken !== null ? (
              <Verdicts
                speech={spoken}
                ply={viewedReview?.ply ?? 0}
                onHoverMoveChange={onHoverMoveChange}
              />
            ) : (
              <p className="review-verdict-pending">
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
            {isMentor &&
            viewedReview?.playedBest === true &&
            viewedReview.classification !== 'forced' &&
            label !== 'best' ? (
              <p
                key={`best-${String(viewedReview.ply)}`}
                className="coach-best coach-drop"
                style={{ animationDelay: `${String(spoken?.end ?? 0)}ms` }}
              >
                É também a melhor jogada da posição.
              </p>
            ) : null}
            {/* A `key` refaz a queda a cada lance, mesmo repetindo a etiqueta. */}
            <InsightChips
              key={`chips-${String(viewedReview?.ply ?? 0)}`}
              insights={insights}
              delay={spoken?.end ?? 0}
              onPoint={onPoint}
            />
          </div>
        </div>
      )}

      <div className="side-tabs" role="tablist" aria-label="Seções da análise">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={id === tab}
            className={id === tab ? 'side-tab side-tab-active' : 'side-tab'}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {navigation}

      {historyLength === 0 ? (
        <p className="review-hint">Jogue alguns lances para ter o que analisar.</p>
      ) : null}

      {errorMessage !== null ? <p className="review-error">{errorMessage}</p> : null}

      {tab === 'moves' ? (
        <div
          className={isMentor ? 'analysis-moves analysis-moves-mentor' : 'analysis-moves'}
        >
          {moveList}
          {variation !== null ? null : isMentor ? (
            <MoveInsightPanel
              hasReview={viewedReview !== undefined}
              insights={insights}
              alternative={alternative}
              opening={opening}
              onPoint={onPoint}
            />
          ) : (
            <div className="analysis-card analysis-eval">
              <h3>Avaliação da posição</h3>
              <div className="analysis-eval-top">
                <strong>
                  {viewedAnalysis === undefined
                    ? '—'
                    : formatEvaluation(viewedAnalysis.cpWhitePov)}
                </strong>
                {graph}
              </div>
              <CandidateMoves
                fen={viewedAnalysis?.fen ?? null}
                candidates={viewedAnalysis?.candidates ?? []}
                // Com alguma analise na mao, a lista fica na tela mesmo
                // vazia: sumir a cada lance seria a mesma piscada.
                reserveSpace={bestAnalyses.length > 0}
                previewMove={previewMove}
                onPreviewMoveChange={onPreviewMoveChange}
                onPlayMove={onPlayMove}
              />
              {opening}
            </div>
          )}
        </div>
      ) : null}

      {isMentor && tab === 'moves' && variation === null ? (
        <ConceptCard insights={insights} isMistake={isMistake} />
      ) : null}

      {!isMentor && (tab === 'moves' || tab === 'overview') ? summaryCard : null}

      {tab === 'learning' ? (
        <LearningPanel
          key={playerColor ?? 'unknown'}
          reviews={reviews}
          analyses={analyses}
          progress={progress}
          playerColor={playerColor}
          onSelectPly={goToPly}
        />
      ) : null}

      {tab === 'overview' ? (
        analyses.length === 0 ? (
          <p className="panel-section-note">Analise a partida para ver o resumo.</p>
        ) : (
          <div className="analysis-card">
            <h3>Avaliação ao longo da partida</h3>
            {graph}
            {opening}
          </div>
        )
      ) : null}

      {tab === 'stats' ? (
        <>
          <div className="analysis-card">
            <h3>Lances por categoria</h3>
            <ClassificationBreakdown summary={summary} />
          </div>
          {!phases ? null : (
            <div className="analysis-card">
              <h3>Precisão por fase</h3>
              <table className="review-summary">
                <thead>
                  <tr>
                    <th scope="col" />
                    <th scope="col">Brancas</th>
                    <th scope="col">Pretas</th>
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(PHASE_LABELS) as Phase[]).map((phase) => (
                    <tr key={phase}>
                      <th scope="row">{PHASE_LABELS[phase]}</th>
                      <td>{formatPhase(phases.white[phase])}</td>
                      <td>{formatPhase(phases.black[phase])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {tab === 'moments' ? (
        moments.length === 0 ? (
          <p className="panel-section-note">
            {summary === null
              ? 'Analise a partida para ver os momentos-chave.'
              : 'Nenhum lance decisivo até aqui.'}
          </p>
        ) : (
          <div className="analysis-card">
            <KeyMoments moments={moments} goToPly={goToPly} />
          </div>
        )
      ) : null}

      <div className="analysis-toggles">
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
        {analyses.length > 0 && variation === null ? (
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
        {analyses.length > 0 && variation === null ? (
          <label className="review-toggle">
            <input
              type="checkbox"
              checked={showHighlights}
              onChange={(event) => {
                setShowHighlights(event.target.checked);
              }}
            />
            Destacar as etiquetas no tabuleiro
          </label>
        ) : null}
        <p className="review-progress" role="status">
          {isRunning && !isLive
            ? `Analisando posição ${String(progress.done)} de ${String(progress.total)}...`
            : ''}
        </p>
      </div>
    </section>
  );
}

function SummaryTable({ summary }: { summary: ReviewSummary }) {
  return (
    <table className="review-summary">
      <thead>
        <tr>
          <th scope="col" />
          <th scope="col">Precisão</th>
          <th scope="col">Perda média</th>
          <th scope="col">Melhor lance</th>
        </tr>
      </thead>
      <tbody>
        {(
          [
            ['Brancas', summary.white],
            ['Pretas', summary.black],
          ] as const
        ).map(([side, values]) => (
          <tr key={side}>
            <th scope="row">{side}</th>
            <td
              className={
                values.accuracy >=
                Math.max(summary.white.accuracy, summary.black.accuracy)
                  ? 'summary-best'
                  : undefined
              }
            >
              {formatAccuracy(values.accuracy)}
            </td>
            <td>{values.averageCpl} cp</td>
            <td>
              {values.bestMoves}/{values.moves}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function formatPhase(accuracy: number | null): string {
  return accuracy === null ? '—' : formatAccuracy(accuracy);
}

/** "92.4%" — uma casa decimal basta para comparar os dois lados. */
function formatAccuracy(accuracy: number): string {
  return `${accuracy.toFixed(1)}%`;
}

/**
 * O que o mago diz e quando: o lance jogado e, depois dele, o melhor. Um so
 * comeca quando o outro acaba, e as etiquetas esperam pelo `end`.
 */
function speech(
  { played, better }: NonNullable<ReturnType<typeof moveVerdicts>>,
  reason: string,
  detail: string,
  ply: number,
) {
  // O detalhe fala do melhor lance; sem um, fica junto do jogado.
  const playedWhy = better === null ? [reason, detail] : [reason];
  const playedSchedule = typingSchedule(0, [verdictTitle(played, ply), ...playedWhy]);
  const betterSchedule =
    better === null
      ? null
      : typingSchedule(playedSchedule.end, [verdictTitle(better, ply), detail]);
  return {
    played,
    better,
    detail,
    playedWhy,
    playedSchedule,
    betterSchedule,
    end: (betterSchedule ?? playedSchedule).end,
  };
}

function Verdicts({
  speech: { played, better, detail, playedWhy, playedSchedule, betterSchedule },
  ply,
  onHoverMoveChange,
}: {
  speech: ReturnType<typeof speech>;
  ply: number;
  onHoverMoveChange: (hoverMove: MoveAtPly | null) => void;
}) {
  return (
    <>
      <VerdictRow
        verdict={played}
        ply={ply}
        why={playedWhy}
        delay={0}
        starts={playedSchedule.starts}
        onHoverMoveChange={onHoverMoveChange}
      />
      {better === null || betterSchedule === null ? null : (
        <VerdictRow
          verdict={better}
          ply={ply}
          why={[detail]}
          delay={playedSchedule.end}
          starts={betterSchedule.starts}
          onHoverMoveChange={onHoverMoveChange}
        />
      )}
    </>
  );
}

function verdictTitle({ san, classification }: MoveVerdict, ply: number): string {
  const move = withFigurines(san, ply % 2 === 1 ? 'w' : 'b');
  return `${move} ${LABEL_DISPLAY[classification].phrase}`;
}

/**
 * Letra a letra. O texto inteiro ja ocupa o lugar, escondido: nada se mexe
 * enquanto ele aparece.
 */
function Typed({ text, start }: { text: string; start: number }) {
  return Array.from(text).map((char, index) => (
    <span
      key={index}
      className="coach-char"
      style={{ animationDelay: `${String(start + index * CHAR_MS)}ms` }}
    >
      {char}
    </span>
  ));
}

/**
 * "e6 é um erro" e o porque. Passar o mouse no selo ou na frase desenha a seta
 * do lance no tabuleiro.
 */
function VerdictRow({
  verdict,
  ply,
  why,
  delay,
  starts,
  onHoverMoveChange,
}: {
  verdict: MoveVerdict;
  ply: number;
  /** A explicacao e, se houver, o complemento dela. */
  why: readonly string[];
  /** Quando o selo cai. */
  delay: number;
  /** Quando comecam o titulo e cada trecho de `why`. */
  starts: readonly number[];
  onHoverMoveChange: (hoverMove: MoveAtPly | null) => void;
}) {
  const { uci, classification, line } = verdict;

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
    <div className={`review-verdict class-badge-${classification}`}>
      <span
        key={`move-${String(ply)}-${uci}`}
        className="review-verdict-move"
        title={line || undefined}
        onMouseEnter={() => {
          setIsHovered(true);
        }}
        onMouseLeave={() => {
          setIsHovered(false);
        }}
      >
        <span
          className={`class-badge class-badge-${classification} coach-drop`}
          style={{ animationDelay: `${String(delay)}ms` }}
        >
          <ClassificationIcon classification={classification} />
        </span>
        <span className="review-verdict-text">
          <Typed text={verdictTitle(verdict, ply)} start={starts[0] ?? 0} />
        </span>
      </span>
      <p key={`why-${String(ply)}-${uci}`} className="review-verdict-why">
        {why.map((text, index) => (
          <span key={index} className={index === 0 ? undefined : 'review-verdict-extra'}>
            <Typed text={text} start={starts[index + 1] ?? 0} />
          </span>
        ))}
      </p>
    </div>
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
  showEvaluation = true,
}: {
  /** Posicao de onde as linhas partem, para numerar os lances. */
  fen: Fen | null;
  candidates: readonly CandidateMove[];
  reserveSpace: boolean;
  previewMove: Uci | null;
  onPreviewMoveChange: (previewMove: Uci | null) => void;
  onPlayMove: (uci: Uci) => void;
  showEvaluation?: boolean;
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
              {showEvaluation ? <EvalChip cpWhitePov={candidate.cpWhitePov} /> : null}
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
      <ul>
        {moments.map(({ review, label, reason }) => (
          <li key={review.ply}>
            <button
              type="button"
              className="review-moment"
              onClick={() => {
                goToPly(review.ply);
              }}
            >
              <span className={`class-badge class-badge-${label}`}>
                <ClassificationIcon classification={label} />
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
