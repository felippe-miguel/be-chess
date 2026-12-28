/**
 * Renderiza o tabuleiro interativo usando `react-chessboard` v5, cujo unico
 * prop e `options`. Toda a logica de
 * movimento vive em `useChessGame`; este componente so traduz eventos do
 * tabuleiro em chamadas do hook e calcula estilos de destaque.
 */
import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Chessboard } from 'react-chessboard';

import { chessRules } from '@bechess/chess-core';
import type { Color, Piece, Square } from '@bechess/chess-core';

import { ClassificationIcon } from '../review/ClassificationIcon.js';
import { markEdges, withoutDrawn } from '../review/boardOverlay.js';
import type { BoardArrow, BoardOverlay } from '../review/boardOverlay.js';
import { LABEL_DISPLAY } from '../review/moveLabel.js';
import { PIECES } from '../theme/pieces.js';
import { useTheme } from '../theme/ThemeContext.js';
import { boardThemeOf, pieceSetOf } from '../theme/themes.js';
import { pieceAt, premoveDestinations } from './premove.js';
import type { UseChessGame } from './useChessGame.js';

interface BoardPanelProps {
  /** A partida, ou a linha alternativa do review. */
  game: Pick<
    UseChessGame,
    | 'displayedFen'
    | 'orientation'
    | 'selectedSquare'
    | 'legalDestinations'
    | 'lastMove'
    | 'isLive'
    | 'snapshot'
    | 'selectSquare'
    | 'attemptMove'
  >;
  /**
   * Verdadeiro quando a cor pode ser movida pelo humano agora. Default
   * sempre `true` (hot-seat). No modo contra o computador, a UI passa uma
   * funcao que nega a cor da engine e nega tudo enquanto ela pensa.
   */
  canHumanMove?: (color: Color) => boolean;
  /**
   * Selo da classificacao e seta do melhor lance, vindos do review. Ausente
   * ou vazio, o tabuleiro fica exatamente como era antes da analise.
   */
  overlay?: BoardOverlay;
  /** Cor da seta; a do review quando ausente. */
  arrowColor?: string;
  /** Lance antecipado; presente so enquanto e a vez do adversario online. */
  premove?: {
    color: Color;
    current: { from: Square; to: Square } | null;
    onSet(from: Square, to: Square): void;
    onClear(): void;
  };
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

const SELECTED_STYLE: CSSProperties = { backgroundColor: 'var(--board-selected)' };
const DEST_EMPTY_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, var(--board-destination) 22%, transparent 24%)',
};
const DEST_CAPTURE_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, transparent 58%, var(--board-capture) 60%)',
};
const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'var(--board-last-move)' };
const CHECK_STYLE: CSSProperties = { backgroundColor: 'var(--board-check)' };
const PREMOVE_STYLE: CSSProperties = { backgroundColor: 'var(--board-premove)' };

/**
 * Cor da seta do review. E uma so, e nao uma por categoria: ha no maximo uma
 * seta por vez, a do melhor lance ou a do lance apontado no painel. Quem varia
 * por categoria e o selo, e aquele usa classe CSS.
 */
const REVIEW_ARROW_COLOR = 'rgba(96, 165, 250, 0.85)';

/** A seta da ameaca que a etiqueta em foco descreve. */
const THREAT_ARROW_COLOR = 'rgba(239, 68, 68, 0.7)';

const NO_OVERLAY: BoardOverlay = { mark: null, arrow: null };

/** Localiza a casa do rei de `color` num tabuleiro no formato de `ChessGame.board()`. */
function findKingSquare(board: (Piece | null)[][], color: 'w' | 'b'): Square | null {
  for (let rankIndex = 0; rankIndex < board.length; rankIndex += 1) {
    const rank = board[rankIndex];
    if (rank === undefined) {
      continue;
    }
    for (let fileIndex = 0; fileIndex < rank.length; fileIndex += 1) {
      const piece = rank[fileIndex];
      if (
        piece !== undefined &&
        piece !== null &&
        piece.type === 'k' &&
        piece.color === color
      ) {
        const file = FILES[fileIndex];
        if (file === undefined) {
          continue;
        }
        const rankNumber = 8 - rankIndex;
        return `${file}${rankNumber}`;
      }
    }
  }
  return null;
}

