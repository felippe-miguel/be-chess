/**
 * Decisoes puras (ADR-008) do aviso de "sua vez": se a vez e minha, se uma
 * transicao de estado merece notificar e o texto do titulo da aba e da
 * notificacao. `useTurnAlert.ts` cuida do lado impuro (DOM, `Notification`).
 */
import { boardUcis, opponentName, type OnlineState } from './onlineSync.js';

export const TAB_TITLE_DEFAULT = 'BeChess';
export const TAB_TITLE_MY_TURN = 'Sua vez · BeChess';
export const NOTIFICATION_TITLE = 'Sua vez';

/** Minha vez: partida em andamento, sem lance em voo, e a paridade bate com minha cor. */
export function isMyTurn(state: OnlineState | null): boolean {
  if (state === null) {
    return false;
  }
  const { game, pending } = state;
  if (game.status !== 'in_progress' || pending !== null || game.playerColor === null) {
    return false;
  }
  const turn = boardUcis(state).length % 2 === 0 ? 'w' : 'b';
  return turn === game.playerColor;
}

/**
 * So notifica numa transicao real de "nao e minha vez" para "e minha vez",
 * e so quando ela veio de o adversario ter jogado (mais lances confirmados)
 * ou de um convite aceito — nunca da reversao de um lance meu que falhou
 * (pending volta a null sem mudar `moves.length`).
 */
export function shouldNotify(
  previous: OnlineState | null,
  current: OnlineState | null,
): boolean {
  if (previous === null || current === null || previous.game.id !== current.game.id) {
    return false;
  }
  if (isMyTurn(previous) || !isMyTurn(current)) {
    return false;
  }
  const inviteAccepted =
    previous.game.status === 'waiting' && current.game.status === 'in_progress';
  const opponentMoved = current.moves.length > previous.moves.length;
  return inviteAccepted || opponentMoved;
}

/** Corpo da notificacao: nomeia o adversario, distingue a primeira entrada de um lance. */
export function notificationBody(state: OnlineState): string {
  const opponent = opponentName(state.game) ?? 'Seu adversário';
  return state.moves.length === 0
    ? `${opponent} entrou na partida.`
    : `${opponent} jogou.`;
}

/** Uma `tag` por partida: a notificacao nova substitui a anterior, sem empilhar. */
export function notificationTag(gameId: string): string {
  return `bechess-turn-alert-${gameId}`;
}

export function tabTitle(state: OnlineState | null): string {
  return isMyTurn(state) ? TAB_TITLE_MY_TURN : TAB_TITLE_DEFAULT;
}
