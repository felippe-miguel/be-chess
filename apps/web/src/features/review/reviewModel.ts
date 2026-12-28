/**
 * Modelo do review de uma partida: quais posicoes analisar, como montar a
 * avaliacao de cada lance a partir dessas analises, e a geometria do grafico.
 *
 * Puro e testavel em Node (ADR-008). Quem executa a engine e
 * `useGameReview.ts`; este modulo so recebe o resultado pronto.
 */
import { chessRules } from '@bechess/chess-core';
import type { AppliedMove, Color, Fen, San, Uci } from '@bechess/chess-core';

import {
  classifyMove,
  countClassifications,
  DEFAULT_THRESHOLDS,
  gameAccuracy,
  moveAccuracy,
  winPercentFromCp,
  type ClassificationCounts,
  type ClassificationThresholds,
  type MoveClassification,
} from './classification.js';
import { alternativeWinDrop, formatLine, type CandidateMove } from './candidates.js';
import { centipawnLoss, EVAL_CLAMP_CP, MATE_SCORE_CP } from './evaluation.js';
import type { MoveLabel } from './moveLabel.js';
import { offeredCp, threatOf } from './tactics.js';
import type { OpeningEntry } from './openingBook.js';

/** Analise de uma unica posicao, ja na convencao das brancas (ADR-005). */
export interface PositionAnalysis {
  /** Ply que **produziu** esta posicao; 0 e a posicao inicial. */
  readonly ply: number;
  readonly fen: Fen;
  readonly cpWhitePov: number;
  /** Melhor lance segundo a engine, ou null em posicao terminal. */
  readonly bestMove: Uci | null;
  /**
   * Os melhores lances **a partir** desta posicao, do melhor para o pior.
   * Vazio em posicao terminal. Vem da mesma busca que `cpWhitePov`, com
   * `MultiPV` (ver `candidates.ts`).
   */
  readonly candidates: readonly CandidateMove[];
  readonly depth: number;
}

/** Avaliacao de um lance jogado, derivada de duas posicoes consecutivas. */
export interface MoveReview {
  readonly ply: number;
  readonly san: string;
  readonly uci: Uci;
  readonly color: Color;
  /** Avaliacao antes e depois do lance, ponto de vista das brancas. */
  readonly cpBefore: number;
  readonly cpAfter: number;
  /** Perda em centipeoes, do ponto de vista de quem jogou. */
  readonly cpl: number;
  /** Melhor lance na posicao anterior; null se a engine nao apontou nenhum. */
  readonly bestMove: Uci | null;
  /** `true` quando o lance jogado foi o que a engine apontou. */
  readonly playedBest: boolean;
  /** Rotulo de qualidade do lance. */
  readonly classification: MoveClassification;
  /** Precisao deste lance, de 0 a 100. */
  readonly accuracy: number;
  /**
   * A linha de abertura deste lance, ou null se a partida ja tinha saido da
   * teoria. Viaja junto com o lance porque vem do mesmo cruzamento, e a UI
   * precisa do nome no mesmo lugar em que le a classificacao.
   */
  readonly opening: OpeningEntry | null;
}

/** Media de CPL de um lado. */
export interface SideSummary {
  readonly moves: number;
  readonly averageCpl: number;
  readonly bestMoves: number;
  /** Precisao da partida, de 0 a 100 (saida de `gameAccuracy`). */
  readonly accuracy: number;
  readonly counts: ClassificationCounts;
}

export interface ReviewSummary {
  readonly white: SideSummary;
  readonly black: SideSummary;
}

/**
 * As N+1 posicoes a analisar para N lances (ADR-006): a posicao anterior ao
 * primeiro lance mais a posicao resultante de cada lance. A posicao
 * resultante do ply N e a anterior do ply N+1 — analisar as duas seria
 * trabalho duplicado.
 *
 * `fenBefore` do primeiro lance tem prioridade sobre `initialFen` porque e o
 * mesmo dado vindo da fonte mais proxima do lance; `initialFen` cobre a
 * partida ainda sem lances.
 */
export function positionsToAnalyze(
  initialFen: Fen,
  history: readonly AppliedMove[],
): readonly { ply: number; fen: Fen; mateDelivered: boolean }[] {
  const first = history[0];
  const positions = [
    {
      ply: 0,
      fen: first === undefined ? initialFen : first.fenBefore,
      mateDelivered: false,
    },
  ];
  for (const move of history) {
    positions.push({
      ply: move.ply,
      fen: move.fenAfter,
      mateDelivered: move.isCheckmate,
    });
  }
  return positions;
}

