/**
 * Hook que possui a sessao de jogo.
 *
 * `ChessGame` e mutavel por design (ver doc-comment em `rules.ts`), entao
 * nunca o colocamos diretamente em `useState` nem tentamos clona-lo: a
 * instancia vive numa `useRef` e tudo que o React precisa para re-renderizar
 * (snapshot, historico) e recalculado explicitamente apos cada mutacao e
 * guardado em estado imutavel.
 */
import { useRef, useState } from 'react';

import { chessRules, parseUci, STARTING_FEN } from '@chesslab/chess-core';
import type {
  AppliedMove,
  ChessGame,
  Fen,
  GameStateSnapshot,
  PromotionPiece,
  Square,
  Uci,
} from '@chesslab/chess-core';

import { destinationSquares, fenAtPly, resolveMoveIntent } from './moveResolution.js';

export type Orientation = 'white' | 'black';

export interface PendingPromotion {
  from: Square;
  to: Square;
}

export type ImportPgnResult = { ok: true } | { ok: false; error: string };

/** O que so o PGN importado sabe sobre a partida. */
export interface PgnInfo {
  whiteName: string | null;
  blackName: string | null;
  whiteElo: number | null;
  blackElo: number | null;
  /** Indice = ply - 1. */
  clocks: (number | null)[];
}

const NO_PGN_INFO: PgnInfo = {
  whiteName: null,
  blackName: null,
  whiteElo: null,
  blackElo: null,
  clocks: [],
};

function clampPly(ply: number, maxPly: number): number {
  if (ply < 0) {
    return 0;
  }
  if (ply > maxPly) {
    return maxPly;
  }
  return ply;
}

