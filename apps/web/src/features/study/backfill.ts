/**
 * Partidas analisadas antes das etiquetas: recalcula o resumo delas a partir das
 * posicoes gravadas, sem engine. So a analise do proprio jogador e regravada; a
 * de outro entra na conta sem ser gravada (ADR-052).
 */
import type {
  AccuracyDto,
  ApiClient,
  GameDto,
  TrainingGameDto,
} from '../../services/api.js';
import { restoreGame } from '../game/restoreGame.js';
import { splitAnalyses } from '../review/analysisChoice.js';
import { completeAccuracyInSlices } from '../review/analysisSummary.js';
import { openingsByPly, type OpeningBook } from '../review/openingBook.js';
import {
  buildMoveReviews,
  keepValidAnalyses,
  onlyLegalMovePlies,
  positionsToAnalyze,
  type PositionAnalysis,
} from '../review/reviewModel.js';
import { analyzedGames, PATTERN_WINDOW } from './patterns.js';

/** O maximo da API. */
const PAGE = 20;
/** A mesma janela de partidas que a tela lista. */
const MAX_OFFSET = 100;

export interface BackfillProgress {
  readonly done: number;
  readonly total: number;
}

/** Das partidas recentes analisadas, as que ainda nao tem etiquetas. */
export function backfillTargets(
  games: readonly GameDto[],
  names: readonly string[],
): string[] {
  return analyzedGames(games, names)
    .slice(0, PATTERN_WINDOW)
    .filter(({ game }) => game.accuracy?.insights === undefined)
    .map(({ game }) => game.id);
}

/** `null` quando as posicoes nao cobrem a partida. */
async function summarize(
  { game, moves }: TrainingGameDto,
  positions: readonly PositionAnalysis[],
  book: OpeningBook | null,
): Promise<AccuracyDto | null> {
  const restored = restoreGame(
    game.initialFen,
    moves.map((move) => move.uci),
    game.sourcePgn,
  );
  if (restored === null) {
    return null;
  }
  const history = restored.history();
  const analyses = keepValidAnalyses(
    positionsToAnalyze(game.initialFen, history),
    positions,
  );
  if (analyses.length !== history.length + 1) {
    return null;
  }
  const openings =
    book === null
      ? new Map<number, never>()
      : openingsByPly(game.initialFen, history, book);
  const reviews = buildMoveReviews(history, analyses, {
    forcedPlies: onlyLegalMovePlies(history),
    openingsByPly: openings,
  });
  return completeAccuracyInSlices(reviews, analyses, openings);
}

export interface BackfillOptions {
  client: Pick<ApiClient, 'listTrainingGames' | 'findAnalysis' | 'saveAnalysis'>;
  accountId: string;
  targets: readonly string[];
  /** Chamado uma vez; sem a base nada e gravado, para nao perder a teoria. */
  loadBook(): Promise<OpeningBook | null>;
  isCancelled(): boolean;
  onProgress(progress: BackfillProgress): void;
  onAccuracy(gameId: string, accuracy: AccuracyDto): void;
}

/** Uma partida por vez; a falha de uma nao derruba as outras. */
export async function backfillInsights({
  client,
  accountId,
  targets,
  loadBook,
  isCancelled,
  onProgress,
  onAccuracy,
}: BackfillOptions): Promise<void> {
  if (targets.length === 0 || isCancelled()) {
    return;
  }
  const pending = new Set(targets);
  const report = () =>
    onProgress({ done: targets.length - pending.size, total: targets.length });
  report();
  const book = await loadBook();

  for (let offset = 0; offset < MAX_OFFSET && pending.size > 0; offset += PAGE) {
    if (isCancelled()) {
      return;
    }
    const page = await client.listTrainingGames({ limit: PAGE, offset });
    for (const entry of page) {
      const { id } = entry.game;
      if (!pending.has(id)) {
        continue;
      }
      if (isCancelled()) {
        return;
      }
      try {
        const { mine } = splitAnalyses(await client.findAnalysis(id), accountId);
        const positions = mine?.positions ?? entry.positions;
        const accuracy = await summarize(entry, positions, book);
        if (isCancelled()) {
          return;
        }
        if (accuracy !== null) {
          onAccuracy(id, accuracy);
          if (mine !== null && book !== null) {
            await client.saveAnalysis(id, positions, accuracy);
          }
        }
      } catch {
        // Fica para a proxima visita.
      }
      pending.delete(id);
      report();
    }
    if (page.length < PAGE) {
      return;
    }
  }
}