const ALWAYS_ALLOWED = (): boolean => true;

export function BoardPanel({
  game,
  canHumanMove = ALWAYS_ALLOWED,
  overlay = NO_OVERLAY,
  arrowColor = REVIEW_ARROW_COLOR,
  premove,
}: BoardPanelProps) {
  const {
    displayedFen,
    orientation,
    selectedSquare,
    legalDestinations,
    lastMove,
    isLive,
    snapshot,
    selectSquare,
    attemptMove,
  } = game;

  const theme = useTheme();
  const colors = boardThemeOf(theme.boardTheme);

  const { mark, arrow, highlight = null, threat = null } = overlay;

  // Selecao do clique-clique do pre-move; separada de `selectedSquare` (que
  // e do lance normal). Some quando a prop some ou o tabuleiro muda.
  const [premoveSelected, setPremoveSelected] = useState<Square | null>(null);
  useEffect(() => {
    setPremoveSelected(null);
  }, [premove === undefined, displayedFen]);

  /** Com um pre-move marcado, qualquer clique o cancela; senao, monta um. */
  function handlePremoveClick(square: Square): void {
    if (premove === undefined) {
      return;
    }
    if (premove.current !== null) {
      premove.onClear();
    } else if (
      premoveSelected !== null &&
      premoveDestinations(displayedFen, premoveSelected).includes(square)
    ) {
      premove.onSet(premoveSelected, square);
      setPremoveSelected(null);
      return;
    }
    const isOwnPiece = pieceAt(displayedFen, square)?.color === premove.color;
    setPremoveSelected(isOwnPiece && square !== premoveSelected ? square : null);
  }

  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};

    // Partida descartavel apenas para leitura da posicao exibida: usada para
    // achar o rei em xeque e para saber se um destino destacado e captura.
    const viewGame = chessRules.createGame({ fen: displayedFen });
    const viewSnapshot = viewGame.snapshot();

    if (viewSnapshot.isCheck) {
      const kingSquare = findKingSquare(viewGame.board(), viewSnapshot.turn);
      if (kingSquare !== null) {
        styles[kingSquare] = { ...styles[kingSquare], ...CHECK_STYLE };
      }
    }

    if (lastMove !== null) {
      styles[lastMove.from] = { ...styles[lastMove.from], ...LAST_MOVE_STYLE };
      styles[lastMove.to] = { ...styles[lastMove.to], ...LAST_MOVE_STYLE };
    }

    if (selectedSquare !== null) {
      styles[selectedSquare] = { ...styles[selectedSquare], ...SELECTED_STYLE };
      const movesFromSelected = viewGame.legalMoves(selectedSquare);
      for (const square of legalDestinations) {
        const isCapture = movesFromSelected.some(
          (move) => move.to === square && move.isCapture,
        );
        styles[square] = {
          ...styles[square],
          ...(isCapture ? DEST_CAPTURE_STYLE : DEST_EMPTY_STYLE),
        };
      }
    }

    // Contorno, e nao fundo: convive com ultimo lance, xeque e selecao.
    if (highlight !== null) {
      const tone = highlight.tone === 'bad' ? 'bad' : 'good';
      for (const square of highlight.squares) {
        styles[square] = {
          ...styles[square],
          boxShadow: `inset 0 0 0 4px var(--board-highlight-${tone})`,
        };
      }
    }

    if (premove !== undefined && premoveSelected !== null) {
      styles[premoveSelected] = { ...styles[premoveSelected], ...SELECTED_STYLE };
      for (const square of premoveDestinations(displayedFen, premoveSelected)) {
        const isOccupied = pieceAt(displayedFen, square) !== null;
        styles[square] = {
          ...styles[square],
          ...(isOccupied ? DEST_CAPTURE_STYLE : DEST_EMPTY_STYLE),
        };
      }
    }

    // Cor propria, distinta do ultimo lance e da selecao.
    if (premove !== undefined && premove.current !== null) {
      styles[premove.current.from] = {
        ...styles[premove.current.from],
        ...PREMOVE_STYLE,
      };
      styles[premove.current.to] = { ...styles[premove.current.to], ...PREMOVE_STYLE };
    }

    return styles;
  }, [
    displayedFen,
    selectedSquare,
    legalDestinations,
    lastMove,
    highlight,
    premove,
    premoveSelected,
  ]);

  /**
   * O selo da classificacao na casa de destino do lance.
   *
   * A biblioteca **substitui** a casa inteira quando `squareRenderer` existe,
   * e com ela o `<div>` que aplica `squareStyles` — por isso o renderer
   * reaplica os estilos aqui. Fica `undefined` quando nao ha selo para que o
   * caminho sem review seja exatamente o da biblioteca.
   */
  const squareRenderer = useMemo(() => {
    if (mark === null) {
      return undefined;
    }
    const display = LABEL_DISPLAY[mark.classification];
    const edges = markEdges(mark.square, orientation);
    const edgeClass = `${edges.top ? ' board-mark-top' : ''}${edges.right ? ' board-mark-right' : ''}`;
    return ({ square, children }: { square: string; children?: ReactNode }) => (
      <div
        className="board-square"
        style={{ width: '100%', height: '100%', ...squareStyles[square] }}
      >
        {children}
        {square === mark.square ? (
          <span
            className={`board-mark${edgeClass} class-badge class-badge-${mark.classification}`}
            title={display.label}
            aria-label={display.label}
          >
            <ClassificationIcon classification={mark.classification} />
          </span>
        ) : null}
      </div>
    );
  }, [mark, squareStyles, orientation]);

  // As que o usuario desenha com o botao direito; o estado delas e da biblioteca.
  const [drawnArrows, setDrawnArrows] = useState<readonly BoardArrow[]>([]);
  const arrows = useMemo(
    () =>
      withoutDrawn(
        [
          { move: threat, color: THREAT_ARROW_COLOR },
          { move: arrow, color: arrowColor },
        ].flatMap(({ move, color }) =>
          move === null ? [] : [{ startSquare: move.from, endSquare: move.to, color }],
        ),
        drawnArrows,
      ),
    [threat, arrow, arrowColor, drawnArrows],
  );

  return (
    <div className="board-container">
      <Chessboard
        options={{
          position: displayedFen,
          pieces: PIECES[pieceSetOf(theme.pieceSet)],
          lightSquareStyle: { backgroundColor: colors.light },
          darkSquareStyle: { backgroundColor: colors.dark },
          lightSquareNotationStyle: { color: colors.dark },
          darkSquareNotationStyle: { color: colors.light },
          boardOrientation: orientation,
          allowDragging:
            isLive &&
            !snapshot.isGameOver &&
            (premove !== undefined || canHumanMove(snapshot.turn)),
          squareStyles,
          // Espalhado, e nao `squareRenderer: undefined`: com
          // `exactOptionalPropertyTypes` a lib nao aceita `undefined`
          // explicito, e sem a chave ela usa o render default da casa.
          ...(squareRenderer === undefined ? {} : { squareRenderer }),
          arrows,
          onArrowsChange: ({ arrows: drawn }) => {
            setDrawnArrows(drawn);
          },
          canDragPiece: ({ piece }) => {
            if (!isLive || snapshot.isGameOver) {
              return false;
            }
            const color = piece.pieceType.charAt(0);
            if (color !== 'w' && color !== 'b') {
              return false;
            }
            if (premove !== undefined) {
              return color === premove.color;
            }
            if (!canHumanMove(color)) {
              return false;
            }
            return color === snapshot.turn;
          },
          onSquareClick: ({ square }) => {
            if (premove !== undefined) {
              if (isLive && !snapshot.isGameOver) {
                handlePremoveClick(square);
              }
              return;
            }
            if (!canHumanMove(snapshot.turn)) {
              return;
            }
            selectSquare(square);
          },
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            if (premove !== undefined) {
              if (targetSquare !== null && isLive && !snapshot.isGameOver) {
                if (
                  premoveDestinations(displayedFen, sourceSquare).includes(targetSquare)
                ) {
                  premove.onSet(sourceSquare, targetSquare);
                  // Arrastar substitui qualquer selecao de clique pendente.
                  setPremoveSelected(null);
                }
              }
              return false;
            }
            if (targetSquare === null || !canHumanMove(snapshot.turn)) {
              return false;
            }
            return attemptMove(sourceSquare, targetSquare);
          },
        }}
      />
    </div>
  );
}
