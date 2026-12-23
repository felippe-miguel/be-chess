/**
 * Analise sob demanda da posicao explorada num ramo. Tem engine propria para
 * nao disputar o laco do review da partida (ADR-038), e cache por FEN.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import type { Fen } from '@chesslab/chess-core';
import type { ChessEngine } from '@chesslab/chess-engine';
import { createWasmChessEngine } from '@chesslab/chess-engine/wasm';

import { ENGINE_WORKER_URL } from '../engine/useEngine.js';
import type { PositionAnalysis } from './reviewModel.js';
import {
  ANALYSIS_DEPTH,
  ANALYSIS_LEVEL,
  measure,
  PREVIEW_MIN_DEPTH,
} from './useGameReview.js';

export interface VariationPosition {
  readonly ply: number;
  readonly fen: Fen;
  readonly mateDelivered: boolean;
}

export interface VariationAnalysisResult {
  /** Melhor leitura ate agora; `undefined` sem posicao ou antes da primeira. */
  analysis: PositionAnalysis | undefined;
  failed: boolean;
}

export function useVariationAnalysis(
  position: VariationPosition | null,
): VariationAnalysisResult {
  const [cache, setCache] = useState<ReadonlyMap<Fen, PositionAnalysis>>(new Map());
  const [preview, setPreview] = useState<PositionAnalysis | null>(null);
  const [failedFen, setFailedFen] = useState<Fen | null>(null);
  const engineRef = useRef<{ engine: ChessEngine; ready: Promise<void> } | null>(null);

  const fen = position?.fen;
  const cached = fen === undefined ? undefined : cache.get(fen);
  const isPending = position !== null && cached === undefined;

  useEffect(() => {
    if (position === null || !isPending) {
      return;
    }
    if (engineRef.current === null) {
      const engine = createWasmChessEngine({ workerUrl: ENGINE_WORKER_URL });
      engineRef.current = { engine, ready: engine.setStrength(ANALYSIS_LEVEL) };
    }
    const { engine, ready } = engineRef.current;
    let isActive = true;
    let isSearching = false;
    setFailedFen(null);

    void (async () => {
      try {
        await ready;
        if (!isActive) {
          return;
        }
        isSearching = true;
        const analysis = await measure(
          engine,
          position,
          ANALYSIS_DEPTH,
          PREVIEW_MIN_DEPTH,
          (reading) => {
            if (isActive) {
              setPreview(reading);
            }
          },
        );
        isSearching = false;
        if (isActive) {
          setCache((current) => new Map(current).set(analysis.fen, analysis));
        }
      } catch {
        isSearching = false;
        if (isActive) {
          engine.dispose();
          engineRef.current = null;
          setFailedFen(position.fen);
        }
      }
    })();

    return () => {
      isActive = false;
      if (isSearching) {
        void engine.stop();
      }
    };
  }, [fen, isPending]);

  useEffect(() => {
    return () => {
      engineRef.current?.engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const reading =
    cached ?? (preview !== null && preview.fen === fen ? preview : undefined);
  const ply = position?.ply;
  // A mesma FEN pode aparecer em outro ply de outro ramo.
  const analysis = useMemo(
    () => (reading === undefined || ply === undefined ? undefined : { ...reading, ply }),
    [reading, ply],
  );
  return { analysis, failed: fen !== undefined && failedFen === fen };
}
