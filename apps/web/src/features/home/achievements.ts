/**
 * Conquistas calculadas do que ja existe: nada e gravado, entao apagar partidas
 * pode tirar uma delas. Puro (ADR-008).
 */
import type { GameDto } from '../../services/api.js';
import { playedAt } from '../history/gameOrigin.js';
import { accuracyHistory, computeStats } from '../stats/stats.js';
import { dayNumber } from './activity.js';
import type { Solved } from './home.js';

export type AchievementId = 'fire' | 'knight' | 'target' | 'book' | 'trophy' | 'crown';

export interface Achievement {
  readonly id: AchievementId;
  readonly name: string;
  readonly goal: string;
  readonly progress: number;
  readonly target: number;
}

/** A maior sequencia de dias seguidos com partida terminada. */
export function longestStreak(times: readonly number[]): number {
  const days = [...new Set(times.map(dayNumber))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  days.forEach((day, index) => {
    run = index > 0 && day - (days[index - 1] ?? 0) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

export function achievements({
  finished,
  names,
  solved,
  tracks,
}: {
  finished: readonly GameDto[];
  names: readonly string[];
  solved: number;
  tracks: readonly Solved[];
}): readonly Achievement[] {
  const accuracy = accuracyHistory(finished, names).map((point) => point.accuracy);
  const best = Math.floor(Math.max(0, ...accuracy));
  const track = Math.max(
    0,
    ...tracks.map(({ solved: done, total }) =>
      total === 0 ? 0 : Math.floor((100 * done) / total),
    ),
  );
  const make = (
    id: AchievementId,
    name: string,
    goal: string,
    progress: number,
    target: number,
  ): Achievement => ({
    id,
    name,
    goal,
    progress: Math.min(progress, target),
    target,
  });

  return [
    make(
      'trophy',
      'Primeira vitória',
      'Vença uma partida',
      computeStats(finished, names).total.wins,
      1,
    ),
    make('knight', 'Veterano', 'Termine 25 partidas', finished.length, 25),
    make('target', 'Na mira', 'Jogue com 90% de precisão', best, 90),
    make('book', 'Estudioso', 'Resolva 25 exercícios', solved, 25),
    make(
      'fire',
      'Em chamas',
      'Jogue em 3 dias seguidos',
      longestStreak(finished.map((game) => Date.parse(playedAt(game)))),
      3,
    ),
    make('crown', 'Mestre da trilha', 'Complete uma trilha de estudo', track, 100),
  ];
}

export function isEarned({ progress, target }: Achievement): boolean {
  return progress >= target;
}
