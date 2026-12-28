/** Liga `backfillInsights` a tela de Estudos; para ao sair dela. */
import { useEffect, useMemo, useState } from 'react';

import type { AccountDto, AccuracyDto, ApiClient, GameDto } from '../../services/api.js';
import { fetchOpeningBook } from '../review/openingBookSource.js';
import { backfillInsights, backfillTargets, type BackfillProgress } from './backfill.js';

export function useInsightBackfill(
  client: ApiClient,
  account: AccountDto,
  games: readonly GameDto[] | null,
): { games: readonly GameDto[]; progress: BackfillProgress | null } {
  const [read, setRead] = useState<ReadonlyMap<string, AccuracyDto>>(new Map());
  const [progress, setProgress] = useState<BackfillProgress | null>(null);
  const { id: accountId, importNames } = account;

  useEffect(() => {
    if (games === null) {
      return;
    }
    let cancelled = false;
    // Adiado: a montagem descartada do StrictMode nao chega a pedir nada.
    const timer = setTimeout(() => {
      void backfillInsights({
        client,
        accountId,
        targets: backfillTargets(games, importNames),
        loadBook: () => fetchOpeningBook(),
        isCancelled: () => cancelled,
        onProgress: setProgress,
        onAccuracy: (gameId, accuracy) =>
          setRead((current) => new Map(current).set(gameId, accuracy)),
      })
        .catch(() => undefined)
        .then(() => {
          if (!cancelled) {
            setProgress(null);
          }
        });
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [client, accountId, importNames, games]);

  const merged = useMemo(
    () =>
      (games ?? []).map((game) => {
        const accuracy = read.get(game.id);
        return accuracy === undefined ? game : { ...game, accuracy };
      }),
    [games, read],
  );

  return { games: merged, progress };
}
