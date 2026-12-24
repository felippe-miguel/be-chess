/**
 * O que um lance muda na posicao sem mexer em material: abertura, rei, peoes e
 * final. So fatos visiveis no tabuleiro; o coach decide quando cita-los
 * (ADR-041). Puro e testavel em Node (ADR-008).
 */
import type { AppliedMove, Color, Square } from '@chesslab/chess-core';

import { pieceAt, type Board } from './attacks.js';
import { ALL_SQUARES, boardOf, PIECE_NAME, valueOf } from './tactics.js';

export interface Note {
  readonly id: string;
  readonly text: string;
}

export interface PositionalNotes {
  readonly merits: readonly Note[];
  readonly flaws: readonly Note[];
}

/** Ate que lance as regras de abertura valem. */
const OPENING_MOVES = 10;
const EARLY_MOVES = 8;

/** Material sem peoes, por lado, abaixo do qual a partida e um final. */
const ENDGAME_CP = 1300;

const CENTER: ReadonlySet<Square> = new Set(['d4', 'e4', 'd5', 'e5']);

const file = (square: Square) => square.charCodeAt(0) - 97;
const rank = (square: Square) => Number(square[1]);

function squaresOf(board: Board, color: Color, type: string): readonly Square[] {
  return ALL_SQUARES.filter((square) => {
    const piece = pieceAt(board, square);
    return piece?.color === color && piece.type === type;
  });
}

function doubledFiles(pawns: readonly Square[]): readonly string[] {
  return [...'abcdefgh'].filter(
    (name) => pawns.filter((square) => square.startsWith(name)).length > 1,
  );
}

function isolated(pawns: readonly Square[]): readonly Square[] {
  return pawns.filter(
    (square) => !pawns.some((other) => Math.abs(file(other) - file(square)) === 1),
  );
}

function passed(board: Board, color: Color): readonly Square[] {
  const enemies = squaresOf(board, color === 'w' ? 'b' : 'w', 'p');
  const ahead = color === 'w' ? 1 : -1;
  return squaresOf(board, color, 'p').filter(
    (square) =>
      !enemies.some(
        (enemy) =>
          Math.abs(file(enemy) - file(square)) <= 1 &&
          (rank(enemy) - rank(square)) * ahead > 0,
      ),
  );
}

function isEndgame(board: Board): boolean {
  return (['w', 'b'] as const).every(
    (color) =>
      ['n', 'b', 'r', 'q'].reduce(
        (sum, type) => sum + squaresOf(board, color, type).length * valueOf(type as 'n'),
        0,
      ) <= ENDGAME_CP,
  );
}

/** Distancia do centro: 0 nas quatro casas centrais. */
function fromCenter(square: Square): number {
  return Math.max(Math.abs(file(square) - 3.5), Math.abs(rank(square) - 4.5)) - 0.5;
}

/** A casa que so esta na segunda lista, quando ela ficou maior. */
function gained(before: readonly string[], after: readonly string[]): string | null {
  return after.length > before.length
    ? (after.find((item) => !before.includes(item)) ?? null)
    : null;
}

