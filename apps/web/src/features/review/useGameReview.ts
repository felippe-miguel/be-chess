/**
 * Executa o review da partida no proprio navegador (M5): uma instancia
 * dedicada do Stockfish WASM, forca maxima, percorrendo as N+1 posicoes da
 * partida em sequencia (ADR-006).
 *
 * Este hook so orquestra — o calculo de avaliacao, CPL e grafico vive em
 * `evaluation.ts` e `reviewModel.ts`, puros e testados em Node (ADR-008).
 *
 * Gravar e restaurar a analise de uma partida salva e de `useSavedAnalysis`
 * (ADR-044); este hook so aceita as posicoes prontas em `restore`.
 *
 * Dentro da aba, porem, ela sobrevive a lances novos: a partida so cresce,
 * entao as posicoes ja avaliadas continuam valendo e `start()` so faz as que
 * faltam, comecando pela que esta na tela (ADR-031). Alternar entre jogar e revisar nao refaz a
 * partida inteira.
 *
 * E e justamente isso que o **review ao vivo** (`isLive`) aproveita: ligado,
 * um efeito chama o mesmo `start()` incremental a cada lance novo, em vez de
 * esperar o botao. Nenhum caminho de analise novo — so quem aperta muda.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import type { AppliedMove, Fen } from '@bechess/chess-core';
import { createWasmChessEngine } from '@bechess/chess-engine/wasm';
import {
  isCompleteIteration,
  type BestMoveResult,
  type ChessEngine,
  type StrengthLevel,
} from '@bechess/chess-engine';

import { ENGINE_WORKER_URL } from '../engine/useEngine.js';
import { buildCandidates, CANDIDATE_COUNT } from './candidates.js';
import type { MoveClassification } from './classification.js';
import { sideToMoveFromFen, terminalScore, toWhitePovCp } from './evaluation.js';
import { openingsByPly, type OpeningBook, type OpeningEntry } from './openingBook.js';
import { fetchOpeningBook } from './openingBookSource.js';
import {
  buildMoveReviews,
  keepValidAnalyses,
  nextPositionToAnalyze,
  onlyLegalMovePlies,
  positionsToAnalyze,
  shouldAutoAnalyze,
  summarizeReviews,
  withAnalysis,
  type MoveReview,
  type PositionAnalysis,
  type ReviewStatus,
  type ReviewSummary,
} from './reviewModel.js';

export type { ReviewStatus } from './reviewModel.js';

/**
 * Passada rapida, sobre a partida inteira: e dela que saem o grafico, o CPL e
 * a classificacao. Todas as posicoes sao medidas com a mesma regua, senao o CPL
 * compararia numeros produzidos com esforcos diferentes (ADR-032).
 */
export const REVIEW_DEPTH = 12;

/**
 * Analise funda, so da posicao na tela: alimenta o placar e as tres linhas,
 * nunca a classificacao. Para em 22 ou no teto, o que vier primeiro (ADR-030).
 */
export const ANALYSIS_DEPTH = 22;

/** Teto por posicao: 22 sozinho passava de 10s no WASM single-thread (ADR-030). */
export const ANALYSIS_MOVETIME_CAP_MS = 5_000;

/**
 * Leituras mais rasas que isto nao vao para a tela: chegam todas nos primeiros
 * ~40ms, mudam de lance a cada uma e so gerariam render.
 */
export const PREVIEW_MIN_DEPTH = 8;

/**
 * Forca maxima: analisar com uma engine propositalmente enfraquecida daria um
 * "melhor lance" que nao e o melhor. `movetimeMs` so existe para satisfazer o
 * tipo — a busca aqui e sempre limitada por profundidade.
 */
export const ANALYSIS_LEVEL: StrengthLevel = {
  id: 'analysis',
  label: 'Análise (força total)',
  elo: 3200,
  movetimeMs: 1_000,
  unlimited: true,
};

type Position = ReturnType<typeof positionsToAnalyze>[number];

