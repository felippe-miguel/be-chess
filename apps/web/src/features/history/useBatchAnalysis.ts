/**
 * Fila de analises disparadas pelo historico: uma partida por vez, numa engine
 * so. Sair da tela interrompe; o que ja terminou fica gravado.
 */
import { useEffect, useRef, useState } from 'react';

import type { ChessEngine } from '@bechess/chess-engine';
import { createWasmChessEngine } from '@bechess/chess-engine/wasm';

import type { AccuracyDto, ApiClient } from '../../services/api.js';
import { ENGINE_WORKER_URL } from '../engine/useEngine.js';
import { ANALYSIS_LEVEL, loadOpeningBook } from '../review/useGameReview.js';
import { analyzeGame } from './batchAnalysis.js';

export interface BatchProgress {
  /** Partida em analise e posicao 1..N dentro dela. */
  gameId: string;
  game: number;
  games: number;
  position: number;
  positions: number;
}

interface Run {
  cancelled: boolean;
  engine: ChessEngine | null;
}

export function useBatchAnalysis(
  client: ApiClient,
  onSaved: (gameId: string, accuracy: AccuracyDto) => void,
) {
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const runRef = useRef<Run | null>(null);

  function cancel(): void {
    if (runRef.current !== null) {
      runRef.current.cancelled = true;
      void runRef.current.engine?.stop();
    }
  }

  useEffect(() => cancel, []);

  async function run(ids: readonly string[]): Promise<void> {
    const current: Run = { cancelled: false, engine: null };
    runRef.current = current;
    setMessage(null);
    let saved = 0;
    let skipped = 0;
    let failed = 0;

    for (const [index, gameId] of ids.entries()) {
      if (current.cancelled) {
        break;
      }
      const base = { gameId, game: index + 1, games: ids.length };
      setProgress({ ...base, position: 0, positions: 0 });
      try {
        if (current.engine === null) {
          current.engine = createWasmChessEngine({ workerUrl: ENGINE_WORKER_URL });
          await current.engine.setStrength(ANALYSIS_LEVEL);
        }
        const result = await analyzeGame({
          client,
          engine: current.engine,
          gameId,
          book: await loadOpeningBook(),
          isCancelled: () => current.cancelled,
          onProgress: (done, positions) => {
            setProgress({ ...base, position: done + 1, positions });
          },
        });
        if (result.status === 'saved') {
          saved += 1;
          onSaved(gameId, result.accuracy);
        } else if (result.status === 'skipped') {
          skipped += 1;
        }
      } catch {
        failed += 1;
        // A engine pode ser a causa: a proxima partida comeca com outra.
        current.engine?.dispose();
        current.engine = null;
      }
    }

    current.engine?.dispose();
    runRef.current = null;
    setProgress(null);
    setMessage(
      [
        `${String(saved)} analisada(s)`,
        ...(skipped > 0 ? [`${String(skipped)} curta(s) demais`] : []),
        ...(failed > 0 ? [`${String(failed)} com erro`] : []),
      ].join(', ') + '.',
    );
  }

  return {
    progress,
    message,
    start(ids: readonly string[]): void {
      if (runRef.current === null && ids.length > 0) {
        void run(ids);
      }
    },
    cancel,
  };
}
