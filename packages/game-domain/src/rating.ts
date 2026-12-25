/** Rating Elo por ritmo, recalculado por replay das partidas: nada e persistido. */
import { STARTING_FEN, type Fen, type GameOutcome } from '@chesslab/chess-core';

import { speedOf, type TimeControl, type TimeControlPreset } from './clock.js';
import type { GameId, PlayerId } from './types.js';

const INITIAL_RATING = 1200;
const PROVISIONAL_GAMES = 30;

/** O minimo de uma partida online encerrada para o calculo. */
export interface RatedGame {
  id: GameId;
  whiteId: PlayerId;
  blackId: PlayerId;
  result: GameOutcome | null;
  timeControl: TimeControl | null;
  initialFen: Fen;
  /** Os dois lados jogaram pelo menos um lance. */
  bothMoved: boolean;
  endedAt: Date;
}

export interface Rating {
  rating: number;
  games: number;
}

export type SpeedRatings = Record<TimeControlPreset, Rating | null>;

export interface RatingPoint {
  gameId: GameId;
  speed: TimeControlPreset;
  rating: number;
  delta: number;
  at: Date;
}

export function noRatings(): SpeedRatings {
  return { bullet: null, blitz: null, rapid: null };
}

const WHITE_SCORE: Record<GameOutcome, number> = {
  '1-0': 1,
  '0-1': 0,
  '1/2-1/2': 0.5,
};

export function computeRatings(games: readonly RatedGame[]): {
  ratings: Map<PlayerId, SpeedRatings>;
  history: Map<PlayerId, RatingPoint[]>;
} {
  // Valores sem arredondar; o arredondamento so acontece na saida.
  const current = new Map<string, Rating>();
  const ratings = new Map<PlayerId, SpeedRatings>();
  const history = new Map<PlayerId, RatingPoint[]>();

  const ordered = [...games].sort(
    (a, b) => a.endedAt.getTime() - b.endedAt.getTime() || a.id.localeCompare(b.id),
  );

  for (const game of ordered) {
    const speed = speedOf(game.timeControl);
    if (
      speed === null ||
      game.result === null ||
      game.initialFen !== STARTING_FEN ||
      !game.bothMoved
    ) {
      continue;
    }
    const before = (id: PlayerId): Rating =>
      current.get(`${speed}:${id}`) ?? { rating: INITIAL_RATING, games: 0 };
    const white = before(game.whiteId);
    const black = before(game.blackId);
    const whiteSurprise =
      WHITE_SCORE[game.result] - 1 / (1 + 10 ** ((black.rating - white.rating) / 400));

    const apply = (id: PlayerId, own: Rating, surprise: number): void => {
      const k = own.games < PROVISIONAL_GAMES ? 40 : 20;
      const next = { rating: own.rating + k * surprise, games: own.games + 1 };
      current.set(`${speed}:${id}`, next);

      const rounded = Math.round(next.rating);
      const bySpeed = ratings.get(id) ?? noRatings();
      bySpeed[speed] = { rating: rounded, games: next.games };
      ratings.set(id, bySpeed);

      const points = history.get(id) ?? [];
      points.push({
        gameId: game.id,
        speed,
        rating: rounded,
        delta: rounded - Math.round(own.rating),
        at: game.endedAt,
      });
      history.set(id, points);
    };

    apply(game.whiteId, white, whiteSurprise);
    apply(game.blackId, black, -whiteSurprise);
  }

  return { ratings, history };
}
