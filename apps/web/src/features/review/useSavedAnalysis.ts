/**
 * Liga o review a partida salva (ADR-044, ADR-052): restaura a analise ao abrir
 * e grava a minha a cada vez que a engine para. A de outro so e exibida:
 * nunca e regravada como minha. Quem so assiste (`readOnly`) nao grava nada.
 * Falha aqui e silenciosa: sem a gravacao, o review continua funcionando na aba.
 */
import { useEffect, useRef, useState } from 'react';

import type { ApiClient } from '../../services/api.js';
import {
  analysisOf,
  defaultSource,
  splitAnalyses,
  type AnalysisChoice,
  type AnalysisSourceId,
} from './analysisChoice.js';
import { completeAccuracyInSlices } from './analysisSummary.js';
import type { UseGameReviewResult } from './useGameReview.js';

export interface UseSavedAnalysisResult {
  choice: AnalysisChoice;
  /** De quem e a analise na tela. */
  source: AnalysisSourceId;
  select(source: AnalysisSourceId): void;
  /** Descarta a de outro da tela e roda a minha. */
  runOwn(): void;
}

const NO_CHOICE: AnalysisChoice = { mine: null, others: [] };

export function useSavedAnalysis(
  client: ApiClient,
  gameId: string | null,
  accountId: string | null,
  review: UseGameReviewResult,
  { readOnly = false }: { readOnly?: boolean } = {},
): UseSavedAnalysisResult {
  // So grava depois de ler: senao uma analise parcial apagaria a completa.
  const [loaded, setLoaded] = useState<{ id: string; choice: AnalysisChoice } | null>(
    null,
  );
  const [source, setSource] = useState<AnalysisSourceId>('mine');
  const savedRef = useRef<{ analyses: unknown; openings: unknown } | null>(null);
  const latestReviewRef = useRef(review);
  latestReviewRef.current = review;
  const gameIdRef = useRef(gameId);
  gameIdRef.current = gameId;
  // Em fila: uma gravacao parcial nao pode chegar depois da completa.
  const queueRef = useRef(Promise.resolve());

  useEffect(() => {
    if (gameId === null) {
      return;
    }
    let active = true;
    client.findAnalysis(gameId).then(
      (analyses) => {
        if (!active) {
          return;
        }
        const choice = splitAnalyses(analyses, accountId);
        const first = defaultSource(choice);
        if (first === 'mine') {
          latestReviewRef.current.restore(choice.mine?.positions ?? []);
        } else {
          latestReviewRef.current.replace(analysisOf(choice, first)?.positions ?? []);
        }
        savedRef.current = null;
        setSource(first);
        setLoaded({ id: gameId, choice });
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [client, gameId]);

  const isLoaded = gameId !== null && loaded?.id === gameId;

  // `openings` entra porque a base carrega depois e muda as contagens.
  const { analyses, openings, status } = review;
  useEffect(() => {
    if (
      readOnly ||
      gameId === null ||
      !isLoaded ||
      source !== 'mine' ||
      status === 'running' ||
      analyses.length === 0 ||
      (analyses === savedRef.current?.analyses && openings === savedRef.current.openings)
    ) {
      return;
    }
    savedRef.current = { analyses, openings };
    // Lido pela ref: `summary` e um objeto novo a cada render.
    const { progress, reviews } = latestReviewRef.current;
    const complete = progress.done === progress.total;
    queueRef.current = queueRef.current
      .then(async () => {
        // As etiquetas custam centenas de ms: fora do efeito, em fatias.
        const accuracy = complete
          ? await completeAccuracyInSlices(reviews, analyses, openings)
          : null;
        if (gameIdRef.current !== gameId) {
          return;
        }
        await client.saveAnalysis(gameId, analyses, accuracy);
        const mine = {
          player: { id: accountId ?? '', name: 'Você' },
          positions: [...analyses],
          accuracy,
          updatedAt: new Date().toISOString(),
        };
        setLoaded((current) =>
          current?.id === gameId
            ? { id: gameId, choice: { ...current.choice, mine } }
            : current,
        );
      })
      .catch(() => undefined);
  }, [client, gameId, isLoaded, source, analyses, openings, status]);

  const choice = isLoaded ? loaded.choice : NO_CHOICE;

  return {
    choice,
    source: isLoaded ? source : 'mine',
    select(next: AnalysisSourceId): void {
      setSource(next);
      review.replace(analysisOf(choice, next)?.positions ?? []);
    },
    runOwn(): void {
      setSource('mine');
      review.replace([]);
      review.start();
    },
  };
}
