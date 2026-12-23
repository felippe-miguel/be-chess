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
 * `alternativeDropCp` (ver `candidates.ts`); `Brilliant` depende de material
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
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'missed-win'
  | 'forced';

/**
 * Limiares de Centipawn Loss, em centipeoes. Cada campo e o **teto** da
 * categoria: um lance com CPL ate `excellentCpl` e `excellent`, e assim por
 * diante. Acima de `mistakeCpl` o lance e `blunder`.
 */
export interface ClassificationThresholds {
  readonly excellentCpl: number;
  readonly goodCpl: number;
  readonly inaccuracyCpl: number;
  readonly mistakeCpl: number;
  /**
   * A partir de quantos centipeoes a posicao conta como **ganha**. Usado para
   * detectar `missed-win`: quem estava acima disso e caiu abaixo nao cometeu
   * um erro qualquer, jogou fora a partida.
   */
  readonly decisiveCp: number;
  /**
   * Distancia minima, em centipeoes, entre o melhor lance e o segundo melhor
   * para a posicao contar como **decisiva** — so uma linha serve. Usado para
   * `great`.
   */
  readonly greatGapCp: number;
  /**
   * Material minimo entregue, em centipeoes, para o lance contar como
   * **sacrificio**. Usado para `brilliant`. Acima de um peao: entregar um peao
   * e lance de todo dia, entregar uma peca nao.
   */
  readonly sacrificeCp: number;
}

/**
 * Ponto de partida, na faixa usada pelos sites de review. Nao foi calibrado
 * contra partidas deste projeto — e exatamente por isso que e parametro.
 */
export const DEFAULT_THRESHOLDS: ClassificationThresholds = {
  excellentCpl: 20,
  goodCpl: 50,
  inaccuracyCpl: 100,
  mistakeCpl: 250,
  decisiveCp: 500,
  greatGapCp: 100,
  sacrificeCp: 150,
};

/** O que a classificacao precisa saber sobre um lance. */
export interface ClassificationInput {
  /** Perda em centipeoes, ja na perspectiva de quem jogou. */
  readonly cpl: number;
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
   * melhor, em centipeoes e na perspectiva de quem jogou (saida de
   * `alternativeDropCp`). `null` quando a engine nao devolveu segunda linha —
   * posicao terminal, lance unico, ou analise sem MultiPV.
   */
  readonly alternativeDropCp: number | null;
  /**
   * Material que quem jogou entregou, em centipeoes, ja contando a melhor
   * resposta do adversario (saida de `sacrificedCp`). `null` quando nao da
   * para medir.
   */
  readonly sacrificedCp: number | null;
}

/**
 * Classifica um lance.
 *
 * A ordem das regras e a propria definicao das categorias: `forced` ignora o
 * CPL porque nao havia escolha; `book` ignora o CPL porque a teoria e
 * resultado de decadas de analise humana e nao do que a engine acha em
 * profundidade 12, e um lance de livro com CPL de 80 continua sendo teoria;
 * `best` vem da engine, nao de um limiar; e `missed-win` so entra na frente de
 * `mistake`/`blunder`, nunca de um lance que manteve a vitoria.
 *
 * `book` vem **depois** de `forced` e **antes** de `best`: resposta unica nao
 * e merito nem de quem a encontrou na teoria, e saber que o lance e teoria diz
 * mais ao jogador que saber que a engine concordou com ele.
 *
 * `great` e um `best` qualificado — so entra quando o lance era o melhor
 * **e** nao havia segundo lance a altura. Por isso fica logo na frente de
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
  // que nao havia outra.
  if (input.playedBest) {
    const drop = input.alternativeDropCp;
    if (drop !== null && drop >= thresholds.greatGapCp) {
      return 'great';
    }
    return 'best';
  }

  const byLoss = classifyByCpl(input.cpl, thresholds);

  // Chance perdida: a partida estava ganha e deixou de estar. So faz sentido
  // onde ja havia erro relevante — cair de +520 para +480 e ruido, nao uma
  // vitoria jogada fora.
  if (
    (byLoss === 'mistake' || byLoss === 'blunder') &&
    isWinning(input.cpBefore, input.color, thresholds) &&
    !isWinning(input.cpAfter, input.color, thresholds)
  ) {
    return 'missed-win';
  }

  return byLoss;
}

/**
 * Sacrificio sao: as quatro condicoes juntas.
 *
 * 1. **Entregou material de verdade** — mais que um peao, depois da melhor
 *    resposta do adversario.
 * 2. **O lance continua sendo dos bons** — CPL dentro de `excellentCpl`. Sem
 *    isso, toda peca pendurada por descuido viraria brilhante.
 * 3. **A posicao se sustenta depois** — pelo menos equilibrio para quem jogou.
 *    Sacrificio em posicao perdida e desespero, nao brilho; e a engine, que ja
 *    viu a compensacao, diria se ela existisse.
 * 4. **A partida ainda nao estava ganha** — com a vitoria no bolso, entregar
 *    material e so simplificacao. E o mesmo `decisiveCp` do `missed-win`.
 */
function isBrilliant(
  input: ClassificationInput,
  thresholds: ClassificationThresholds,
): boolean {
  const sacrificed = input.sacrificedCp;
  if (sacrificed === null || sacrificed < thresholds.sacrificeCp) {
    return false;
  }
  if (input.cpl > thresholds.excellentCpl) {
    return false;
  }
  const fromMoverAfter = input.color === 'w' ? input.cpAfter : -input.cpAfter;
  if (fromMoverAfter < 0) {
    return false;
  }
  return !isWinning(input.cpBefore, input.color, thresholds);
}

/** A categoria que o CPL sozinho determina. */
function classifyByCpl(
  cpl: number,
  thresholds: ClassificationThresholds,
): MoveClassification {
  if (cpl <= thresholds.excellentCpl) {
    return 'excellent';
  }
  if (cpl <= thresholds.goodCpl) {
    return 'good';
  }
  if (cpl <= thresholds.inaccuracyCpl) {
    return 'inaccuracy';
  }
  if (cpl <= thresholds.mistakeCpl) {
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
 * Precisao de um lance, de 0 a 100: quanto da chance de vitoria quem jogou
 * conservou. Lance que melhora a propria posicao vale 100, nao mais que isso.
 */
export function moveAccuracy(cpBefore: number, cpAfter: number, color: Color): number {
  const before = winPercentFromCp(color === 'w' ? cpBefore : -cpBefore);
  const after = winPercentFromCp(color === 'w' ? cpAfter : -cpAfter);
  const drop = Math.max(0, before - after);
  const accuracy = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.min(100, Math.max(0, accuracy));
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
  great: { phrase: 'é decisivo', label: 'Lance decisivo', symbol: '!', isMistake: false },
  best: { phrase: 'é o melhor', label: 'Melhor lance', symbol: '★', isMistake: false },
  book: { phrase: 'é teoria', label: 'Teoria', symbol: '≡', isMistake: false },
  excellent: {
    phrase: 'é excelente',
    label: 'Excelente',
    symbol: '👍',
    isMistake: false,
  },
  good: { phrase: 'é bom', label: 'Bom', symbol: '✓', isMistake: false },
  forced: { phrase: 'é forçado', label: 'Forcado', symbol: '□', isMistake: false },
  inaccuracy: {
    phrase: 'é uma imprecisão',
    label: 'Imprecisao',
    symbol: '?!',
    isMistake: true,
  },
  mistake: { phrase: 'é um erro', label: 'Erro', symbol: '?', isMistake: true },
  'missed-win': {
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
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'missed-win',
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
