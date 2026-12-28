/**
 * Pre-move: um lance marcado enquanto e a vez do adversario, para disparar
 * assim que a posicao mudar. Modulo puro (ADR-008): so sabe ler uma FEN e
 * perguntar ao chess-core se o lance acabou sendo legal, nunca mexe no
 * tabuleiro de verdade.
 */
import { chessRules } from '@bechess/chess-core';
import type { Color, Fen, PieceType, Square, Uci } from '@bechess/chess-core';

export interface Premove {
  from: Square;
  to: Square;
  /** Quantos lances o tabuleiro tinha quando o pre-move foi marcado. */
  ply: number;
}

const FILES = 'abcdefgh';

function fileOf(square: Square): number {
  return FILES.indexOf(square.charAt(0));
}

function rankOf(square: Square): number {
  return Number(square.charAt(1));
}

function squareOf(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 1 || rank > 8) {
    return null;
  }
  return `${FILES.charAt(file)}${rank}`;
}

interface FenPiece {
  type: PieceType;
  color: Color;
}

/** Peca na casa `square`, lendo so o campo de posicao da FEN. Null se vazia. */
export function pieceAt(fen: Fen, square: Square): FenPiece | null {
  const placement = fen.split(' ')[0] ?? '';
  const targetFile = fileOf(square);
  const targetRank = rankOf(square);
  const rows = placement.split('/');
  // Linha 0 da FEN e a fileira 8; a fileira buscada esta no indice (8 - rank).
  const row = rows[8 - targetRank];
  if (row === undefined) {
    return null;
  }
  let file = 0;
  for (const char of row) {
    if (char >= '1' && char <= '8') {
      file += Number(char);
      continue;
    }
    if (file === targetFile) {
      const color: Color = char === char.toUpperCase() ? 'w' : 'b';
      return { type: char.toLowerCase() as PieceType, color };
    }
    file += 1;
  }
  return null;
}

function castlingRights(fen: Fen): string {
  return fen.split(' ')[2] ?? '-';
}

function pawnDestinations(from: Square, color: Color): Square[] {
  const file = fileOf(from);
  const rank = rankOf(from);
  const direction = color === 'w' ? 1 : -1;
  const startRank = color === 'w' ? 2 : 7;
  const destinations: Square[] = [];

  const oneStep = squareOf(file, rank + direction);
  if (oneStep !== null) {
    destinations.push(oneStep);
  }
  if (rank === startRank) {
    const twoStep = squareOf(file, rank + direction * 2);
    if (twoStep !== null) {
      destinations.push(twoStep);
    }
  }
  for (const fileOffset of [-1, 1]) {
    const diagonal = squareOf(file + fileOffset, rank + direction);
    if (diagonal !== null) {
      destinations.push(diagonal);
    }
  }
  return destinations;
}

const KNIGHT_OFFSETS: readonly [number, number][] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

function knightDestinations(from: Square): Square[] {
  const file = fileOf(from);
  const rank = rankOf(from);
  const destinations: Square[] = [];
  for (const [fileOffset, rankOffset] of KNIGHT_OFFSETS) {
    const square = squareOf(file + fileOffset, rank + rankOffset);
    if (square !== null) {
      destinations.push(square);
    }
  }
  return destinations;
}

const BISHOP_DIRECTIONS: readonly [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const ROOK_DIRECTIONS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Varre ate a borda em cada direcao: tabuleiro vazio nao tem bloqueio. */
function slidingDestinations(
  from: Square,
  directions: readonly [number, number][],
): Square[] {
  const startFile = fileOf(from);
  const startRank = rankOf(from);
  const destinations: Square[] = [];
  for (const [fileStep, rankStep] of directions) {
    let file = startFile + fileStep;
    let rank = startRank + rankStep;
    let square = squareOf(file, rank);
    while (square !== null) {
      destinations.push(square);
      file += fileStep;
      rank += rankStep;
      square = squareOf(file, rank);
    }
  }
  return destinations;
}

const KING_OFFSETS: readonly [number, number][] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

function kingDestinations(from: Square, color: Color, fen: Fen): Square[] {
  const file = fileOf(from);
  const rank = rankOf(from);
  const destinations: Square[] = [];
  for (const [fileOffset, rankOffset] of KING_OFFSETS) {
    const square = squareOf(file + fileOffset, rank + rankOffset);
    if (square !== null) {
      destinations.push(square);
    }
  }
  const rights = castlingRights(fen);
  if (color === 'w' && from === 'e1') {
    if (rights.includes('K')) {
      destinations.push('g1');
    }
    if (rights.includes('Q')) {
      destinations.push('c1');
    }
  }
  if (color === 'b' && from === 'e8') {
    if (rights.includes('k')) {
      destinations.push('g8');
    }
    if (rights.includes('q')) {
      destinations.push('c8');
    }
  }
  return destinations;
}

/**
 * Casas que a peca em `from` alcancaria num tabuleiro vazio, porque a
 * posicao ainda vai mudar ate o pre-move ser jogado de verdade. Inclui casas
 * ocupadas, ate por peca propria (recaptura): a ocupacao de hoje pode nao
 * ser a de quando o lance sair. Casa vazia devolve `[]`.
 */
export function premoveDestinations(fen: Fen, from: Square): Square[] {
  const piece = pieceAt(fen, from);
  if (piece === null) {
    return [];
  }
  switch (piece.type) {
    case 'p':
      return pawnDestinations(from, piece.color);
    case 'n':
      return knightDestinations(from);
    case 'b':
      return slidingDestinations(from, BISHOP_DIRECTIONS);
    case 'r':
      return slidingDestinations(from, ROOK_DIRECTIONS);
    case 'q':
      return slidingDestinations(from, [...BISHOP_DIRECTIONS, ...ROOK_DIRECTIONS]);
    case 'k':
      return kingDestinations(from, piece.color, fen);
    default:
      return [];
  }
}

export type PremoveStep = 'wait' | 'play' | 'discard';

/**
 * O que fazer com o pre-move quando o historico muda. Um lance meu cujo
 * envio falhou e revertido e a vez volta a ser minha sem o adversario ter
 * jogado: nesse caso o historico nao cresceu, e o pre-move so deve sair
 * quando crescer exatamente um ply em relacao a quando foi marcado.
 */
export function premoveStep(premove: Premove, historyLength: number): PremoveStep {
  if (historyLength === premove.ply) {
    return 'wait';
  }
  if (historyLength === premove.ply + 1) {
    return 'play';
  }
  return 'discard';
}

/**
 * Traduz o pre-move para UCI na posicao atual, ou `null` se ilegal nela.
 * Promocao vira sempre dama: o pre-move nao pergunta qual peca.
 */
export function premoveUci(fen: Fen, premove: Premove): Uci | null {
  const game = chessRules.createGame({ fen });
  const candidates = game
    .legalMoves(premove.from)
    .filter((move) => move.to === premove.to);
  if (candidates.length === 0) {
    return null;
  }
  const queenPromotion = candidates.find((move) => move.promotion === 'q');
  const move = queenPromotion ?? candidates[0];
  return move === undefined ? null : move.uci;
}