export function positionalNotes(move: AppliedMove): PositionalNotes {
  const before = boardOf(move.fenBefore);
  const after = boardOf(move.fenAfter);
  const own = move.color;
  const opponent: Color = own === 'w' ? 'b' : 'w';
  const type = pieceAt(before, move.from)?.type ?? 'p';
  const moveNumber = Number(move.fenBefore.split(' ')[5] ?? 1);
  const homeRank = own === 'w' ? 1 : 8;
  const endgame = isEndgame(before);
  const queenAlive = squaresOf(before, opponent, 'q').length > 0;

  const merits: Note[] = [];
  const flaws: Note[] = [];
  const merit = (id: string, text: string) => merits.push({ id, text });
  const flaw = (id: string, text: string) => flaws.push({ id, text });

  const isCastle = move.san.startsWith('O-O');
  if (isCastle) {
    merit('castle', 'Faz o roque: o rei fica mais protegido e a torre entra no jogo.');
  }

  const passedBefore = passed(before, own);
  const passedAfter = passed(after, own);
  const newPassed = gained(passedBefore, passedAfter);
  if (newPassed !== null) {
    merit('passed', `Cria um peão passado em ${newPassed}.`);
  } else if (endgame && type === 'p' && passedBefore.includes(move.from)) {
    merit('advance', 'Avança o peão passado.');
  }

  if (endgame && type === 'k' && fromCenter(move.to) < fromCenter(move.from)) {
    merit('king', 'Ativa o rei, que no final é uma peça forte.');
  }

  if (type === 'r' && !isCastle) {
    const behind = (['w', 'b'] as const).some((color) =>
      passed(after, color).some(
        (pawn) =>
          file(pawn) === file(move.to) &&
          (rank(pawn) - rank(move.to)) * (color === 'w' ? 1 : -1) > 0,
      ),
    );
    const open = !(['w', 'b'] as const).some((color) =>
      squaresOf(after, color, 'p').some((pawn) => file(pawn) === file(move.to)),
    );
    if (endgame && behind) {
      merit('behind', 'Põe a torre atrás do peão passado.');
    } else if (open && file(move.from) !== file(move.to)) {
      merit('file', 'Coloca a torre na coluna aberta.');
    }
  }

  if (moveNumber <= OPENING_MOVES) {
    if ((type === 'n' || type === 'b') && rank(move.from) === homeRank) {
      merit('develop', `Desenvolve ${PIECE_NAME[type]}.`);
    } else if (type === 'p' && CENTER.has(move.to)) {
      merit('center', 'Ocupa o centro.');
    }
  }

  const pawnsBefore = squaresOf(before, own, 'p');
  const pawnsAfter = squaresOf(after, own, 'p');
  const doubled = gained(doubledFiles(pawnsBefore), doubledFiles(pawnsAfter));
  if (doubled !== null) {
    flaw('doubled', `Deixa peões dobrados na coluna ${doubled}.`);
  }
  const lonely = gained(isolated(pawnsBefore), isolated(pawnsAfter));
  if (lonely !== null) {
    flaw('isolated', `Deixa o peão de ${lonely} isolado.`);
  }
  const theirs = gained(passed(before, opponent), passed(after, opponent));
  if (theirs !== null) {
    flaw('opponent-passed', `Dá ao adversário um peão passado em ${theirs}.`);
  }

  if (queenAlive && !endgame) {
    const king = squaresOf(before, own, 'k')[0];
    if (
      type === 'p' &&
      king !== undefined &&
      rank(king) === homeRank &&
      (file(king) <= 2 || file(king) >= 6) &&
      Math.abs(file(move.from) - file(king)) <= 1 &&
      Math.abs(rank(move.from) - homeRank) === 1
    ) {
      flaw('shield', 'Enfraquece o escudo de peões do rei.');
    }
    const rights = (fen: string) =>
      [...(fen.split(' ')[2] ?? '')].filter((letter) =>
        own === 'w' ? 'KQ'.includes(letter) : 'kq'.includes(letter),
      ).length;
    if (!isCastle && rights(move.fenBefore) > 0 && rights(move.fenAfter) === 0) {
      flaw('castling', 'Perde o direito de rocar.');
    }
  }

  if (moveNumber <= EARLY_MOVES && !move.isCapture) {
    if (type === 'q' && rank(move.from) === homeRank) {
      flaw('queen', 'Tira a dama cedo, e ela pode virar alvo.');
    }
    const atHome = [
      ...squaresOf(before, own, 'n'),
      ...squaresOf(before, own, 'b'),
    ].filter((square) => rank(square) === homeRank).length;
    if (
      (type === 'n' || type === 'b') &&
      rank(move.from) !== homeRank &&
      !move.san.endsWith('+') &&
      atHome >= 2
    ) {
      flaw('twice', 'Move de novo a mesma peça antes de desenvolver as outras.');
    }
  }

  return { merits, flaws };
}