/**
 * Os plies cuja posicao anterior tinha um unico lance legal — os lances
 * `forced`.
 *
 * Fica separado de `buildMoveReviews` de proposito: depende so do historico,
 * enquanto as avaliacoes chegam uma a uma durante a analise. Calcular junto
 * refaria o trabalho a cada posicao avaliada.
 */
export function onlyLegalMovePlies(history: readonly AppliedMove[]): ReadonlySet<number> {
  const plies = new Set<number>();
  for (const move of history) {
    const position = chessRules.createGame({ fen: move.fenBefore });
    if (position.legalMoves().length === 1) {
      plies.add(move.ply);
    }
  }
  return plies;
}

export interface BuildMoveReviewsOptions {
  /** Saida de `onlyLegalMovePlies`. Ausente, nenhum lance e `forced`. */
  readonly forcedPlies?: ReadonlySet<number>;
  /** Saida de `openingsByPly`. Ausente, nenhum lance e `book`. */
  readonly openingsByPly?: ReadonlyMap<number, OpeningEntry>;
  readonly thresholds?: ClassificationThresholds;
}

/**
 * Cruza o historico com as analises para produzir a avaliacao de cada lance.
 * Lances sem as duas pontas analisadas (analise interrompida no meio) ficam
 * de fora, em vez de entrar com numero inventado.
 */
export function buildMoveReviews(
  history: readonly AppliedMove[],
  analyses: readonly PositionAnalysis[],
  options: BuildMoveReviewsOptions = {},
): readonly MoveReview[] {
  const byPly = new Map(analyses.map((analysis) => [analysis.ply, analysis]));
  const thresholds = options.thresholds ?? DEFAULT_THRESHOLDS;

  const reviews: MoveReview[] = [];
  for (const move of history) {
    const before = byPly.get(move.ply - 1);
    const after = byPly.get(move.ply);
    if (before === undefined || after === undefined) {
      continue;
    }
    const cpl = centipawnLoss(before.cpWhitePov, after.cpWhitePov, move.color);
    const playedBest = before.bestMove === move.uci;
    const opening = options.openingsByPly?.get(move.ply) ?? null;
    const bestSan = before.candidates.find((c) => c.uci === before.bestMove)?.san;
    reviews.push({
      ply: move.ply,
      san: move.san,
      uci: move.uci,
      color: move.color,
      cpBefore: before.cpWhitePov,
      cpAfter: after.cpWhitePov,
      cpl,
      bestMove: before.bestMove,
      playedBest,
      classification: classifyMove(
        {
          playedBest,
          cpBefore: before.cpWhitePov,
          cpAfter: after.cpWhitePov,
          color: move.color,
          isOnlyLegalMove: options.forcedPlies?.has(move.ply) ?? false,
          isBook: opening !== null,
          alternativeWinDrop: alternativeWinDrop(before.candidates, move.color),
          sacrificedCp: offeredCp(move),
          cpPrevious: byPly.get(move.ply - 2)?.cpWhitePov ?? null,
          isTrap:
            !playedBest &&
            isTrap(move, bestSan, after.candidates, thresholds.greatGapDrop, history),
        },
        thresholds,
      ),
      accuracy: moveAccuracy(before.cpWhitePov, after.cpWhitePov, move.color),
      opening,
    });
  }
  return reviews;
}

/**
 * A armadilha do `tricky`: ameaca que o melhor lance nao cria, a que so uma
 * resposta serve. Recuo e recaptura simples nao contam.
 */
function isTrap(
  move: AppliedMove,
  bestSan: San | undefined,
  replies: readonly CandidateMove[],
  gapDrop: number,
  history: readonly AppliedMove[],
): boolean {
  const opponent: Color = move.color === 'w' ? 'b' : 'w';
  const gap = alternativeWinDrop(replies, opponent);
  if (gap === null || gap < gapDrop) {
    return false;
  }
  const last = history.find((other) => other.ply === move.ply - 1);
  const recapture = move.isCapture && last?.isCapture === true && last.to === move.to;
  const retreat =
    !move.isCapture &&
    move.piece !== 'p' &&
    (Number(move.to[1]) - Number(move.from[1])) * (move.color === 'w' ? 1 : -1) < 0;
  if (recapture || retreat) {
    return false;
  }
  const threat = threatOf(move);
  if (threat === null) {
    return false;
  }
  const best =
    bestSan === undefined
      ? null
      : chessRules.createGame({ fen: move.fenBefore }).move(bestSan);
  return best === null || threatOf(best) !== threat;
}

/**
 * Estado da analise. Mora aqui, e nao no hook, porque `shouldAutoAnalyze` o le
 * — e o hook e quem importa o modelo, nunca o contrario.
 */
