/**
 * Texto derivado para a tela de historico de partidas: oponente, resultado
 * e data/hora. Sem import de React ou DOM — testavel em Node puro (ADR-008).
 *
 * `describeResult` nao reaproveita `describeOutcome` de
 * `../game/moveResolution.ts`: aquela funcao deriva o vencedor do xeque-mate
 * a partir de `snapshot.turn` (de quem e a vez *apos* o mate), que o
 * `GameDto` da API nao carrega. Aqui o vencedor vem direto do campo
 * `result` (`GameOutcome`), que a API ja persiste — mais direto do que
 * reconstruir uma snapshot so para reusar a logica. O vocabulario dos
 * quatro motivos de empate e o mesmo das duas funcoes, por coincidirem nos
 * cinco `GameOverReason`.
 */
import { findLevel } from '@chesslab/chess-engine';

import type { GameDto } from '../../services/api.js';

/** "Hot-seat" ou "Computador — <rotulo do ladder>", com fallback por Elo. */
export function describeOpponent(game: GameDto): string {
  if (game.opponentType === 'human') {
    return 'Hot-seat';
  }
  if (game.engine === null) {
    return 'Computador';
  }
  const level = findLevel(game.engine.level);
  if (level !== undefined) {
    return `Computador — ${level.label}`;
  }
  if (game.engine.elo !== null) {
    return `Computador — ~${game.engine.elo} Elo`;
  }
  return 'Computador';
}

/** Texto em portugues do desfecho da partida, cobrindo os 5 `GameOverReason`. */
export function describeResult(game: GameDto): string {
  if (game.status === 'in_progress') {
    return 'Em andamento';
  }
  if (game.status === 'abandoned') {
    return 'Abandonada';
  }
  if (game.result === null || game.resultReason === null) {
    return 'Finalizada';
  }
  if (game.resultReason === 'checkmate') {
    const winner = game.result === '1-0' ? 'brancas' : 'pretas';
    return `Vitória das ${winner} (xeque-mate)`;
  }
  // `GameDto.resultReason` e tipado como `string` (espelha o JSON da API,
  // ver `services/api.ts`), nao o literal `GameOverReason` de `chess-core` —
  // por isso o `default` abaixo e um fallback defensivo, nao uma checagem
  // de exaustividade em tipo.
  switch (game.resultReason) {
    case 'stalemate':
      return 'Empate (afogamento)';
    case 'insufficient_material':
      return 'Empate (material insuficiente)';
    case 'threefold_repetition':
      return 'Empate (repetição tripla)';
    case 'fifty_move_rule':
      return 'Empate (regra dos 50 movimentos)';
    default:
      return 'Finalizada';
  }
}

/**
 * Remove a partida de id `id` da lista carregada, sem recarregar do
 * servidor — usada apos um `DELETE /games/:id` bem-sucedido na tela de
 * historico. Lista nova; nao muta `games`.
 */
export function removeGameRow(games: GameDto[], id: string): GameDto[] {
  return games.filter((game) => game.id !== id);
}

/** Data e hora em pt-BR a partir de um ISO 8601. Entrada invalida devolve `''`. */
export function formatPlayedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}