function toAnalysis(position: Position, reading: BestMoveResult): PositionAnalysis {
  const best = reading.lines[0];
  // Posicao terminal: a engine responde `bestmove (none)` e nenhuma linha.
  // Quem joga nao tem lance, e a avaliacao vem da regra, nao da busca.
  const score = best?.score ?? terminalScore(position.mateDelivered);
  return {
    ply: position.ply,
    fen: position.fen,
    cpWhitePov: toWhitePovCp(score, sideToMoveFromFen(position.fen)),
    bestMove: reading.bestMove,
    candidates: buildCandidates(position.fen, reading.lines),
    depth: best?.depth ?? 0,
  };
}

/**
 * Uma busca, com `onReading` a cada profundidade fechada a partir de `minDepth`.
 * `fresh` faz o resultado depender so da posicao, nao da ordem das buscas.
 */
export async function measure(
  engine: ChessEngine,
  position: Position,
  depth: number,
  minDepth: number,
  onReading: (analysis: PositionAnalysis) => void,
  fresh = false,
): Promise<PositionAnalysis> {
  const startedAt = performance.now();
  const elapsedMs = (): number => Math.round(performance.now() - startedAt);
  const seen: { firstMs: number | null; complete: BestMoveResult | null } = {
    firstMs: null,
    complete: null,
  };

  const result = await engine.bestMove({
    fen: position.fen,
    depth,
    movetimeMs: ANALYSIS_MOVETIME_CAP_MS,
    // Pedir as N melhores linhas em vez de uma so: e o que alimenta a lista de
    // melhores lances da posicao exibida. Custa busca mais lenta (a engine poda
    // menos com MultiPV), nao busca a mais.
    multiPv: CANDIDATE_COUNT,
    fresh,
    onUpdate: (partial) => {
      seen.complete = partial;
      if ((partial.lines[0]?.depth ?? 0) >= minDepth) {
        seen.firstMs ??= elapsedMs();
        onReading(toAnalysis(position, partial));
      }
    },
  });

  // O teto de tempo pode cortar no meio de uma iteracao, com as linhas em
  // profundidades diferentes; ai vale a ultima que fechou.
  const analysis = toAnalysis(
    position,
    isCompleteIteration(result.lines) ? result : (seen.complete ?? result),
  );
  console.debug(
    `[review] ply ${position.ply}, alvo ${depth}: primeira leitura ${seen.firstMs ?? '-'}ms, total ${elapsedMs()}ms, chegou a ${analysis.depth}`,
  );
  return analysis;
}

/**
 * Uma copia so por aba, compartilhada entre montagens do hook. Sem isso,
 * alternar de aba e voltar baixaria os 730 KB de novo a cada montagem.
 *
 * **So o sucesso e memoizado.** Guardar a falha envenenaria a aba inteira: uma
 * tentativa feita antes de o arquivo existir (container servindo um build
 * antigo, deploy pela metade) deixaria a teoria desligada ate o jogador
 * recarregar a pagina, mesmo depois de a base voltar.
 */
let openingBookPromise: Promise<OpeningBook | null> | null = null;

export function loadOpeningBook(): Promise<OpeningBook | null> {
  openingBookPromise ??= fetchOpeningBook().then((book) => {
    if (book === null) {
      openingBookPromise = null;
    }
    return book;
  });
  return openingBookPromise;
}

export interface UseGameReviewResult {
  status: ReviewStatus;
  /** Passada rapida por posicao, na ordem do tabuleiro (ply 0 primeiro). */
  analyses: readonly PositionAnalysis[];
  /**
   * As mesmas posicoes com a melhor leitura disponivel de cada uma, inclusive a
   * da busca em curso. Para o placar e as linhas; nao serve para comparar
   * posicoes entre si, porque as profundidades diferem.
   */
  bestAnalyses: readonly PositionAnalysis[];
  /** Avaliacao por lance jogado. Vazio enquanto nao ha duas posicoes prontas. */
  reviews: readonly MoveReview[];
  /** Classificacao indexada por ply, para a lista de lances. */
  classificationByPly: ReadonlyMap<number, MoveClassification>;
  /**
   * Linha de abertura por ply, so enquanto a partida esteve na teoria. Vazio
   * ate a base terminar de carregar, ou se ela falhar.
   */
  openings: ReadonlyMap<number, OpeningEntry>;
  /** Medias por lado; null enquanto nao ha nenhum lance avaliado. */
  summary: ReviewSummary | null;
  progress: { done: number; total: number };
  errorMessage: string | null;
  /** Comeca (ou recomeca) a analise da partida atual. */
  start: () => void;
  /** Aproveita posicoes ja avaliadas antes; as desta aba tem preferencia. */
  restore: (saved: readonly PositionAnalysis[]) => void;
  /** Troca tudo o que ha na tela por outra analise (a de outro jogador). */
  replace: (saved: readonly PositionAnalysis[]) => void;
  /** Interrompe a analise mantendo o que ja foi avaliado. */
  cancel: () => void;
  /** `true` quando cada lance novo dispara a analise sozinho. */
  isLive: boolean;
  /** Liga e desliga o review ao vivo. Desligar interrompe a analise em curso. */
  setLive: (isLive: boolean) => void;
}