export type ReviewStatus = 'idle' | 'running' | 'done' | 'failed';

/** O que decide se o review ao vivo deve disparar agora. */
export interface AutoAnalyzeInput {
  /** Estado do checkbox "analisar a cada lance". */
  readonly enabled: boolean;
  readonly status: ReviewStatus;
  readonly historyLength: number;
  /** Posicoes ja avaliadas e posicoes a avaliar (saida de `progress`). */
  readonly done: number;
  readonly total: number;
}

/**
 * `true` quando o review ao vivo deve comecar uma analise.
 *
 * Mora aqui, fora do React, porque e a regra que evita o laco infinito do
 * efeito que a consome (ADR-008): disparar com a analise ja rodando, ou com
 * tudo avaliado, religaria a analise a cada render.
 *
 * `failed` nao dispara de proposito. Engine que nao respondeu nao responde
 * melhor na tentativa seguinte, e tentar de novo a cada render transformaria
 * uma falha em laco. Um lance novo reabre a porta — o historico volta o
 * estado para `idle`.
 */
export function shouldAutoAnalyze(input: AutoAnalyzeInput): boolean {
  return (
    input.enabled &&
    input.status === 'idle' &&
    input.historyLength > 0 &&
    input.done < input.total
  );
}

/** Media de CPL e contagem de melhores lances por lado. */
export function summarizeReviews(reviews: readonly MoveReview[]): ReviewSummary {
  return { white: summarizeSide(reviews, 'w'), black: summarizeSide(reviews, 'b') };
}

function summarizeSide(reviews: readonly MoveReview[], color: Color): SideSummary {
  const ofColor = reviews.filter((review) => review.color === color);
  if (ofColor.length === 0) {
    return {
      moves: 0,
      averageCpl: 0,
      bestMoves: 0,
      accuracy: 0,
      counts: countClassifications([]),
    };
  }
  const total = ofColor.reduce((sum, review) => sum + review.cpl, 0);
  return {
    moves: ofColor.length,
    averageCpl: Math.round(total / ofColor.length),
    bestMoves: ofColor.filter((review) => review.playedBest).length,
    accuracy: gameAccuracy(reviews, color),
    counts: countClassifications(ofColor.map((review) => review.classification)),
  };
}

/** Um ponto do grafico de avaliacao, em coordenadas de tela. */
export interface GraphPoint {
  readonly ply: number;
  readonly x: number;
  readonly y: number;
  readonly cp: number;
}

export interface GraphGeometry {
  readonly points: readonly GraphPoint[];
  /** Altura da linha do zero — onde a partida esta equilibrada. */
  readonly zeroY: number;
  /**
   * A fatia das brancas — tudo abaixo da curva — no formato do atributo
   * `points` de um `<polygon>` do SVG.
   */
  readonly area: string;
}

/**
 * Converte as analises em coordenadas de um grafico de `width` x `height`,
 * com vantagem das brancas para cima. A altura e a chance de vitoria (ver
 * `evalBarWhiteShare`), a mesma medida que classifica os lances: uma queda
 * grande na tela e um erro grande no rotulo (ADR-034).
 */
export function graphGeometry(
  analyses: readonly PositionAnalysis[],
  width: number,
  height: number,
): GraphGeometry {
  const zeroY = height / 2;
  if (analyses.length === 0) {
    return { points: [], zeroY, area: '' };
  }

  const lastIndex = Math.max(1, analyses.length - 1);
  const points = analyses.map((analysis, index) => ({
    ply: analysis.ply,
    x: (index / lastIndex) * width,
    y: (1 - evalBarWhiteShare(analysis.cpWhitePov)) * height,
    cp: analysis.cpWhitePov,
  }));
  const lastX = points[points.length - 1]?.x ?? 0;

  return {
    points,
    zeroY,
    area: [
      `0,${height}`,
      ...points.map((point) => `${point.x},${point.y}`),
      `${lastX},${height}`,
    ].join(' '),
  };
}

/**
 * Categorias que ganham ponto no grafico: as que decidiram a partida. Imprecisao
 * fica de fora, como no chess.com — sao muitas e nao mudam o rumo do jogo.
 */
const GRAPH_MARKED: ReadonlySet<MoveClassification> = new Set([
  'brilliant',
  'great',
  'mistake',
  'miss',
  'blunder',
]);

/** Um lance marcante no grafico, na posicao que ele deixou. */
export interface GraphMarker {
  readonly ply: number;
  readonly x: number;
  readonly y: number;
  readonly classification: MoveClassification;
}

