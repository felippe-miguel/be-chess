/**
 * Liga o review a partida salva (ADR-044): restaura a analise ao abrir e grava a
 * cada vez que a engine para. Falha aqui e silenciosa: sem a gravacao, o review
 * continua funcionando na aba.
 */
import { useEffect, useRef, useState } from 'react';

import type { ApiClient } from '../../services/api.js';
import type { UseGameReviewResult } from './useGameReview.js';

export function useSavedAnalysis(
  client: ApiClient,
  gameId: string | null,
  review: UseGameReviewResult,
): void {
  // So grava depois de ler: senao uma analise parcial apagaria a completa.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const savedRef = useRef<{ analyses: unknown; openings: unknown } | null>(null);
  const restoreRef = useRef(review.restore);
  restoreRef.current = review.restore;

  useEffect(() => {
    if (gameId === null) {
      return;
    }
    let active = true;
    client.findAnalysis(gameId).then(
      (saved) => {
        if (active) {
          restoreRef.current(saved);
          savedRef.current = null;
          setLoadedId(gameId);
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [client, gameId]);

  // `openings` entra porque a base carrega depois e muda as contagens.
  const { analyses, openings, status } = review;
  // Lido dentro do efeito: `summary` e um objeto novo a cada render.
  const reviewRef = useRef(review);
  reviewRef.current = review;
  useEffect(() => {
    if (
      gameId === null ||
      gameId !== loadedId ||
      status === 'running' ||
      analyses.length === 0 ||
      (analyses === savedRef.current?.analyses && openings === savedRef.current.openings)
    ) {
      return;
    }
    savedRef.current = { analyses, openings };
    const { summary, progress } = reviewRef.current;
    const accuracy =
      summary !== null &&
      progress.done === progress.total &&
      summary.white.moves > 0 &&
      summary.black.moves > 0
        ? {
            white: summary.white.accuracy,
            black: summary.black.accuracy,
            counts: { white: summary.white.counts, black: summary.black.counts },
          }
        : null;
    client.saveAnalysis(gameId, analyses, accuracy).catch(() => undefined);
  }, [client, gameId, loadedId, analyses, openings, status]);
}
