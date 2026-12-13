/**
 * Logica pura de resolucao de movimentos e derivacao de estado da UI.
 *
 * Este modulo nao importa React nem nada do DOM: deve ser testavel em Node
 * puro. Toda a parte "dificil" de traduzir dados do chess-core para algo que
 * a interface consiga exibir mora aqui, longe de hooks e componentes.
 */
import { chessRules } from '@chesslab/chess-core';
import type {
  AppliedMove,
  Fen,
  GameStateSnapshot,
  LegalMove,
  Square,
} from '@chesslab/chess-core';

/** Movimentos legais que vao exatamente de `from` para `to`. */
function matchingMoves(legalMoves: LegalMove[], from: Square, to: Square): LegalMove[] {
  return legalMoves.filter((move) => move.from === from && move.to === to);
}

/**
 * O que a UI deve fazer com uma tentativa de mover de `from` para `to`.
 *
 * Existe porque a pergunta "esse lance e legal?" e "esse lance precisa de
 * promocao?" nao podem ser respondidas com duas chamadas independentes: num
 * lance de promocao TODOS os movimentos legais de `from` para `to` tem
 * `promotion` preenchido, entao `findLegalMove(legalMoves, from, to)` — sem
 * peca — e sempre `undefined` ali. Usar esse `undefined` como "lance
 * ilegal" recusava justamente as promocoes (bug corrigido na M5). Com as
 * tres respostas no mesmo lugar, o caso nao pode mais ser lido ao contrario.
 */
export type MoveIntent =
  | { kind: 'illegal' }
  /** Legal, mas a peca de promocao ainda falta: a UI abre o dialogo. */
  | { kind: 'promotion' }
  | { kind: 'move'; move: LegalMove };

export function resolveMoveIntent(
  legalMoves: LegalMove[],
  from: Square,
  to: Square,
): MoveIntent {
  const candidates = matchingMoves(legalMoves, from, to);
  if (candidates.length === 0) {
    return { kind: 'illegal' };
  }
  if (candidates.some((move) => move.promotion !== undefined)) {
    return { kind: 'promotion' };
  }
  const move = candidates[0];
  return move === undefined ? { kind: 'illegal' } : { kind: 'move', move };
}

/**
 * FEN da posicao apos `ply` movimentos, a partir de `initialFen`. `ply === 0`
 * retorna sempre `initialFen` (que pode nao ser a posicao inicial padrao,
 * caso a partida tenha comecado de uma FEN customizada). Plies fora do
 * intervalo sao limitados (clamped) em vez de lancar excecao.
 */
export function fenAtPly(initialFen: Fen, history: AppliedMove[], ply: number): Fen {
  if (ply <= 0) {
    return initialFen;
  }
  if (ply >= history.length) {
    const last = history[history.length - 1];
    return last === undefined ? initialFen : last.fenAfter;
  }
  const move = history[ply - 1];
  return move === undefined ? initialFen : move.fenAfter;
}

/**
 * Casas de destino unicas (sem repeticao) para os movimentos legais a partir
 * de `from`. Uma promocao gera 4 movimentos legais para a mesma casa; a UI
 * deve destaca-la apenas uma vez.
 */
export function destinationSquares(legalMoves: LegalMove[], from: Square): Square[] {
  const destinations = legalMoves
    .filter((move) => move.from === from)
    .map((move) => move.to);
  return [...new Set(destinations)];
}

/** Texto em portugues descrevendo o desfecho da partida, ou `null` se em andamento. */
export function describeOutcome(snapshot: GameStateSnapshot): string | null {
  if (!snapshot.isGameOver || snapshot.reason === null) {
    return null;
  }
  switch (snapshot.reason) {
    case 'checkmate': {
      const winner = snapshot.turn === 'w' ? 'As pretas' : 'As brancas';
      return `Xeque-mate! ${winner} venceram.`;
    }
    case 'stalemate':
      return 'Empate por afogamento.';
    case 'insufficient_material':
      return 'Empate por material insuficiente.';
    case 'threefold_repetition':
      return 'Empate por repeticao tripla.';
    case 'fifty_move_rule':
      return 'Empate pela regra dos 50 movimentos.';
    default: {
      const exhaustiveCheck: never = snapshot.reason;
      return exhaustiveCheck;
    }
  }
}

/** Uma linha de PGN: o lance das brancas e, quando existir, o das pretas. */
export interface MoveRow {
  moveNumber: number;
  white?: AppliedMove;
  black?: AppliedMove;
}

/**
 * Agrupa o historico de movimentos em linhas estilo PGN. Deriva a cor de
 * cada lance a partir do proprio movimento (`move.color`), nao da paridade do
 * indice no array, para lidar corretamente com partidas que comecam de uma
 * FEN em que as pretas jogam primeiro.
 */
export function groupMovesByTurn(history: AppliedMove[]): MoveRow[] {
  const rows: MoveRow[] = [];
  for (const move of history) {
    const lastRow = rows[rows.length - 1];
    if (move.color === 'w') {
      rows.push({ moveNumber: rows.length + 1, white: move });
      continue;
    }
    // move.color === 'b'
    if (
      lastRow !== undefined &&
      lastRow.white !== undefined &&
      lastRow.black === undefined
    ) {
      lastRow.black = move;
    } else {
      rows.push({ moveNumber: rows.length + 1, black: move });
    }
  }
  return rows;
}

/** Cria uma partida descartavel a partir de uma FEN, apenas para leitura. */
export function createReadonlyGame(fen: Fen) {
  return chessRules.createGame({ fen });
}
