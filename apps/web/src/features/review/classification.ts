/**
 * Classificacao da qualidade de cada lance e precisao da partida.
 *
 * Puro e testavel em Node (ADR-008): recebe avaliacoes ja normalizadas para a
 * convencao das brancas (ADR-005) e devolve rotulos. Nao conhece React,
 * engine nem HTTP.
 *
 * Os limiares sao parametro, nunca constante hardcoded no meio da logica
 * (`review.md` §2.5): calibrar "o que e um erro grave" e trabalho de olhar
 * partida real, e isso vai mudar.
 *
 * `Great` depende da segunda linha da engine (MultiPV), que chega pronta em
 * `alternativeWinDrop` (ver `candidates.ts`); `Brilliant` depende de material
 * entregue, que vem de `sacrifice.ts`. Nos dois casos a conta acontece fora
 * daqui: este modulo recebe numeros e devolve rotulos.
 */
import type { Color } from '@chesslab/chess-core';

import { clampCp } from './evaluation.js';

/**
 * Rotulo de um lance. A ordem desta uniao e do melhor para o pior, e
 * `CLASSIFICATION_ORDER` a reproduz para a UI.
 */
export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'book'
  | 'excellent'
  | 'good'
  | 'tricky'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'miss'
  | 'forced';

/**
 * Limiares de **chance de vitoria perdida**, em pontos percentuais (0 a 100).
 * Cada campo e o teto da categoria: um lance que perdeu ate `excellentDrop` e
 * `excellent`, e assim por diante. Acima de `mistakeDrop` o lance e `blunder`.
 *
 * Nao e centipeao porque centipeao nao e linear: com a partida em -700, perder
 * 60 cp muda 1% do resultado, e medir em cp chamava isso de imprecisao
 * (ADR-033).
 */
export interface ClassificationThresholds {
  readonly excellentDrop: number;
  readonly goodDrop: number;
  readonly inaccuracyDrop: number;
  readonly mistakeDrop: number;
  /**
   * A partir de quantos centipeoes a posicao conta como **ganha**. Usado para
   * detectar `miss`: erro grave de quem estava acima disso nao e um erro
   * qualquer, e a partida jogada fora.
   */
  readonly decisiveCp: number;
  /**
   * Distancia minima, em chance de vitoria, entre o melhor lance e o segundo
   * melhor para a posicao contar como **decisiva** — so uma linha serve. Usado
   * para `great`.
   */
  readonly greatGapDrop: number;
  /**
   * Material minimo entregue, em centipeoes, para o lance contar como
   * **sacrificio**. Usado para `brilliant`. Acima de um peao: entregar um peao
   * e lance de todo dia, entregar uma peca nao.
   */
  readonly sacrificeCp: number;
}

/**
 * Os quatro cortes de perda sao os que o chess.com publica para o modelo de
 * pontos esperados (0.02 / 0.05 / 0.10 / 0.20), conferidos lance a lance contra
 * uma partida revisada la. `greatGapDrop` saiu dessa mesma partida (ADR-033).
 */
export const DEFAULT_THRESHOLDS: ClassificationThresholds = {
  excellentDrop: 2,
  goodDrop: 5,
  inaccuracyDrop: 10,
  mistakeDrop: 20,
  decisiveCp: 500,
  greatGapDrop: 5,
  sacrificeCp: 150,
};

/** O que a classificacao precisa saber sobre um lance. */
export interface ClassificationInput {
  /** `true` quando o lance jogado foi o que a engine apontou. */
  readonly playedBest: boolean;
  /** Avaliacao antes e depois do lance, convencao das brancas. */
  readonly cpBefore: number;
  readonly cpAfter: number;
  /** Quem jogou — necessario para ler as avaliacoes na perspectiva certa. */
  readonly color: Color;
  /**
   * `true` quando a posicao anterior tinha um unico lance legal. Nao ha
   * merito nem culpa em jogar o unico lance disponivel.
   */
  readonly isOnlyLegalMove: boolean;
  /**
   * `true` quando o lance levou a uma posicao da teoria de abertura e a
   * partida ainda nao tinha saido dela (ver `openingsByPly`).
   */
  readonly isBook: boolean;
  /**
   * Quanto o segundo melhor lance da posicao anterior perdia em relacao ao
   * melhor, em chance de vitoria de quem jogou (saida de
   * `alternativeWinDrop`). `null` quando a engine nao devolveu segunda linha —
   * posicao terminal, lance unico, ou analise sem MultiPV.
   */
  readonly alternativeWinDrop: number | null;
  /**
   * Material de peca que o lance deixou para o adversario tomar, em
   * centipeoes (saida de `offeredCp`).
   */
  readonly sacrificedCp: number;
  /**
   * Avaliacao antes do lance do adversario, convencao das brancas. `null` no
   * primeiro lance: nao ha erro dele a aproveitar.
   */
  readonly cpPrevious: number | null;
  /**
   * `true` quando o lance cria uma ameaca que o melhor nao cria e so uma
   * resposta do adversario serve.
   */
  readonly isTrap: boolean;
}

