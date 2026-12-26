/**
 * Conjuntos de pecas: o da react-chessboard, o mesmo com outras cores, um
 * simples desenhado aqui e o de pixel art. Nada de terceiros sem licenca.
 */
import type { CSSProperties, ReactNode } from 'react';
import { defaultPieces, type PieceRenderObject } from 'react-chessboard';

import wK from '../../assets/pieces/wK.png';
import wQ from '../../assets/pieces/wQ.png';
import wR from '../../assets/pieces/wR.png';
import wB from '../../assets/pieces/wB.png';
import wN from '../../assets/pieces/wN.png';
import wP from '../../assets/pieces/wP.png';
import bK from '../../assets/pieces/bK.png';
import bQ from '../../assets/pieces/bQ.png';
import bR from '../../assets/pieces/bR.png';
import bB from '../../assets/pieces/bB.png';
import bN from '../../assets/pieces/bN.png';
import bP from '../../assets/pieces/bP.png';
import type { PieceSetId } from './themes.js';

const SEPIA = { w: '#f6e3bd', b: '#6b3f26' } as const;

const sepiaPieces: PieceRenderObject = Object.fromEntries(
  Object.entries(defaultPieces).map(([key, Piece]) => [
    key,
    (props) => <Piece {...props} fill={key.startsWith('w') ? SEPIA.w : SEPIA.b} />,
  ]),
);

/** Silhuetas em 45x45, todas sobre a mesma base. */
const SHAPES: Readonly<Record<string, ReactNode>> = {
  P: (
    <>
      <circle cx="22.5" cy="16" r="6" />
      <path d="M18 22h9l4 14H14z" />
    </>
  ),
  R: <path d="M12 9h5v4h3V9h5v4h3V9h5v10l-4 3v14H16V22l-4-3z" />,
  N: <path d="M14 36c0-9 6-12 8-16l-9 5-4-5 11-10 1-4 4 4c8 2 11 12 9 26z" />,
  B: (
    <>
      <circle cx="22.5" cy="7" r="3" />
      <path d="M22.5 11c8 6 9 12 4 18l3 7h-14l3-7c-5-6-4-12 4-18z" />
    </>
  ),
  Q: <path d="M13 36 8 12l9 10 5.5-15L28 22l9-10-5 24z" />,
  K: <path d="M20 5h5v4h4v5h-4v4c14-4 14 8 6 13v5H14v-5c-8-5-8-17 6-13v-4h-4V9h4z" />,
};

function simplePiece(type: string, white: boolean) {
  return (props?: { svgStyle?: CSSProperties }) => (
    <svg
      viewBox="0 0 45 45"
      width="100%"
      height="100%"
      style={props?.svgStyle}
      fill={white ? '#fafafa' : '#23272e'}
      stroke={white ? '#23272e' : '#fafafa'}
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      {SHAPES[type]}
      <path d="M11 36h23v5H11z" />
    </svg>
  );
}

const simplePieces: PieceRenderObject = Object.fromEntries(
  Object.keys(SHAPES).flatMap((type) => [
    [`w${type}`, simplePiece(type, true)],
    [`b${type}`, simplePiece(type, false)],
  ]),
);

/** O SVG em volta deixa o `svgStyle` do tabuleiro valer como nos outros. */
const pixelPieces: PieceRenderObject = Object.fromEntries(
  Object.entries({ wK, wQ, wR, wB, wN, wP, bK, bQ, bR, bB, bN, bP }).map(
    ([key, image]) => [
      key,
      (props?: { svgStyle?: CSSProperties }) => (
        <svg viewBox="0 0 128 128" width="100%" height="100%" style={props?.svgStyle}>
          <image href={image} width="128" height="128" />
        </svg>
      ),
    ],
  ),
);

export const PIECES: Readonly<Record<PieceSetId, PieceRenderObject>> = {
  standard: defaultPieces,
  sepia: sepiaPieces,
  simple: simplePieces,
  pixel: pixelPieces,
};
