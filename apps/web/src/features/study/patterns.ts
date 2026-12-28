/**
 * "Seus padroes": o que se repete nas ultimas partidas analisadas do jogador, a
 * partir das etiquetas de lance gravadas no resumo (ADR-059). Puro.
 */
import type { GameDto } from '../../services/api.js';
import { playedAt } from '../history/gameOrigin.js';
import { INSIGHTS } from '../review/insights.js';
import { PATTERNS } from '../review/learning.js';
import { ownColor } from '../stats/stats.js';

export const PATTERN_WINDOW = 20;
/** Com menos partidas que isto, repeticao e coincidencia. */
export const MIN_GAMES = 3;

const MAX_POINTS = 3;

/** Boas e corriqueiras: so sao padrao em pelo menos metade das partidas. */
const COMMON: ReadonlySet<string> = new Set([
  'developed',
  'castled',
  'center',
  'active-piece',
  'defended',
  'passed-pawn',
]);

/** A licao que ajuda em cada fraqueza; sem entrada, nao ha botao. */
export const PATTERN_LESSONS: Readonly<Record<string, string>> = {
  'hanging-piece': 'peca-sem-defesa',
  'lost-material': 'peca-sem-defesa',
  'ignored-threat': 'peca-sem-defesa',
  'allowed-fork': 'garfo',
  'allowed-mate': 'mate-na-ultima-fileira',
  'missed-mate': 'mate-em-1',
  'allowed-tactic': 'cravada',
};

export interface PatternGame {
  readonly id: string;
  /** "vs Ana, 19/12". */
  readonly label: string;
}

export interface GamePattern {
  readonly id: string;
  readonly text: string;
  /** Em quantas partidas aconteceu; as mais recentes primeiro. */
  readonly games: readonly PatternGame[];
  /** Quantas vezes, somando todas. */
  readonly total: number;
  readonly lessonId: string | null;
}

export interface PlayerPatterns {
  /** Partidas que entraram na conta. */
  readonly games: number;
  /** Quantas faltam para haver padrao. */
  readonly missing: number;
  readonly weaknesses: readonly GamePattern[];
  readonly strengths: readonly GamePattern[];
  /** Conselho ligado a principal fraqueza. */
  readonly advice: string | null;
}

/** As partidas com precisao e lado conhecido, da mais recente para a mais antiga. */
export function analyzedGames(
  games: readonly GameDto[],
  names: readonly string[],
): { game: GameDto; color: 'w' | 'b' }[] {
  return games
    .flatMap((game) => {
      const color = ownColor(game, names);
      return !game.accuracy || color === null ? [] : [{ game, color }];
    })
    .sort((a, b) => Date.parse(playedAt(b.game)) - Date.parse(playedAt(a.game)));
}

function gameLabel(game: GameDto, color: 'w' | 'b'): string {
  const opponent =
    color === 'w'
      ? (game.blackPlayer?.name ?? game.blackName)
      : (game.whitePlayer?.name ?? game.whiteName);
  const [, month, day] = playedAt(game).slice(0, 10).split('-');
  const name =
    opponent ?? (game.opponentType === 'engine' ? 'o computador' : 'adversário');
  return `vs ${name}, ${day ?? ''}/${month ?? ''}`;
}

export function playerPatterns(
  games: readonly GameDto[],
  names: readonly string[],
): PlayerPatterns {
  const window = analyzedGames(games, names)
    .flatMap(({ game, color }) => {
      const insights = game.accuracy?.insights;
      return insights === undefined
        ? []
        : [
            {
              game: { id: game.id, label: gameLabel(game, color) },
              counts: color === 'w' ? insights.white : insights.black,
            },
          ];
    })
    .slice(0, PATTERN_WINDOW);
  const missing = Math.max(0, MIN_GAMES - window.length);

  const points = (tone: 'good' | 'bad'): readonly GamePattern[] =>
    Object.entries(INSIGHTS)
      .flatMap(([id, definition]) => {
        const pattern = PATTERNS[id];
        if (pattern === undefined || definition.tone !== tone || missing > 0) {
          return [];
        }
        const found = window.filter(({ counts }) => (counts[id] ?? 0) > 0);
        const min = COMMON.has(id) ? Math.ceil(window.length / 2) : 2;
        return found.length < min
          ? []
          : [
              {
                id,
                text: pattern.across ?? pattern.many,
                games: found.map(({ game }) => game),
                total: found.reduce((sum, { counts }) => sum + (counts[id] ?? 0), 0),
                lessonId: PATTERN_LESSONS[id] ?? null,
              },
            ];
      })
      // O corriqueiro por ultimo: acontece em quase toda partida e esconderia o
      // resto. `sort` e estavel: o empate fica na prioridade de `INSIGHTS`.
      .sort(
        (a, b) =>
          Number(COMMON.has(a.id)) - Number(COMMON.has(b.id)) ||
          b.games.length - a.games.length ||
          b.total - a.total,
      )
      .slice(0, MAX_POINTS);

  const weaknesses = points('bad');
  return {
    games: window.length,
    missing,
    weaknesses,
    strengths: points('good'),
    advice: PATTERNS[weaknesses[0]?.id ?? '']?.challenge ?? null,
  };
}