/** Os lances marcantes da partida, posicionados sobre os pontos da curva. */
export function graphMarkers(
  points: readonly GraphPoint[],
  reviews: readonly MoveReview[],
): readonly GraphMarker[] {
  const byPly = new Map(points.map((point) => [point.ply, point]));
  return reviews.flatMap(({ ply, classification }) => {
    const point = byPly.get(ply);
    return point === undefined || !GRAPH_MARKED.has(classification)
      ? []
      : [{ ply, x: point.x, y: point.y, classification }];
  });
}

/**
 * Fatia da barra de vantagem que pertence as brancas, de 0 a 1 (0.5 e
 * equilibrio): a chance de vitoria delas. So mate encosta na ponta — vantagem
 * material, por maior que seja, ainda precisa ser convertida.
 *
 * `graphGeometry` usa esta mesma funcao de proposito. A barra e a leitura do
 * grafico no ply que esta na tela, e duas escalas diferentes para o mesmo
 * numero fariam as duas discordarem na mesma posicao.
 */
export function evalBarWhiteShare(cpWhitePov: number): number {
  if (mateInFromCp(cpWhitePov) !== null) {
    return cpWhitePov > 0 ? 1 : 0;
  }
  return winPercentFromCp(cpWhitePov) / 100;
}

/** A analise da posicao exibida, ou `undefined` se ela ainda nao foi analisada. */
export function analysisAtPly(
  analyses: readonly PositionAnalysis[],
  ply: number,
): PositionAnalysis | undefined {
  return analyses.find((analysis) => analysis.ply === ply);
}

/** Um lance do resumo: o jogado ou o que era melhor. */
export interface MoveVerdict {
  readonly uci: Uci;
  readonly san: San;
  readonly classification: MoveLabel;
  /** Avaliacao que o lance deixa, convencao das brancas. */
  readonly cpWhitePov: number;
  /** Como a partida seguiria depois dele, ja numerada. Vazia no mate. */
  readonly line: string;
}

/** Rotulos em que apontar um lance melhor nao diz nada ao jogador. */
const WITHOUT_BETTER: ReadonlySet<MoveLabel> = new Set<MoveLabel>([
  'brilliant',
  'book',
  'forced',
  'legendary',
  'outstanding',
  'solid',
]);

/**
 * O lance jogado contra o melhor da posicao anterior. `better` e `null` quando
 * o jogado ja era o melhor, ou quando a comparacao nao cabe (teoria, lance
 * unico).
 *
 * Recebe as analises da passada rapida, as mesmas do rotulo: com a funda de um
 * lado so, o numero poderia contradizer o selo (ADR-032).
 */
export function moveVerdicts(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
  label: MoveLabel = review.classification,
): { readonly played: MoveVerdict; readonly better: MoveVerdict | null } | null {
  const before = analysisAtPly(analyses, review.ply - 1);
  const after = analysisAtPly(analyses, review.ply);
  if (before === undefined || after === undefined) {
    return null;
  }

  const played: MoveVerdict = {
    uci: review.uci,
    san: review.san,
    classification: label,
    cpWhitePov: review.cpAfter,
    line: formatLine(after.fen, after.candidates[0]?.continuationSan ?? []),
  };
  const best = before.candidates.find((candidate) => candidate.uci === review.bestMove);
  if (best === undefined || review.playedBest || WITHOUT_BETTER.has(label)) {
    return { played, better: null };
  }
  return {
    played,
    better: {
      uci: best.uci,
      san: best.san,
      classification: 'best',
      cpWhitePov: review.cpBefore,
      // Depois de qualquer lance da mesma posicao, a vez e a numeracao sao as
      // mesmas: o FEN do lance jogado serve para numerar os dois.
      line: formatLine(after.fen, best.continuationSan.slice(1)),
    },
  };
}

/** O que a barra de vantagem mostra na posicao exibida. */
export interface EvalBarReading {
  /** Avaliacao a exibir, ou `null` quando nao ha nenhuma analise anterior. */
  readonly cpWhitePov: number | null;
  /**
   * `true` quando o numero e de uma posicao **anterior** a exibida: a analise
   * da posicao atual ainda nao chegou. A UI atenua a barra em vez de apagar.
   */
  readonly isStale: boolean;
}

