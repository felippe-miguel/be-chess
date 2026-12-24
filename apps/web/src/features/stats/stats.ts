/**
 * Estatisticas do jogador a partir das partidas salvas (M9). Puro e testavel
 * em Node (ADR-008).
 */
import type { GameDto } from '../../services/api.js';
import { playedAt } from '../history/gameOrigin.js';
import {
  countClassifications,
  CLASSIFICATION_ORDER,
  type ClassificationCounts,
} from '../review/classification.js';

export interface Tally {
  readonly label: string;
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
}

export interface Stats {
  readonly total: Tally;
  readonly byColor: readonly Tally[];
  readonly byTimeControl: readonly Tally[];
}

type Outcome = 'wins' | 'draws' | 'losses';

interface Played {
  readonly color: 'w' | 'b';
  readonly outcome: Outcome;
  readonly timeControl: string;
}

/** Os nomes das partidas importadas, do mais frequente ao menos. */
export function playerNames(games: readonly GameDto[]): readonly string[] {
  const counts = new Map<string, number>();
  for (const { whiteName, blackName } of games) {
    for (const name of new Set([whiteName, blackName])) {
      if (name !== null) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/**
 * De que lado o dono jogou: contra o computador a partida guarda; na
 * importada, so o nome diz. Hot-seat nao tem lado.
 */
function ownColor(game: GameDto, myName: string | null): 'w' | 'b' | null {
  if (game.playerColor !== null) {
    return game.playerColor;
  }
  if (myName === null || game.whiteName === game.blackName) {
    return null;
  }
  if (game.whiteName === myName) {
    return 'w';
  }
  return game.blackName === myName ? 'b' : null;
}

function timeControlLabel(game: GameDto): string {
  if (game.timeControl === null) {
    return 'Sem relógio';
  }
  const { initialMs, incrementMs } = game.timeControl;
  return `${String(initialMs / 60_000)}+${String(incrementMs / 1000)}`;
}

function tally(label: string, played: readonly Played[]): Tally {
  const count = (outcome: Outcome) =>
    played.filter((game) => game.outcome === outcome).length;
  return { label, wins: count('wins'), draws: count('draws'), losses: count('losses') };
}

/** So entram partidas terminadas, com resultado e em que se sabe o seu lado. */
export function computeStats(games: readonly GameDto[], myName: string | null): Stats {
  const played: readonly Played[] = games.flatMap((game) => {
    const color = ownColor(game, myName);
    if (game.status !== 'finished' || game.result === null || color === null) {
      return [];
    }
    const outcome: Outcome =
      game.result === '1/2-1/2'
        ? 'draws'
        : (game.result === '1-0') === (color === 'w')
          ? 'wins'
          : 'losses';
    return [{ color, outcome, timeControl: timeControlLabel(game) }];
  });

  const timeControls = [...new Set(played.map((game) => game.timeControl))].sort();
  return {
    total: tally('Total', played),
    byColor: [
      tally(
        'Brancas',
        played.filter((game) => game.color === 'w'),
      ),
      tally(
        'Pretas',
        played.filter((game) => game.color === 'b'),
      ),
    ],
    byTimeControl: timeControls.map((label) =>
      tally(
        label,
        played.filter((game) => game.timeControl === label),
      ),
    ),
  };
}

export interface AccuracyPoint {
  readonly id: string;
  readonly playedAt: string;
  readonly accuracy: number;
}

export interface MoveTotals {
  /** Partidas que entraram na soma. */
  readonly games: number;
  readonly counts: ClassificationCounts;
}

/** Os seus lances por classificacao, somando as partidas analisadas. */
export function classificationTotals(
  games: readonly GameDto[],
  myName: string | null,
): MoveTotals {
  const mine = games.flatMap((game) => {
    const color = ownColor(game, myName);
    const counts = game.accuracy?.counts;
    if (!counts || color === null) {
      return [];
    }
    return [color === 'w' ? counts.white : counts.black];
  });
  const totals: Record<keyof ClassificationCounts, number> = {
    ...countClassifications([]),
  };
  for (const counts of mine) {
    for (const key of CLASSIFICATION_ORDER) {
      totals[key] += counts[key] ?? 0;
    }
  }
  return { games: mine.length, counts: totals };
}

/** A sua precisao em cada partida analisada, da mais antiga para a mais nova. */
export function accuracyHistory(
  games: readonly GameDto[],
  myName: string | null,
): readonly AccuracyPoint[] {
  return games
    .flatMap((game) => {
      const color = ownColor(game, myName);
      if (!game.accuracy || color === null) {
        return [];
      }
      const accuracy = color === 'w' ? game.accuracy.white : game.accuracy.black;
      return [{ id: game.id, playedAt: playedAt(game), accuracy }];
    })
    .sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt));
}
