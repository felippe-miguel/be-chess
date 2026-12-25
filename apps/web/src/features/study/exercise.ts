/**
 * O exercicio comum as licoes e ao treino com os proprios erros: uma posicao e
 * a sequencia a encontrar. Puro (ADR-008).
 */
import { chessRules, parseUci } from '@chesslab/chess-core';
import type { Fen, Uci } from '@chesslab/chess-core';

export interface Exercise {
  /** Chave do progresso no servidor. */
  readonly itemId: string;
  readonly fen: Fen;
  /** Lances jogados sozinhos antes da vez de quem resolve. */
  readonly setup: readonly Uci[];
  /** Alterna quem resolve e adversario, comecando por quem resolve. */
  readonly solution: readonly Uci[];
  /** Outros lances aceitos no lugar do primeiro. */
  readonly alternatives: readonly Uci[];
}

export type Verdict = 'wrong' | 'continue' | 'solved';

/**
 * Julga o lance de quem resolve no passo `step` (indice par da solucao).
 * `fenBefore` e a posicao em que ele foi jogado.
 */
export function judgeMove(
  exercise: Exercise,
  step: number,
  fenBefore: Fen,
  uci: Uci,
): Verdict {
  const move = parseUci(uci);
  const applied =
    move === null ? null : chessRules.createGame({ fen: fenBefore }).move(move);
  if (applied === null) {
    return 'wrong';
  }
  // Mate encerra a partida: vale mesmo que nao seja o da solucao.
  if (applied.isCheckmate) {
    return 'solved';
  }
  const accepted =
    uci === exercise.solution[step] ||
    (step === 0 && exercise.alternatives.includes(uci));
  if (!accepted) {
    return 'wrong';
  }
  return step + 1 >= exercise.solution.length ? 'solved' : 'continue';
}

/** De quem e a vez depois dos lances de preparo. */
export function solverColor(exercise: Exercise): 'w' | 'b' {
  const first = exercise.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  if (exercise.setup.length % 2 === 0) {
    return first;
  }
  return first === 'w' ? 'b' : 'w';
}

/** `true` se todos os lances sao legais em sequencia a partir da posicao. */
export function isPlayable(fen: Fen, moves: readonly Uci[]): boolean {
  if (!chessRules.isValidFen(fen)) {
    return false;
  }
  const game = chessRules.createGame({ fen });
  return moves.every((uci) => {
    const move = parseUci(uci);
    return move !== null && game.move(move) !== null;
  });
}
