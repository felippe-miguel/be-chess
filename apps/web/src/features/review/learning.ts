/** O que a partida ensina a um dos lados, a partir das etiquetas. Puro (ADR-008). */
import type { Color } from '@bechess/chess-core';

import { INSIGHTS, moveInsights } from './insights.js';
import type { MoveReview, PositionAnalysis } from './reviewModel.js';

export interface LearningPoint {
  readonly id: string;
  /** "Deixou peça sem defesa". */
  readonly text: string;
  /** Os lances em que aconteceu, em ordem. */
  readonly plies: readonly number[];
}

export interface LearningSummary {
  readonly strengths: readonly LearningPoint[];
  readonly weaknesses: readonly LearningPoint[];
  /** Sugestao para a proxima partida; `null` sem evidencia. */
  readonly challenge: string | null;
}

const MAX_POINTS = 3;

interface Pattern {
  /** Frase para uma ocorrencia e para varias. */
  readonly one: string;
  readonly many: string;
  /** Somando varias partidas, quando `many` so faz sentido dentro de uma. */
  readonly across?: string;
  /** Ocorrencias para concluir algo: 2 no que e corriqueiro, 1 no que e concreto. */
  readonly min?: number;
  /** So nas fraquezas. */
  readonly challenge?: string;
}

export const PATTERNS: Readonly<Record<string, Pattern>> = {
  checkmate: { one: 'Deu o xeque-mate', many: 'Deu o xeque-mate' },
  'mate-attack': { one: 'Armou um ataque de mate', many: 'Armou ataques de mate' },
  'allowed-mate': {
    one: 'Permitiu um mate',
    many: 'Permitiu mates',
    challenge: 'Antes de cada lance, veja quais xeques o adversário vai ter.',
  },
  'missed-mate': {
    one: 'Deixou um mate passar',
    many: 'Deixou mates passarem',
    challenge: 'Com o rei adversário exposto, calcule primeiro todos os xeques.',
  },
  sacrifice: { one: 'Fez um bom sacrifício', many: 'Fez bons sacrifícios' },
  'hanging-piece': {
    one: 'Deixou uma peça pendurada',
    many: 'Deixou peças penduradas',
    challenge: 'Antes de cada lance, confira se alguma peça sua está atacada.',
  },
  'allowed-fork': {
    one: 'Permitiu um garfo',
    many: 'Permitiu garfos',
    challenge: 'Antes de jogar, veja se o adversário consegue atacar duas peças suas.',
  },
  'allowed-tactic': {
    one: 'Caiu em uma tática',
    many: 'Caiu em táticas',
    challenge: 'Observe as peças suas que estão alinhadas com o rei ou a dama.',
  },
  'lost-material': {
    one: 'Perdeu material',
    many: 'Perdeu material em mais de um lance',
    across: 'Perdeu material',
    challenge: 'Antes de uma troca, conte os atacantes e os defensores da casa.',
  },
  fork: { one: 'Encontrou um garfo', many: 'Encontrou garfos' },
  tactic: { one: 'Usou uma tática', many: 'Usou táticas' },
  'won-material': {
    one: 'Aproveitou a chance de ganhar material',
    many: 'Aproveitou as chances de ganhar material',
  },
  promotion: { one: 'Promoveu um peão', many: 'Promoveu peões' },
  'ignored-threat': {
    one: 'Deixou uma ameaça sem resposta',
    many: 'Deixou ameaças sem resposta',
    challenge: 'Depois de cada lance do adversário, pergunte o que ele está atacando.',
  },
  'missed-chance': {
    one: 'Deixou passar uma chance de ganhar material',
    many: 'Deixou passar chances de ganhar material',
    challenge: 'Antes de um lance calmo, olhe todas as capturas possíveis.',
  },
  defended: { one: 'Salvou uma peça atacada', many: 'Cuidou das peças atacadas' },
  developed: { one: 'Desenvolveu uma peça', many: 'Desenvolveu bem as peças', min: 2 },
  castled: { one: 'Protegeu o rei com o roque', many: 'Protegeu o rei com o roque' },
  center: { one: 'Disputou o centro', many: 'Disputou o centro', min: 2 },
  'passed-pawn': {
    one: 'Usou um peão passado',
    many: 'Soube usar os peões passados',
    min: 2,
  },
  'active-piece': { one: 'Ativou uma peça', many: 'Deixou as peças ativas', min: 2 },
  'weak-pawns': {
    one: 'Enfraqueceu os peões',
    many: 'Enfraqueceu os peões',
    min: 2,
    challenge: 'Antes de capturar ou avançar um peão, veja como ficam os vizinhos.',
  },
  'exposed-king': {
    one: 'Deixou o rei mais exposto',
    many: 'Deixou o rei exposto em mais de um lance',
    across: 'Deixou o rei exposto',
    challenge: 'Faça o roque cedo e só mova os peões à frente do rei com um motivo.',
  },
  'early-queen': {
    one: 'Moveu a dama cedo',
    many: 'Moveu a dama cedo',
    min: 2,
    challenge: 'Desenvolva cavalos e bispos antes de sair com a dama.',
  },
  'same-piece': {
    one: 'Repetiu a mesma peça na abertura',
    many: 'Repetiu peças na abertura',
    min: 2,
    challenge: 'Na abertura, mova uma peça nova a cada lance sempre que puder.',
  },
};

export function learningSummary(
  reviews: readonly MoveReview[],
  analyses: readonly PositionAnalysis[],
  color: Color,
): LearningSummary {
  const pliesById = new Map<string, number[]>();
  for (const review of [...reviews].sort((a, b) => a.ply - b.ply)) {
    if (review.color !== color) {
      continue;
    }
    for (const { id } of moveInsights(review, analyses)) {
      pliesById.set(id, [...(pliesById.get(id) ?? []), review.ply]);
    }
  }

  const priority = Object.keys(INSIGHTS);
  const points = (tone: 'good' | 'bad'): readonly LearningPoint[] =>
    [...pliesById]
      .flatMap(([id, plies]) => {
        const pattern = PATTERNS[id];
        const min = pattern?.min ?? 1;
        return pattern === undefined || INSIGHTS[id]?.tone !== tone || plies.length < min
          ? []
          : [{ id, plies, min, text: plies.length > 1 ? pattern.many : pattern.one }];
      })
      // O concreto vem antes do corriqueiro; depois a frequencia e a prioridade.
      .sort(
        (a, b) =>
          a.min - b.min ||
          b.plies.length - a.plies.length ||
          priority.indexOf(a.id) - priority.indexOf(b.id),
      )
      .slice(0, MAX_POINTS)
      .map(({ id, text, plies }) => ({ id, text, plies }));

  const weaknesses = points('bad');
  return {
    strengths: points('good'),
    weaknesses,
    challenge: PATTERNS[weaknesses[0]?.id ?? '']?.challenge ?? null,
  };
}
