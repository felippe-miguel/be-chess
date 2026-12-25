/** Fim de partida em portugues (puro, ADR-008). */
import type { GameDto, GameEndReasonDto, GameOutcomeDto } from '../../services/api.js';
import { describeTimeout } from './clockDisplay.js';

/** Fins que o tabuleiro nao enxerga sozinho: o servidor (ou o PGN) e quem diz. */
export function endedOffBoard(
  game: Pick<GameDto, 'status' | 'resultReason'> | null,
): boolean {
  if (game === null || game.status !== 'finished') {
    return false;
  }
  const reason = game.resultReason;
  return (
    reason === null ||
    reason === 'timeout' ||
    reason === 'resignation' ||
    reason === 'agreement' ||
    reason === 'abandonment'
  );
}

export function describeEnd(
  result: GameOutcomeDto | null,
  reason: GameEndReasonDto | null,
): string {
  if (result === null) {
    return 'Partida encerrada.';
  }
  const winner = result === '1-0' ? 'brancas' : 'pretas';
  const loser = result === '1-0' ? 'pretas' : 'brancas';
  const isDraw = result === '1/2-1/2';
  switch (reason) {
    case 'checkmate':
      return `Xeque-mate! As ${winner} venceram.`;
    case 'stalemate':
      return 'Empate por afogamento.';
    case 'insufficient_material':
      return 'Empate por material insuficiente.';
    case 'threefold_repetition':
      return 'Empate por repeticao tripla.';
    case 'fifty_move_rule':
      return 'Empate pela regra dos 50 movimentos.';
    case 'agreement':
      return 'Empate por acordo.';
    case 'timeout':
      return isDraw
        ? 'Tempo esgotado! Empate: falta material para dar mate.'
        : describeTimeout(result === '1-0' ? 'b' : 'w');
    case 'resignation':
      return `As ${loser} desistiram. Vitoria das ${winner}.`;
    case 'abandonment':
      return `Partida abandonada. Vitoria das ${winner}.`;
    case null:
      return isDraw ? 'Empate.' : `Vitória das ${winner}.`;
  }
}