/**
 * Classifica um lance.
 *
 * A ordem das regras e a propria definicao das categorias: `forced` ignora a
 * perda porque nao havia escolha; `book` ignora a perda porque a teoria e
 * resultado de decadas de analise humana e nao do que a engine acha em
 * profundidade 12, e um lance de livro que perde 80 cp continua sendo teoria;
 * `best` vem da engine, nao de um limiar; e `miss` so entra no lugar de
 * `blunder`, nunca de um lance que manteve a vitoria.
 *
 * `book` vem **depois** de `forced` e **antes** de `best`: resposta unica nao
 * e merito nem de quem a encontrou na teoria, e saber que o lance e teoria diz
 * mais ao jogador que saber que a engine concordou com ele.
 *
 * `great` e um `best` qualificado — so entra quando o lance era o melhor
 * **e** nao havia segundo lance a altura **e** a posicao ficou de pe. Por isso fica logo na frente de
 * `best`, e atras de `book`: achar na teoria o unico lance da posicao e merito
 * da teoria.
 */
export function classifyMove(
  input: ClassificationInput,
  thresholds: ClassificationThresholds = DEFAULT_THRESHOLDS,
): MoveClassification {
  if (input.isOnlyLegalMove) {
    return 'forced';
  }
  if (input.isBook) {
    return 'book';
  }
  // Brilhante: entregou material e a posicao continuou de pe. Vem antes de
  // `great` e de `best` porque e o rotulo mais especifico dos tres — todo
  // brilhante e tambem um lance muito bom, e o contrario nao vale.
  if (isBrilliant(input, thresholds)) {
    return 'brilliant';
  }

  // Lance decisivo: havia uma saida so, e ela foi encontrada. A medida nao e o
  // que foi jogado contra o resto — e a distancia entre as duas melhores
  // linhas da engine. `playedBest` diz que o jogador achou a linha; o gap diz
  // que nao havia outra. Em posicao perdida nao ha o que decidir: a melhor
  // linha so perde mais devagar.
  if (input.playedBest) {
    const gap = input.alternativeWinDrop;
    if (gap !== null && gap >= thresholds.greatGapDrop && isStanding(input)) {
      return 'great';
    }
    return 'best';
  }

  const byLoss = classifyByWinDrop(
    winDrop(input.cpBefore, input.cpAfter, input.color),
    thresholds,
  );

  if ((byLoss === 'good' || byLoss === 'inaccuracy') && input.isTrap) {
    return 'tricky';
  }
  if (isMiss(input, byLoss, thresholds)) {
    return 'miss';
  }

  return byLoss;
}

/**
 * Oportunidade perdida, em dois casos: jogar fora uma posicao ganha sem chegar a
 * ficar pior, ou devolver o que o adversario acabou de dar com um erro. Caindo
 * abaixo do que havia antes, ja e erro proprio.
 */
function isMiss(
  input: ClassificationInput,
  byLoss: MoveClassification,
  thresholds: ClassificationThresholds,
): boolean {
  const { cpPrevious, cpBefore, cpAfter, color } = input;
  if (
    byLoss === 'blunder' &&
    isWinning(cpBefore, color, thresholds) &&
    isStanding(input)
  ) {
    return true;
  }
  if (cpPrevious === null) {
    return false;
  }
  const opponent: Color = color === 'w' ? 'b' : 'w';
  return (
    winDrop(cpPrevious, cpBefore, opponent) > thresholds.inaccuracyDrop &&
    winDrop(cpBefore, cpAfter, color) > thresholds.inaccuracyDrop &&
    winDrop(cpPrevious, cpAfter, color) <= thresholds.goodDrop
  );
}

