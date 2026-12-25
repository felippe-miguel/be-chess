/**
 * Partida online fora do React (ADR-008): conciliacao entre o que o servidor
 * manda e o lance meu ainda em voo, e as regras de quando oferecer cada acao.
 */
import type { GameDto, GameWithMoves, MoveDto, PlayerColor } from '../../services/api.js';

export interface PendingMove {
  uci: string;
  ply: number;
}

export interface OnlineState extends GameWithMoves {
  /** Lance ja no tabuleiro e ainda sem confirmacao. */
  pending: PendingMove | null;
}

/** Os lances que o tabuleiro deve mostrar. */
export function boardUcis(state: OnlineState): string[] {
  const ucis = state.moves.map((move) => move.uci);
  return state.pending === null ? ucis : [...ucis, state.pending.uci];
}

export function sameUcis(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((uci, index) => uci === b[index]);
}

function isOver(game: GameDto): boolean {
  return game.status === 'finished' || game.status === 'abandoned';
}

function isPrefix(shorter: readonly MoveDto[], longer: readonly MoveDto[]): boolean {
  return shorter.every((move, index) => move.uci === longer[index]?.uci);
}

/** Junta um snapshot ao estado. Devolve o proprio `state` quando ele e velho. */
export function reconcile(
  state: OnlineState | null,
  incoming: GameWithMoves,
): OnlineState {
  const next: OnlineState = {
    game: incoming.game,
    moves: incoming.moves,
    serverNow: incoming.serverNow,
    pending: null,
  };
  if (state === null || state.game.id !== incoming.game.id) {
    return next;
  }
  if (Date.parse(incoming.serverNow) < Date.parse(state.serverNow)) {
    return state;
  }
  const prefix = isPrefix(incoming.moves, state.moves);
  // Partida online nao desfaz lance nem volta de um fim: isso e leitura velha.
  if (prefix && incoming.moves.length < state.moves.length) {
    return state;
  }
  if (isOver(state.game) && !isOver(incoming.game)) {
    return state;
  }
  const { pending } = state;
  const stillInFlight =
    pending !== null &&
    !isOver(incoming.game) &&
    incoming.moves.length === pending.ply - 1 &&
    prefix;
  return stillInFlight ? { ...next, pending } : next;
}

/** Aplica a resposta do `POST` do meu lance. */
export function confirmMove(
  state: OnlineState,
  response: { move: MoveDto; game: GameDto; serverNow: string },
): OnlineState {
  const { move, game, serverNow } = response;
  // O evento ao vivo pode ter chegado antes da resposta.
  if (state.moves.length !== move.ply - 1) {
    return state;
  }
  const stale = Date.parse(serverNow) < Date.parse(state.serverNow);
  return {
    game: stale ? state.game : game,
    serverNow: stale ? state.serverNow : serverNow,
    moves: [...state.moves, move],
    pending: null,
  };
}

/** Espera antes de reabrir o canal de eventos que o navegador desistiu de reabrir. */
export function retryDelayMs(attempt: number): number {
  return Math.min(30_000, 2_000 * 2 ** attempt);
}

export const ABANDONMENT_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

export function canClaimAbandonment(
  game: GameDto,
  turn: PlayerColor,
  serverNow: string,
): boolean {
  return (
    game.opponentType === 'online' &&
    game.status === 'in_progress' &&
    game.timeControl === null &&
    game.playerColor !== null &&
    turn !== game.playerColor &&
    Date.parse(serverNow) - Date.parse(game.updatedAt) >= ABANDONMENT_AFTER_MS
  );
}

export type RematchState = 'requested-by-me' | 'requested-by-them' | 'started' | 'over';

/** `rematch` e `null` quando ainda nao posso ver a partida nova: o outro pediu. */
export function rematchState(
  rematch: Pick<GameDto, 'status' | 'playerId'> | null,
  myId: string,
): RematchState {
  if (rematch === null) {
    return 'requested-by-them';
  }
  if (rematch.status === 'waiting') {
    return rematch.playerId === myId ? 'requested-by-me' : 'requested-by-them';
  }
  return rematch.status === 'in_progress' ? 'started' : 'over';
}

/** Partida online que ainda nao terminou so se joga (e se ve) na tela propria. */
export function opensInOnlineView(
  game: Pick<GameDto, 'opponentType' | 'status'>,
): boolean {
  return game.opponentType === 'online' && game.status !== 'finished';
}

export function opponentName(
  game: Pick<GameDto, 'playerColor' | 'whitePlayer' | 'blackPlayer'>,
): string | null {
  const opponent = game.playerColor === 'b' ? game.whitePlayer : game.blackPlayer;
  return opponent?.name ?? null;
}

export function inviteUrl(origin: string, code: string): string {
  return `${origin}/#/convite/${encodeURIComponent(code)}`;
}