/**
 * A avaliacao que a barra deve mostrar no ply exibido.
 *
 * Com a analise daquele ply pronta, e ela. Sem ela, a da posicao analisada
 * mais recente **antes** do ply exibido, marcada como `isStale`.
 *
 * O motivo e o review ao vivo (ADR-027): o lance novo troca o ply na hora e a
 * avaliacao dele chega um segundo depois, entao esvaziar a barra nesse
 * intervalo a fazia piscar a cada lance. Segurar o numero anterior e honesto
 * — e a avaliacao de onde a partida estava —, desde que a tela diga que ele
 * ainda nao foi atualizado.
 *
 * Nunca olha para a frente: a avaliacao de um ply posterior descreveria uma
 * posicao que o jogador ainda nao viu.
 */
export function evalBarReading(
  analyses: readonly PositionAnalysis[],
  viewPly: number,
): EvalBarReading {
  const exact = analysisAtPly(analyses, viewPly);
  if (exact !== undefined) {
    return { cpWhitePov: exact.cpWhitePov, isStale: false };
  }

  let previous: PositionAnalysis | undefined;
  for (const analysis of analyses) {
    if (
      analysis.ply < viewPly &&
      (previous === undefined || analysis.ply > previous.ply)
    ) {
      previous = analysis;
    }
  }
  return previous === undefined
    ? { cpWhitePov: null, isStale: false }
    : { cpWhitePov: previous.cpWhitePov, isStale: true };
}

/** Texto curto de uma avaliacao: "+1.4", "-0.3", "M3", "0.0". */
export function formatEvaluation(cpWhitePov: number): string {
  const mateDistance = mateInFromCp(cpWhitePov);
  if (mateDistance !== null) {
    // Distancia 0 e o mate ja consumado no tabuleiro, nao "mate em 0".
    if (mateDistance === 0) {
      return '#';
    }
    return mateDistance > 0 ? `M${mateDistance}` : `-M${Math.abs(mateDistance)}`;
  }
  const pawns = cpWhitePov / 100;
  const formatted = Math.abs(pawns).toFixed(1);
  if (pawns > 0) {
    return `+${formatted}`;
  }
  if (pawns < 0) {
    return `-${formatted}`;
  }
  return '0.0';
}

/**
 * Distancia do mate embutida numa avaliacao vinda de `toWhitePovCp`, ou null
 * quando a avaliacao nao e de mate. Positivo = brancas dao mate.
 */
export function mateInFromCp(cpWhitePov: number): number | null {
  // Qualquer coisa a menos de 1000 centipeoes do valor de mate so pode ter
  // vindo de um `mate N` — vantagem material nao chega perto disso.
  if (Math.abs(cpWhitePov) < MATE_SCORE_CP - EVAL_CLAMP_CP) {
    return null;
  }
  const distance = MATE_SCORE_CP - Math.abs(cpWhitePov);
  return cpWhitePov > 0 ? distance : -distance;
}

/**
 * As analises que continuam descrevendo a partida atual: aquelas cujo ply e
 * FEN ainda batem com uma posicao a analisar.
 *
 * Existe porque jogar um lance novo nao invalida o que ja foi avaliado — a
 * partida so cresce, e a posicao do ply 7 e a mesma antes e depois do ply 8.
 *
 * Pode haver buracos: a posicao na tela e analisada antes das anteriores (ver
 * `nextPositionToAnalyze`), entao isto e um filtro, nao um prefixo.
 */
export function keepValidAnalyses(
  positions: readonly { ply: number; fen: Fen }[],
  analyses: readonly PositionAnalysis[],
): readonly PositionAnalysis[] {
  const fenByPly = new Map(positions.map((position) => [position.ply, position.fen]));
  const kept = analyses.filter((analysis) => fenByPly.get(analysis.ply) === analysis.fen);
  return kept.length === analyses.length ? analyses : kept;
}

/**
 * Qual posicao analisar agora: a que esta na tela; depois a anterior a ela,
 * que e o que falta para classificar o lance exibido; depois as demais, na
 * ordem da partida. `undefined` quando nao sobra nenhuma.
 */
export function nextPositionToAnalyze<T extends { readonly ply: number }>(
  positions: readonly T[],
  analyses: readonly PositionAnalysis[],
  viewPly: number,
): T | undefined {
  const analyzed = new Set(analyses.map((analysis) => analysis.ply));
  const pending = positions.filter((position) => !analyzed.has(position.ply));
  return (
    pending.find((position) => position.ply === viewPly) ??
    pending.find((position) => position.ply === viewPly - 1) ??
    pending[0]
  );
}

/** Coloca uma analise na lista, substituindo a do mesmo ply e mantendo a ordem. */
export function withAnalysis(
  analyses: readonly PositionAnalysis[],
  next: PositionAnalysis,
): readonly PositionAnalysis[] {
  return [...analyses.filter((analysis) => analysis.ply !== next.ply), next].sort(
    (a, b) => a.ply - b.ply,
  );
}
