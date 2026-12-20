/**
 * Executa o review da partida no proprio navegador (M5): uma instancia
 * dedicada do Stockfish WASM, forca maxima, percorrendo as N+1 posicoes da
 * partida em sequencia (ADR-006).
 *
 * Este hook so orquestra — o calculo de avaliacao, CPL e grafico vive em
 * `evaluation.ts` e `reviewModel.ts`, puros e testados em Node (ADR-008).
 *
 * A analise nao e persistida: o resultado vive enquanto a aba estiver aberta.
 * Passar isso para o servidor (fila, worker e tabela) e a M6; ate la,
 * reanalisar custa alguns segundos e nenhuma migration.
 *
 * Dentro da aba, porem, ela sobrevive a lances novos: a partida so cresce,
 * entao as posicoes ja avaliadas continuam valendo e `start()` retoma do
 * primeiro ply sem avaliacao. Alternar entre jogar e revisar nao refaz a
 * partida inteira.
 *
 * E e justamente isso que o **review ao vivo** (`isLive`) aproveita: ligado,
 * um efeito chama o mesmo `start()` incremental a cada lance novo, em vez de
 * esperar o botao. Nenhum caminho de analise novo — so quem aperta muda.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import type { AppliedMove, Fen } from '@chesslab/chess-core';
import { createWasmChessEngine } from '@chesslab/chess-engine/wasm';
import type { StrengthLevel } from '@chesslab/chess-engine';

import { ENGINE_WORKER_URL } from '../engine/useEngine.js';
import { buildCandidates, CANDIDATE_COUNT } from './candidates.js';
import type { MoveClassification } from './classification.js';
import { sideToMoveFromFen, terminalScore, toWhitePovCp } from './evaluation.js';
import { openingsByPly, type OpeningBook, type OpeningEntry } from './openingBook.js';
import { fetchOpeningBook } from './openingBookSource.js';
import {
  buildMoveReviews,
  keepValidAnalyses,
  onlyLegalMovePlies,
  positionsToAnalyze,
  shouldAutoAnalyze,
  summarizeReviews,
  type MoveReview,
  type PositionAnalysis,
  type ReviewStatus,
  type ReviewSummary,
} from './reviewModel.js';

export type { ReviewStatus } from './reviewModel.js';

/**
 * Profundidade fixa da analise. Review nao e partida: o que importa e que
 * todas as posicoes sejam medidas com a mesma regua, senao o CPL compara
 * numeros produzidos com esforcos diferentes. 12 mantem uma partida de 40
 * lances na casa de poucos segundos no WASM.
 */
export const ANALYSIS_DEPTH = 12;

/**
 * Forca maxima: analisar com uma engine propositalmente enfraquecida daria um
 * "melhor lance" que nao e o melhor. `movetimeMs` so existe para satisfazer o
 * tipo — a busca aqui e sempre limitada por profundidade.
 */
const ANALYSIS_LEVEL: StrengthLevel = {
  id: 'analysis',
  label: 'Analise (forca total)',
  elo: 3200,
  movetimeMs: 1_000,
  unlimited: true,
};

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

function loadOpeningBook(): Promise<OpeningBook | null> {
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
  /** Avaliacao por posicao, na ordem do tabuleiro (ply 0 primeiro). */
  analyses: readonly PositionAnalysis[];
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
  /** Interrompe a analise mantendo o que ja foi avaliado. */
  cancel: () => void;
  /** `true` quando cada lance novo dispara a analise sozinho. */
  isLive: boolean;
  /** Liga e desliga o review ao vivo. Desligar interrompe a analise em curso. */
  setLive: (isLive: boolean) => void;
}

const FAILURE_MESSAGE =
  'Nao foi possivel analisar a partida: o motor de xadrez nao respondeu.';

export interface UseGameReviewOptions {
  initialFen: Fen;
  history: readonly AppliedMove[];
}