const FAILURE_MESSAGE =
  'Não foi possível analisar a partida: o motor de xadrez não respondeu.';

export interface UseGameReviewOptions {
  initialFen: Fen;
  history: readonly AppliedMove[];
  /** Ply exibido no tabuleiro: e a posicao analisada primeiro. */
  viewPly: number;
}

export function useGameReview({
  initialFen,
  history,
  viewPly,
}: UseGameReviewOptions): UseGameReviewResult {
  const [status, setStatus] = useState<ReviewStatus>('idle');
  // So analises concluidas: `settled` da passada rapida, `deep` da funda. A
  // leitura provisoria da busca em curso fica em `preview`: misturadas, uma
  // busca interrompida passaria por definitiva.
  const [settled, setSettled] = useState<readonly PositionAnalysis[]>([]);
  const [deep, setDeep] = useState<readonly PositionAnalysis[]>([]);
  const [preview, setPreview] = useState<PositionAnalysis | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [openingBook, setOpeningBook] = useState<OpeningBook | null>(null);
  // Desligado por default: analisar a cada lance e uma segunda engine
  // disputando CPU com a da partida, entao quem quer isso pede.
  const [isLive, setLiveState] = useState(false);

  // Identifica a execucao corrente: `cancel()`, um lance novo ou o desmonte
  // incrementam o contador, e a execucao em andamento se reconhece como
  // obsoleta no proximo passo do laco em vez de continuar gastando CPU.
  const runIdRef = useRef(0);

  // Lidos dentro do laco sem entrar nas deps de nada: a analise sempre usa a
  // partida como ela estava quando `start()` foi chamado.
  const initialFenRef = useRef(initialFen);
  initialFenRef.current = initialFen;
  const historyRef = useRef(history);
  historyRef.current = history;

  // Lido pelo `start()` e pelo efeito abaixo sem virar dependencia: ambos
  // precisam do que ja foi avaliado, nao de reagir a cada posicao que chega.
  const settledRef = useRef(settled);
  settledRef.current = settled;
  const viewPlyRef = useRef(viewPly);
  viewPlyRef.current = viewPly;

  // Uma engine por montagem, reaproveitada entre lances: criar uma a cada
  // `start()` recarregava o WASM antes da primeira leitura.
  const engineRef = useRef<{ engine: ChessEngine; ready: Promise<void> } | null>(null);

  function acquireEngine(): { engine: ChessEngine; ready: Promise<void> } {
    if (engineRef.current === null) {
      const engine = createWasmChessEngine({ workerUrl: ENGINE_WORKER_URL });
      engineRef.current = { engine, ready: engine.setStrength(ANALYSIS_LEVEL) };
    }
    return engineRef.current;
  }

  /** Invalida a execucao corrente e libera a CPU ja, sem esperar o teto. */
  function interrupt(): void {
    runIdRef.current += 1;
    setPreview(null);
    void engineRef.current?.engine.stop();
  }

  // Historico mudou (lance novo, desfazer, partida nova): fica o que ainda
  // descreve a partida no tabuleiro. Um lance novo preserva
  // tudo — a posicao do ply 7 nao muda porque o ply 8 foi jogado; desfazer ou
  // comecar outra partida corta no ponto da divergencia.
  useEffect(() => {
    const positions = positionsToAnalyze(initialFen, history);
    const kept = keepValidAnalyses(positions, settledRef.current);

    interrupt();
    settledRef.current = kept;
    setSettled(kept);
    setDeep((current) => keepValidAnalyses(positions, current));
    setErrorMessage(null);
    setStatus(kept.length === positions.length ? 'done' : 'idle');
    setProgress({ done: kept.length, total: positions.length });
  }, [history, initialFen]);

  // O que aprofundar: a posicao na tela, depois que a passada rapida cobriu a
  // partida toda. Antes disso a engine esta ocupada classificando os lances.
  const deepTarget = useMemo(() => {
    const positions = positionsToAnalyze(initialFen, history);
    if (
      status !== 'done' ||
      keepValidAnalyses(positions, settled).length !== positions.length ||
      deep.some((analysis) => analysis.ply === viewPly)
    ) {
      return null;
    }
    return positions.find((position) => position.ply === viewPly) ?? null;
  }, [initialFen, history, status, settled, deep, viewPly]);

  // Navegar, jogar ou pedir nova analise troca o alvo, e a limpeza para a busca
  // que ficou velha.
  useEffect(() => {
    if (deepTarget === null) {
      return;
    }
    const runId = runIdRef.current;
    let isActive = true;
    let isSearching = false;
    const isCurrent = (): boolean => isActive && runIdRef.current === runId;
    const { engine, ready } = acquireEngine();

    void (async () => {
      try {
        await ready;
        if (!isCurrent()) {
          return;
        }
        isSearching = true;
        const analysis = await measure(
          engine,
          deepTarget,
          ANALYSIS_DEPTH,
          // A passada rapida ja esta na tela: mostrar menos que ela seria recuar.
          REVIEW_DEPTH + 1,
          (reading) => {
            if (isCurrent()) {
              setPreview(reading);
            }
          },
        );
        isSearching = false;
        if (isCurrent()) {
          setDeep((current) => withAnalysis(current, analysis));
          setPreview(null);
        }
      } catch {
        // Sem a analise funda, a tela segue com a passada rapida.
        isSearching = false;
      }
    })();

    return () => {
      isActive = false;
      setPreview(null);
      if (isSearching) {
        void engine.stop();
      }
    };
  }, [deepTarget]);

  // A base de aberturas nao depende de `start()`: carrega uma vez e fica
  // disponivel para classificar assim que as avaliacoes chegarem.
  useEffect(() => {
    let active = true;
    void loadOpeningBook().then((book) => {
      if (active) {
        setOpeningBook(book);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Review ao vivo: cada lance novo volta o estado para `idle` com posicoes
  // pendentes (efeito do historico, acima), e este efeito retoma dali. Nao ha
  // caminho novo de analise — e o mesmo `start()` incremental do botao, so que
  // chamado sozinho.
  //
  // `start` fica fora das dependencias de proposito: ele muda de identidade a
  // cada render, e quem decide se vale disparar e `shouldAutoAnalyze`, que ja
  // le o estado de que isso depende.
  useEffect(() => {
    if (
      shouldAutoAnalyze({
        enabled: isLive,
        status,
        historyLength: history.length,
        done: progress.done,
        total: progress.total,
      })
    ) {
      start();
    }
  }, [isLive, status, history.length, progress.done, progress.total]);

  // Desmonte: invalida a execucao em andamento para o laco nao escrever
  // estado em um componente que ja saiu da tela.
  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      engineRef.current?.engine.dispose();
      engineRef.current = null;
    };
  }, []);

  /**
   * Desligar o review ao vivo tambem interrompe o que estiver rodando: ali o
   * checkbox e o controle da analise, e deixar a ultima rodada terminar
   * sozinha depois de desligado so confundiria.
   */
  function setLive(next: boolean): void {
    setLiveState(next);
    if (!next) {
      cancel();
    }
  }

  function cancel(): void {
    interrupt();
    setStatus((current) => (current === 'running' ? 'done' : current));
  }

  function restore(saved: readonly PositionAnalysis[]): void {
    const positions = positionsToAnalyze(initialFenRef.current, historyRef.current);
    const merged = keepValidAnalyses(
      positions,
      settledRef.current.reduce(withAnalysis, saved),
    );
    settledRef.current = merged;
    setSettled(merged);
    setProgress({ done: merged.length, total: positions.length });
    setStatus((current) =>
      current !== 'running' && merged.length === positions.length ? 'done' : current,
    );
  }

  function replace(saved: readonly PositionAnalysis[]): void {
    interrupt();
    const positions = positionsToAnalyze(initialFenRef.current, historyRef.current);
    const kept = keepValidAnalyses(positions, saved);
    settledRef.current = kept;
    setSettled(kept);
    setDeep([]);
    setErrorMessage(null);
    setProgress({ done: kept.length, total: positions.length });
    setStatus(kept.length === positions.length ? 'done' : 'idle');
  }

  function start(): void {
    interrupt();
    const runId = runIdRef.current;

    const positions = positionsToAnalyze(initialFenRef.current, historyRef.current);
    // Com lances ainda sem avaliar, continua de onde parou. Com a partida
    // inteira avaliada, o botao vira "Analisar de novo" e refaz tudo — e o
    // unico jeito de pedir uma releitura depois de uma analise interrompida
    // ou de uma mudanca de profundidade.
    const kept = settledRef.current.length < positions.length ? settledRef.current : [];

    setStatus('running');
    setSettled(kept);
    settledRef.current = kept;
    if (kept.length === 0) {
      setDeep([]);
    }
    setErrorMessage(null);
    setProgress({ done: kept.length, total: positions.length });

    const { engine, ready } = acquireEngine();

    void (async () => {
      try {
        await ready;

        while (runIdRef.current === runId) {
          const position = nextPositionToAnalyze(
            positions,
            settledRef.current,
            viewPlyRef.current,
          );
          if (position === undefined) {
            setStatus('done');
            return;
          }

          const analysis = await measure(
            engine,
            position,
            REVIEW_DEPTH,
            PREVIEW_MIN_DEPTH,
            (reading) => {
              if (runIdRef.current === runId && reading.ply === viewPlyRef.current) {
                setPreview(reading);
              }
            },
            // Dois jogadores comecam por posicoes diferentes, e os rotulos tem
            // de sair iguais.
            true,
          );
          if (runIdRef.current !== runId) {
            return;
          }
          const next = withAnalysis(settledRef.current, analysis);
          settledRef.current = next;
          setSettled(next);
          setPreview(null);
          setProgress({ done: next.length, total: positions.length });
        }
      } catch {
        if (runIdRef.current === runId) {
          engine.dispose();
          engineRef.current = null;
          setPreview(null);
          setStatus('failed');
          setErrorMessage(FAILURE_MESSAGE);
        }
      }
    })();
  }

  // So depende do historico, e custa uma partida de chess.js por lance:
  // recalcular a cada posicao avaliada deixaria a analise quadratica.
  const forcedPlies = useMemo(() => onlyLegalMovePlies(history), [history]);

  // Mesmo motivo do `forcedPlies`: depende so do historico e da base, nao das
  // avaliacoes que chegam uma a uma.
  const openings = useMemo(
    () =>
      openingBook === null
        ? new Map<number, OpeningEntry>()
        : openingsByPly(initialFen, history, openingBook),
    [initialFen, history, openingBook],
  );

  const bestAnalyses = useMemo(
    () => [...deep, ...(preview === null ? [] : [preview])].reduce(withAnalysis, settled),
    [settled, deep, preview],
  );

  // So da passada rapida: misturar profundidades mudaria o CPL de um lance
  // conforme o jogador navegasse (ADR-032).
  const reviews = useMemo(
    () => buildMoveReviews(history, settled, { forcedPlies, openingsByPly: openings }),
    [history, settled, forcedPlies, openings],
  );

  const classificationByPly = useMemo(
    () => new Map(reviews.map((review) => [review.ply, review.classification])),
    [reviews],
  );

  return {
    status,
    analyses: settled,
    bestAnalyses,
    reviews,
    classificationByPly,
    openings,
    summary: reviews.length === 0 ? null : summarizeReviews(reviews),
    progress,
    errorMessage,
    start,
    restore,
    replace,
    cancel,
    isLive,
    setLive,
  };
}
