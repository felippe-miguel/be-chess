/** Remonta uma partida salva sem perder o que so o PGN de origem tem (puro, ADR-008). */
import { chessRules, parseUci } from '@chesslab/chess-core';
import type { ChessGame, Fen, Uci } from '@chesslab/chess-core';

/** `null` se algum lance for ilegal. */
export function restoreGame(
  initialFen: Fen,
  uciMoves: readonly Uci[],
  sourcePgn: string | null = null,
): ChessGame | null {
  const game =
    sourcePgn === null
      ? chessRules.createGame({ fen: initialFen })
      : chessRules.loadPgn(sourcePgn);

  // Os lances salvos mandam: podem ter sido desfeitos ou continuados.
  const loaded = game.history();
  let common = 0;
  while (common < loaded.length && loaded[common]?.uci === uciMoves[common]) {
    common += 1;
  }
  for (let ply = loaded.length; ply > common; ply -= 1) {
    game.undo();
  }

  for (const uci of uciMoves.slice(common)) {
    const moveInput = parseUci(uci);
    if (moveInput === null || game.move(moveInput) === null) {
      return null;
    }
  }
  return game;
}