export function useGameReview({
  initialFen,
  history,
}: UseGameReviewOptions): UseGameReviewResult {
  const [status, setStatus] = useState<ReviewStatus>('idle');
  const [analyses, setAnalyses] = useState<readonly PositionAnalysis[]>([]);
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
  const analysesRef = useRef(analyses);
  analysesRef.current = analyses;

  // Historico mudou (lance novo, desfazer, partida nova): fica o maior
  // prefixo que ainda descreve a partida no tabuleiro. Um lance novo preserva
  // tudo — a posicao do ply 7 nao muda porque o ply 8 foi jogado; desfazer ou
  // comecar outra partida corta no ponto da divergencia.
  useEffect(() => {
    const positions = positionsToAnalyze(initialFen, history);
    const kept = keepValidAnalyses(positions, analysesRef.current);

    runIdRef.current += 1;
    analysesRef.current = kept;
    setAnalyses(kept);
    setErrorMessage(null);
    setStatus(kept.length === positions.length ? 'done' : 'idle');
    setProgress({ done: kept.length, total: positions.length });
  }, [history, initialFen]);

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
    runIdRef.current += 1;
    setStatus((current) => (current === 'running' ? 'done' : current));
  }

  function start(): void {
    runIdRef.current += 1;
    const runId = runIdRef.current;

    const positions = positionsToAnalyze(initialFenRef.current, historyRef.current);
    // Com lances ainda sem avaliar, continua de onde parou. Com a partida
    // inteira avaliada, o botao vira "Analisar de novo" e refaz tudo — e o
    // unico jeito de pedir uma releitura depois de uma analise interrompida
    // ou de uma mudanca de profundidade.
    const kept = analysesRef.current.length < positions.length ? analysesRef.current : [];
    const pending = positions.slice(kept.length);

    setStatus('running');
    setAnalyses(kept);
    analysesRef.current = kept;
    setErrorMessage(null);
    setProgress({ done: kept.length, total: positions.length });

    const engine = createWasmChessEngine({ workerUrl: ENGINE_WORKER_URL });

    void (async () => {
      try {
        await engine.init();
        await engine.setStrength(ANALYSIS_LEVEL);

        for (const position of pending) {
          if (runIdRef.current !== runId) {
            return;
          }

          const result = await engine.bestMove({
            fen: position.fen,
            depth: ANALYSIS_DEPTH,
            // Pedir as N melhores linhas em vez de uma so: e o que alimenta a
            // lista de melhores lances da posicao exibida. Custa busca mais
            // lenta (a engine poda menos com MultiPV), nao busca a mais.
            multiPv: CANDIDATE_COUNT,
          });
          if (runIdRef.current !== runId) {
            return;
          }

          const best = result.lines[0];
          // Posicao terminal: a engine responde `bestmove (none)` e nenhuma
          // linha. Quem joga nao tem lance, e a avaliacao vem da regra, nao
          // da busca.
          const score = best?.score ?? terminalScore(position.mateDelivered);

          const analysis: PositionAnalysis = {
            ply: position.ply,
            fen: position.fen,
            cpWhitePov: toWhitePovCp(score, sideToMoveFromFen(position.fen)),
            bestMove: result.bestMove,
            candidates: buildCandidates(position.fen, result.lines),
            depth: best?.depth ?? ANALYSIS_DEPTH,
          };

          setAnalyses((current) => [...current, analysis]);
          setProgress((current) => ({ ...current, done: current.done + 1 }));
        }

        if (runIdRef.current === runId) {
          setStatus('done');
        }
      } catch {
        if (runIdRef.current === runId) {
          setStatus('failed');
          setErrorMessage(FAILURE_MESSAGE);
        }
      } finally {
        engine.dispose();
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

  const reviews = useMemo(
    () => buildMoveReviews(history, analyses, { forcedPlies, openingsByPly: openings }),
    [history, analyses, forcedPlies, openings],
  );

  const classificationByPly = useMemo(
    () => new Map(reviews.map((review) => [review.ply, review.classification])),
    [reviews],
  );

  return {
    status,
    analyses,
    reviews,
    classificationByPly,
    openings,
    summary: reviews.length === 0 ? null : summarizeReviews(reviews),
    progress,
    errorMessage,
    start,
    cancel,
    isLive,
    setLive,
  };
}