export function useChessGame() {
  // `useRef(initialValue)` only keeps `initialValue` from the first render,
  // so re-evaluating `chessRules.createGame()` on later renders is wasted
  // work but never overwrites the ref's actual content; it keeps the ref's
  // type non-null, which is what we want given `noUncheckedIndexedAccess`-style
  // strictness throughout this codebase.
  const gameRef = useRef<ChessGame>(chessRules.createGame());

  const [initialFen, setInitialFen] = useState<Fen>(STARTING_FEN);
  const [snapshot, setSnapshot] = useState<GameStateSnapshot>(() =>
    gameRef.current.snapshot(),
  );
  const [history, setHistory] = useState<AppliedMove[]>([]);
  const [viewPly, setViewPly] = useState(0);
  const [pgnInfo, setPgnInfo] = useState<PgnInfo>(NO_PGN_INFO);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [orientation, setOrientation] = useState<Orientation>('white');
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);

  /** Recalcula o estado derivado a partir da partida (mutavel) apos uma mutacao. */
  function sync(): void {
    const game = gameRef.current;
    setSnapshot(game.snapshot());
    setHistory(game.history());
    setViewPly(game.history().length);
  }

  const isLive = viewPly === history.length;

  const displayedFen = fenAtPly(initialFen, history, viewPly);

  const legalDestinations =
    isLive && selectedSquare !== null
      ? destinationSquares(gameRef.current.legalMoves(selectedSquare), selectedSquare)
      : [];

  const lastMove = viewPly > 0 ? (history[viewPly - 1] ?? null) : null;

  /**
   * Nucleo compartilhado entre `attemptMove` (drag-and-drop / clique em
   * destino) e o fluxo de clique-para-mover. Retorna `true` quando o
   * movimento foi aceito (aplicado de imediato ou abriu o dialogo de
   * promocao), `false` caso contrario.
   */
  function attemptMove(from: Square, to: Square): boolean {
    if (!isLive || pendingPromotion !== null) {
      return false;
    }
    const game = gameRef.current;
    const intent = resolveMoveIntent(game.legalMoves(from), from, to);
    if (intent.kind === 'illegal') {
      return false;
    }
    if (intent.kind === 'promotion') {
      // O lance NAO e aplicado agora: so depois de `confirmPromotion`.
      setPendingPromotion({ from, to });
      setSelectedSquare(null);
      return true;
    }
    const applied = game.move({ from, to });
    if (applied === null) {
      return false;
    }
    setSelectedSquare(null);
    sync();
    return true;
  }

  function selectSquare(square: Square): void {
    if (!isLive || pendingPromotion !== null) {
      return;
    }
    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }
    if (selectedSquare !== null) {
      const destinations = destinationSquares(
        gameRef.current.legalMoves(selectedSquare),
        selectedSquare,
      );
      if (destinations.includes(square)) {
        attemptMove(selectedSquare, square);
        return;
      }
    }
    const movesFromSquare = gameRef.current.legalMoves(square);
    setSelectedSquare(movesFromSquare.length > 0 ? square : null);
  }

  function confirmPromotion(piece: PromotionPiece): void {
    if (pendingPromotion === null) {
      return;
    }
    const { from, to } = pendingPromotion;
    const applied = gameRef.current.move({ from, to, promotion: piece });
    setPendingPromotion(null);
    if (applied !== null) {
      sync();
    }
  }

  function cancelPromotion(): void {
    setPendingPromotion(null);
  }

  /**
   * Desfaz `plies` lances (1 por default). Usado tanto pelo botao "Desfazer"
   * do hot-seat (1 ply) quanto pelo modo contra o computador (2 plies: a
   * resposta da engine e o lance do humano). Para menos lances do que
   * `plies` no historico, desfaz o quanto houver em vez de nao fazer nada.
   */
  function undoPlies(plies: number): void {
    if (!isLive) {
      return;
    }
    let undoneAny = false;
    for (let i = 0; i < plies; i += 1) {
      const undone = gameRef.current.undo();
      if (undone === null) {
        break;
      }
      undoneAny = true;
    }
    if (undoneAny) {
      // Lance refeito nao herda o relogio do que foi desfeito.
      const kept = gameRef.current.history().length;
      setPgnInfo((info) => ({ ...info, clocks: info.clocks.slice(0, kept) }));
      setSelectedSquare(null);
      setPendingPromotion(null);
      sync();
    }
  }

  /**
   * Assinatura sem parametros preservada de proposito: este handler e
   * passado direto como `onClick` em `GameControls` (`onClick={undo}`), e um
   * parametro opcional receberia o `MouseEvent` do clique em vez de um
   * numero de plies.
   */
  function undo(): void {
    undoPlies(1);
  }

  /**
   * Aplica um lance vindo da engine (notacao UCI). Usado por
   * `useEngineOpponent`; nunca lanca por entrada malformada, apenas retorna
   * `false`.
   */
  function applyUci(uci: Uci): boolean {
    if (!isLive || pendingPromotion !== null) {
      return false;
    }
    const moveInput = parseUci(uci);
    if (moveInput === null) {
      return false;
    }
    const applied = gameRef.current.move(moveInput);
    if (applied === null) {
      return false;
    }
    setSelectedSquare(null);
    sync();
    return true;
  }

  function reset(): void {
    gameRef.current = chessRules.createGame();
    setInitialFen(STARTING_FEN);
    setPgnInfo(NO_PGN_INFO);
    setSelectedSquare(null);
    setPendingPromotion(null);
    sync();
  }

  function goToPly(ply: number): void {
    setSelectedSquare(null);
    setViewPly(clampPly(ply, history.length));
  }

  function first(): void {
    goToPly(0);
  }

  function prev(): void {
    goToPly(viewPly - 1);
  }

  function next(): void {
    goToPly(viewPly + 1);
  }

  function last(): void {
    goToPly(history.length);
  }

  function exportPgn(): string {
    return gameRef.current.toPgn();
  }

  function importPgn(pgn: string): ImportPgnResult {
    try {
      const game = chessRules.loadPgn(pgn);
      gameRef.current = game;
      const loadedHistory = game.history();
      const firstMove = loadedHistory[0];
      const nextInitialFen = firstMove === undefined ? STARTING_FEN : firstMove.fenBefore;
      setInitialFen(nextInitialFen);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setSnapshot(game.snapshot());
      setHistory(loadedHistory);
      setViewPly(loadedHistory.length);
      const headers = game.pgnHeaders();
      setPgnInfo({
        whiteName: headers.white,
        blackName: headers.black,
        whiteElo: headers.whiteElo,
        blackElo: headers.blackElo,
        clocks: game.moveClocks(),
      });
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'PGN invalido.';
      return { ok: false, error: message };
    }
  }

  function flip(): void {
    setOrientation((current) => (current === 'white' ? 'black' : 'white'));
  }

  /**
   * Substitui a sessao atual por uma partida reconstruida a partir da FEN
   * inicial e de uma sequencia de lances UCI (usado ao retomar uma partida
   * persistida). Devolve `false` sem alterar nada se algum lance for ilegal
   * — exatamente como `importPgn`, a partida nova so substitui `gameRef`
   * depois de toda a sequencia ter sido validada.
   */
  function loadHistory(
    nextInitialFen: Fen,
    uciMoves: readonly Uci[],
    info: PgnInfo = NO_PGN_INFO,
  ): boolean {
    const game = chessRules.createGame({ fen: nextInitialFen });
    for (const uci of uciMoves) {
      const moveInput = parseUci(uci);
      if (moveInput === null) {
        return false;
      }
      const applied = game.move(moveInput);
      if (applied === null) {
        return false;
      }
    }
    gameRef.current = game;
    setInitialFen(nextInitialFen);
    setPgnInfo(info);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setSnapshot(game.snapshot());
    setHistory(game.history());
    setViewPly(game.history().length);
    return true;
  }

  return {
    snapshot,
    history,
    initialFen,
    pgnInfo,
    viewPly,
    isLive,
    displayedFen,
    selectedSquare,
    legalDestinations,
    orientation,
    flip,
    pendingPromotion,
    lastMove,
    selectSquare,
    attemptMove,
    confirmPromotion,
    cancelPromotion,
    undo,
    undoPlies,
    applyUci,
    reset,
    goToPly,
    first,
    prev,
    next,
    last,
    exportPgn,
    importPgn,
    loadHistory,
  };
}

export type UseChessGame = ReturnType<typeof useChessGame>;