/**
 * Sacrificio sao: as quatro condicoes juntas.
 *
 * 1. **Entregou material de verdade** — mais que um peao, depois da melhor
 *    resposta do adversario.
 * 2. **O lance continua sendo dos bons** — perda dentro de `excellentDrop`. Sem
 *    isso, toda peca pendurada por descuido viraria brilhante.
 * 3. **A posicao se sustenta depois** — pelo menos equilibrio para quem jogou.
 *    Sacrificio em posicao perdida e desespero, nao brilho; e a engine, que ja
 *    viu a compensacao, diria se ela existisse.
 * 4. **A partida ainda nao estava ganha** — com a vitoria no bolso, entregar
 *    material e so simplificacao. E o mesmo `decisiveCp` do `miss`.
 */
function isBrilliant(
  input: ClassificationInput,
  thresholds: ClassificationThresholds,
): boolean {
  const sacrificed = input.sacrificedCp;
  if (sacrificed < thresholds.sacrificeCp) {
    return false;
  }
  if (winDrop(input.cpBefore, input.cpAfter, input.color) > thresholds.excellentDrop) {
    return false;
  }
  return isStanding(input) && !isWinning(input.cpBefore, input.color, thresholds);
}

/** `true` se quem jogou ficou pelo menos em equilibrio depois do lance. */
function isStanding(input: ClassificationInput): boolean {
  return (input.color === 'w' ? input.cpAfter : -input.cpAfter) >= 0;
}

/** A categoria que a perda sozinha determina. */
function classifyByWinDrop(
  drop: number,
  thresholds: ClassificationThresholds,
): MoveClassification {
  if (drop <= thresholds.excellentDrop) {
    return 'excellent';
  }
  if (drop <= thresholds.goodDrop) {
    return 'good';
  }
  if (drop <= thresholds.inaccuracyDrop) {
    return 'inaccuracy';
  }
  if (drop <= thresholds.mistakeDrop) {
    return 'mistake';
  }
  return 'blunder';
}

/** `true` se `cpWhitePov` representa posicao ganha para `color`. */
function isWinning(
  cpWhitePov: number,
  color: Color,
  thresholds: ClassificationThresholds,
): boolean {
  const fromMover = color === 'w' ? cpWhitePov : -cpWhitePov;
  return fromMover >= thresholds.decisiveCp;
}

/* -------------------------------------------------------------------------
 * Precisao
 * ---------------------------------------------------------------------- */

/**
 * Chance de vitoria, de 0 a 100, embutida numa avaliacao em centipeoes.
 *
 * A curva e a do Lichess. O que ela resolve e que centipeao nao e linear:
 * perder 100 cp em posicao equilibrada muda muito a partida, e perder os
 * mesmos 100 cp quando ja se esta com +900 nao muda quase nada. Medir
 * precisao direto no CPL faria uma partida ganha de ponta a ponta parecer
 * cheia de erros.
 */
export function winPercentFromCp(cpWhitePov: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clampCp(cpWhitePov))) - 1);
}

/**
 * Chance de vitoria que `color` perde quando a avaliacao vai de uma para a
 * outra, em pontos percentuais. Piso em 0, pelo mesmo motivo de `centipawnLoss`.
 */
export function winDrop(
  cpBeforeWhitePov: number,
  cpAfterWhitePov: number,
  color: Color,
): number {
  const before = winPercentFromCp(cpBeforeWhitePov);
  const after = winPercentFromCp(cpAfterWhitePov);
  return Math.max(0, color === 'w' ? before - after : after - before);
}

/**
 * Precisao de um lance, de 0 a 100: quanto da chance de vitoria quem jogou
 * conservou. Lance que melhora a propria posicao vale 100, nao mais que isso.
 */
export function moveAccuracy(cpBefore: number, cpAfter: number, color: Color): number {
  const drop = winDrop(cpBefore, cpAfter, color);
  const accuracy = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.min(100, Math.max(0, accuracy));
}

/** O que `gameAccuracy` le de cada lance. `MoveReview` ja tem esta forma. */
export interface AccuracyMove {
  readonly color: Color;
  readonly cpBefore: number;
  readonly cpAfter: number;
  readonly accuracy: number;
}

/**
 * Precisao da partida de um lado, de 0 a 100. Recebe os lances dos **dois**
 * lados, em ordem: a volatilidade e da partida, nao de um jogador.
 *
 * A formula e a do Lichess: media entre a media ponderada pela volatilidade e a
 * media harmonica. A aritmetica simples dilui o erro — numa partida longa, 40
 * lances faceis em posicao decidida escondem os 3 que a perderam. A ponderada
 * da peso ao trecho em que a avaliacao oscilava; a harmonica puxa para baixo
 * quem teve lance muito ruim (ADR-033).
 */
