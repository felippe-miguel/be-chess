/**
 * Estado da linha alternativa. A partida (`useChessGame`) nao e tocada: o ramo
 * fica a parte, e `board` e o que o tabuleiro usa enquanto se explora.
 */
import { useState } from 'react';

import { chessRules, parseUci } from '@bechess/chess-core';
import type {
  AppliedMove,
  Fen,
  MoveInput,
  PromotionPiece,
  San,
  Square,
  Uci,
} from '@bechess/chess-core';

import { destinationSquares, resolveMoveIntent } from '../game/moveResolution.js';
import type { UseChessGame } from '../game/useChessGame.js';
import {
  playInVariation,
  variationFen,
  variationFromLine,
  type Variation,
} from './variation.js';

export function useVariation(game: UseChessGame, onMove: (move: AppliedMove) => void) {
  // Preso ao historico e ao ply de onde saiu: lance novo, partida nova ou
  // navegacao no tronco invalidam o ramo sem precisar de efeito.
  const [stored, setStored] = useState<{
    history: readonly AppliedMove[];
    basePly: number;
    variation: Variation;
  } | null>(null);
  // Presos a FEN pelo mesmo motivo.
  const [selection, setSelection] = useState<{ fen: Fen; square: Square } | null>(null);
  const [promotion, setPromotion] = useState<{
    fen: Fen;
    from: Square;
    to: Square;
  } | null>(null);

  const variation =
    stored !== null && stored.history === game.history && stored.basePly === game.viewPly
      ? stored.variation
      : null;

  const basePly = game.viewPly;
  const baseFen = game.displayedFen;
  const fen = variationFen(baseFen, variation);
  const position = chessRules.createGame({ fen });
  const selectedSquare = selection?.fen === fen ? selection.square : null;
  const pendingPromotion = promotion?.fen === fen ? promotion : null;

  function store(next: Variation, ply: number): void {
    setStored({ history: game.history, basePly: ply, variation: next });
    setSelection(null);
  }

  function show(next: Variation): void {
    store(next, basePly);
    const move = next.moves[next.cursor - 1];
    if (move !== undefined) {
      onMove(move);
    }
  }

  function play(input: MoveInput): boolean {
    const next = playInVariation(baseFen, variation, input);
    if (next === null) {
      return false;
    }
    show(next);
    return true;
  }

  function attemptMove(from: Square, to: Square): boolean {
    if (pendingPromotion !== null) {
      return false;
    }
    const intent = resolveMoveIntent(position.legalMoves(from), from, to);
    if (intent.kind === 'illegal') {
      return false;
    }
    if (intent.kind === 'promotion') {
      setPromotion({ fen, from, to });
      setSelection(null);
      return true;
    }
    return play({ from, to });
  }

  function selectSquare(square: Square): void {
    if (selectedSquare === square) {
      setSelection(null);
      return;
    }
    if (selectedSquare !== null && attemptMove(selectedSquare, square)) {
      return;
    }
    setSelection(position.legalMoves(square).length > 0 ? { fen, square } : null);
  }

  return {
    /** `null` enquanto o tabuleiro esta na partida. */
    current: variation,
    board: {
      displayedFen: fen,
      orientation: game.orientation,
      selectedSquare,
      legalDestinations:
        selectedSquare === null
          ? []
          : destinationSquares(position.legalMoves(selectedSquare), selectedSquare),
      lastMove: variation?.moves[variation.cursor - 1] ?? game.lastMove,
      isLive: true,
      snapshot: position.snapshot(),
      selectSquare,
      attemptMove,
    },
    pendingPromotion,
    confirmPromotion(piece: PromotionPiece): void {
      if (pendingPromotion !== null) {
        setPromotion(null);
        play({
          from: pendingPromotion.from,
          to: pendingPromotion.to,
          promotion: piece,
        });
      }
    },
    cancelPromotion(): void {
      setPromotion(null);
    },
    playUci(uci: Uci): void {
      const input = parseUci(uci);
      if (input !== null) {
        play(input);
      }
    },
    /** Abre uma linha pronta saindo de `ply`, levando o tabuleiro ate la. */
    open(ply: number, plyFen: Fen, line: readonly San[]): void {
      const next = variationFromLine(plyFen, line);
      if (next === null) {
        return;
      }
      setPromotion(null);
      // Mesma atualizacao: o ramo so vale com `viewPly` igual ao ply dele.
      game.goToPly(ply);
      store(next, ply);
      // Mudando de ply, a navegacao ja soa; um segundo som se sobreporia.
      const move = next.moves[0];
      if (ply === game.viewPly && move !== undefined) {
        onMove(move);
      }
    },
    goTo(cursor: number): void {
      if (
        variation !== null &&
        cursor >= 0 &&
        cursor <= variation.moves.length &&
        cursor !== variation.cursor
      ) {
        show({ moves: variation.moves, cursor });
      }
    },
    exit(): void {
      setStored(null);
      setSelection(null);
      setPromotion(null);
    },
  };
}
