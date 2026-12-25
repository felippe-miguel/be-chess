/**
 * Estatisticas de um jogador a partir das partidas dele (M9, M14). Puro e
 * testavel em Node (ADR-008). `names` sao os nomes dele nos PGN importados.
 */
import type { GameDto } from '../../services/api.js';
import { playedAt } from '../history/gameOrigin.js';
import { rhythmOf } from '../game/timeControl.js';
import type { Phase } from '../review/analysisSummary.js';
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
  readonly bySpeed: readonly Tally[];
  readonly byTimeControl: readonly Tally[];
}

export type Outcome = 'wins' | 'draws' | 'losses';

interface Played {
  readonly color: 'w' | 'b';
  readonly outcome: Outcome;
  readonly speed: string;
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
 * De que lado o jogador jogou: online e contra o computador a partida diz; na
 * importada, so o nome. Hot-seat nao tem lado.
 */
export function ownColor(game: GameDto, names: readonly string[]): 'w' | 'b' | null {
  if (game.playerColor !== null) {
    return game.playerColor;
  }
  const isWhite = game.whiteName !== null && names.includes(game.whiteName);
  const isBlack = game.blackName !== null && names.includes(game.blackName);
  if (isWhite === isBlack) {
    return null;
  }
  return isWhite ? 'w' : 'b';
}

/** O desfecho para quem jogou de `color`; sem lado conhecido, so o empate e certo. */
export function outcomeOf(game: GameDto, color: 'w' | 'b' | null): Outcome | null {
  if (game.status !== 'finished' || game.result === null) {
    return null;
  }
  if (game.result === '1/2-1/2') {
    return 'draws';
  }
  if (color === null) {
    return null;
  }
  return (game.result === '1-0') === (color === 'w') ? 'wins' : 'losses';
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

function groupBy(
  played: readonly Played[],
  key: (game: Played) => string,
): readonly Tally[] {
  return [...new Set(played.map(key))].sort().map((label) =>
    tally(
      label,
      played.filter((game) => key(game) === label),
    ),
  );
}

/** So entram partidas terminadas, com resultado e em que se sabe o lado. */
export function computeStats(games: readonly GameDto[], names: readonly string[]): Stats {
  const played: readonly Played[] = games.flatMap((game) => {
    const color = ownColor(game, names);
    const outcome = color === null ? null : outcomeOf(game, color);
    if (color === null || outcome === null) {
      return [];
    }
    const speed = rhythmOf(game.timeControl) ?? 'Sem relógio';
    return [{ color, outcome, speed, timeControl: timeControlLabel(game) }];
  });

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
    bySpeed: groupBy(played, (game) => game.speed),
    byTimeControl: groupBy(played, (game) => game.timeControl),
  };
}

/** Aproveitamento em %, com empate valendo meio; `null` sem partida decidida. */
export function scorePercent({ wins, draws, losses }: Tally): number | null {
  const total = wins + draws + losses;
  return total === 0 ? null : (100 * (wins + draws / 2)) / total;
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

/** Os lances do jogador por classificacao, somando as partidas analisadas. */
export function classificationTotals(
  games: readonly GameDto[],
  names: readonly string[],
): MoveTotals {
  const mine = games.flatMap((game) => {
    const color = ownColor(game, names);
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

/** A precisao em cada partida analisada, da mais antiga para a mais nova. */
export function accuracyHistory(
  games: readonly GameDto[],
  names: readonly string[],
): readonly AccuracyPoint[] {
  return games
    .flatMap((game) => {
      const color = ownColor(game, names);
      if (!game.accuracy || color === null) {
        return [];
      }
      const accuracy = color === 'w' ? game.accuracy.white : game.accuracy.black;
      return [{ id: game.id, playedAt: playedAt(game), accuracy }];
    })
    .sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt));
}

export function averageOf(values: readonly number[]): number | null {
  return values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Media das precisoes de cada fase nas partidas que a tem. */
export function phaseAverages(
  games: readonly GameDto[],
  names: readonly string[],
): Readonly<Record<Phase, number | null>> {
  const sides = games.flatMap((game) => {
    const color = ownColor(game, names);
    const phases = game.accuracy?.phases;
    if (!phases || color === null) {
      return [];
    }
    return [color === 'w' ? phases.white : phases.black];
  });
  const of = (phase: Phase) => averageOf(sides.flatMap((side) => side[phase] ?? []));
  return { opening: of('opening'), middlegame: of('middlegame'), endgame: of('endgame') };
}

export interface MistakeTotals {
  /** Partidas com os tipos de erro gravados. */
  readonly games: number;
  /** Do tipo mais frequente ao menos. */
  readonly kinds: readonly { readonly kind: string; readonly count: number }[];
}

export function mistakeTotals(
  games: readonly GameDto[],
  names: readonly string[],
): MistakeTotals {
  const sides = games.flatMap((game) => {
    const color = ownColor(game, names);
    const mistakes = game.accuracy?.mistakes;
    if (!mistakes || color === null) {
      return [];
    }
    return [color === 'w' ? mistakes.white : mistakes.black];
  });
  const totals = new Map<string, number>();
  for (const side of sides) {
    for (const [kind, count] of Object.entries(side)) {
      totals.set(kind, (totals.get(kind) ?? 0) + count);
    }
  }
  return {
    games: sides.length,
    kinds: [...totals]
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count),
  };
}

export interface OpeningTally extends Tally {
  readonly games: number;
}

/** As aberturas mais jogadas entre as partidas analisadas. */
export function topOpenings(
  games: readonly GameDto[],
  names: readonly string[],
  limit = 5,
): readonly OpeningTally[] {
  const byName = new Map<string, Record<Outcome, number>>();
  for (const game of games) {
    const color = ownColor(game, names);
    const opening = game.accuracy?.opening;
    const outcome = color === null ? null : outcomeOf(game, color);
    if (!opening || outcome === null) {
      continue;
    }
    // A familia basta: a variante exata quase nunca se repete.
    const family = opening.name.split(':')[0] ?? opening.name;
    const current = byName.get(family) ?? { wins: 0, draws: 0, losses: 0 };
    current[outcome] += 1;
    byName.set(family, current);
  }
  return [...byName]
    .map(([label, result]) => ({
      label,
      ...result,
      games: result.wins + result.draws + result.losses,
    }))
    .sort((a, b) => b.games - a.games || a.label.localeCompare(b.label))
    .slice(0, limit);
}