export function gameAccuracy(moves: readonly AccuracyMove[], color: Color): number {
  const first = moves[0];
  if (first === undefined) {
    return 0;
  }
  const wins = [first.cpBefore, ...moves.map((move) => move.cpAfter)].map(
    winPercentFromCp,
  );
  const size = Math.min(8, Math.max(2, Math.floor(moves.length / 10)));

  let count = 0;
  let weightSum = 0;
  let weightedSum = 0;
  let inverseSum = 0;
  moves.forEach((move, index) => {
    if (move.color !== color) {
      return;
    }
    // Janela que termina na posicao depois do lance; os primeiros lances, sem
    // passado suficiente, usam a janela inicial da partida.
    const start = Math.max(0, index + 2 - size);
    const volatility = standardDeviation(wins.slice(start, start + size));
    const weight = Math.min(12, Math.max(0.5, volatility));
    count += 1;
    weightSum += weight;
    weightedSum += weight * move.accuracy;
    // Piso em 1: um lance de precisao zero zeraria a partida inteira.
    inverseSum += 1 / Math.max(1, move.accuracy);
  });
  return count === 0 ? 0 : (weightedSum / weightSum + count / inverseSum) / 2;
}

function standardDeviation(values: readonly number[]): number {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/* -------------------------------------------------------------------------
 * Apresentacao
 * ---------------------------------------------------------------------- */

/** Como cada categoria aparece na tela. */
export interface ClassificationDisplay {
  /** Rotulo em portugues. */
  readonly label: string;
  /** Predicado para depois do lance: "e6 **é um erro**". */
  readonly phrase: string;
  /**
   * Glifo do selo. `book` e `excellent` nao usam este campo na tela — elas tem
   * desenho proprio em `ClassificationIcon.tsx`, porque livro e joinha nao
   * existem como caractere que possa ser pintado de branco. O glifo delas fica
   * aqui mesmo assim, como texto de reserva.
   */
  readonly symbol: string;
  /** `true` para as categorias que indicam problema — a UI as destaca. */
  readonly isMistake: boolean;
}

/**
 * Rotulos e simbolos. Fica aqui, e nao no componente, porque e dado e nao
 * markup: os testes conferem que toda categoria tem apresentacao.
 */
export const CLASSIFICATION_DISPLAY: Readonly<
  Record<MoveClassification, ClassificationDisplay>
> = {
  brilliant: { phrase: 'é brilhante', label: 'Brilhante', symbol: '‼', isMistake: false },
  great: {
    phrase: 'é um ótimo lance',
    label: 'Ótimo lance',
    symbol: '!',
    isMistake: false,
  },
  best: { phrase: 'é o melhor', label: 'Melhor lance', symbol: '★', isMistake: false },
  book: { phrase: 'é teoria', label: 'Teoria', symbol: '≡', isMistake: false },
  excellent: {
    phrase: 'é excelente',
    label: 'Excelente',
    symbol: '👍',
    isMistake: false,
  },
  good: { phrase: 'é bom', label: 'Bom', symbol: '✓', isMistake: false },
  tricky: { phrase: 'é astuto', label: 'Astuto', symbol: '!?', isMistake: false },
  forced: { phrase: 'é forçado', label: 'Forçado', symbol: '□', isMistake: false },
  inaccuracy: {
    phrase: 'é uma imprecisão',
    label: 'Imprecisão',
    symbol: '?!',
    isMistake: true,
  },
  mistake: { phrase: 'é um erro', label: 'Erro', symbol: '?', isMistake: true },
  miss: {
    phrase: 'é uma chance perdida',
    label: 'Chance perdida',
    symbol: '✕',
    isMistake: true,
  },
  blunder: {
    phrase: 'é um erro grave',
    label: 'Erro grave',
    symbol: '??',
    isMistake: true,
  },
};

/** Ordem de exibicao, do melhor para o pior. */
export const CLASSIFICATION_ORDER: readonly MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'tricky',
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

/** Quantos lances de cada categoria. Categoria ausente conta zero. */
export type ClassificationCounts = Readonly<Record<MoveClassification, number>>;

export function countClassifications(
  classifications: readonly MoveClassification[],
): ClassificationCounts {
  const counts = Object.fromEntries(
    CLASSIFICATION_ORDER.map((key) => [key, 0]),
  ) as Record<MoveClassification, number>;
  for (const classification of classifications) {
    counts[classification] += 1;
  }
  return counts;
}
