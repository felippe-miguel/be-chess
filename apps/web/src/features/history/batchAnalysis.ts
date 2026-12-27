/**
 * Analisa uma partida salva fora da tela de review e grava o resultado, com as
 * mesmas regras de la (ADR-032, ADR-044).
 */
import type { ChessEngine } from '@bechess/chess-engine';

import type { AccuracyDto, ApiClient, GameDto } from '../../services/api.js';
import { restoreGame } from '../game/restoreGame.js';
import { completeAccuracy } from '../review/analysisSummary.js';
import { openingsByPly, type OpeningBook } from '../review/openingBook.js';
import {
  buildMoveReviews,
  onlyLegalMovePlies,
  positionsToAnalyze,
  type PositionAnalysis,
} from '../review/reviewModel.js';
import { measure, PREVIEW_MIN_DEPTH, REVIEW_DEPTH } from '../review/useGameReview.js';

/** Partida em andamento fica de fora: a analise nasceria incompleta. */
export function canAnalyze(game: GameDto): boolean {
  return game.status === 'finished' && !game.accuracy;
}

export interface AnalyzeGameOptions {
  client: Pick<ApiClient, 'findGame' | 'saveAnalysis'>;
  engine: ChessEngine;
  gameId: string;
  book: OpeningBook | null;
  isCancelled(): boolean;
  onProgress(done: number, total: number): void;
}

export type AnalyzeGameResult =
  | { status: 'saved'; accuracy: AccuracyDto }
  /** Sem lance dos dois lados nao ha precisao a calcular. */
  | { status: 'skipped' }
  | { status: 'cancelled' };

export async function analyzeGame({
  client,
  engine,
  gameId,
  book,
  isCancelled,
  onProgress,
}: AnalyzeGameOptions): Promise<AnalyzeGameResult> {
  const found = await client.findGame(gameId);
  if (found === null || found.moves.length < 2) {
    return { status: 'skipped' };
  }
  const { initialFen, sourcePgn } = found.game;
  const restored = restoreGame(
    initialFen,
    found.moves.map((move) => move.uci),
    sourcePgn,
  );
  if (restored === null) {
    throw new Error(`Partida ${gameId} tem lances que nao se aplicam.`);
  }
  const history = restored.history();
  const positions = positionsToAnalyze(initialFen, history);

  const analyses: PositionAnalysis[] = [];
  for (const position of positions) {
    if (isCancelled()) {
      return { status: 'cancelled' };
    }
    onProgress(analyses.length, positions.length);
    const analysis = await measure(
      engine,
      position,
      REVIEW_DEPTH,
      PREVIEW_MIN_DEPTH,
      () => undefined,
      true,
    );
    analyses.push(analysis);
  }
  // Uma busca interrompida devolve leitura rasa: nao pode ser gravada.
  if (isCancelled()) {
    return { status: 'cancelled' };
  }

  const openings =
    book === null ? new Map<number, never>() : openingsByPly(initialFen, history, book);
  const reviews = buildMoveReviews(history, analyses, {
    forcedPlies: onlyLegalMovePlies(history),
    openingsByPly: openings,
  });
  const accuracy = completeAccuracy(reviews, analyses, openings);
  await client.saveAnalysis(gameId, analyses, accuracy);
  return accuracy === null ? { status: 'skipped' } : { status: 'saved', accuracy };
}
