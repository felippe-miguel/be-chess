import { describe, expect, it } from 'vitest';

import type { Fen, San, Uci } from '@chesslab/chess-core';
import type { EngineLine } from '@chesslab/chess-engine';

import {
  alternativeWinDrop,
  buildCandidates,
  CANDIDATE_COUNT,
  formatLine,
  type CandidateMove,
} from './candidates.js';
import { winPercentFromCp } from './classification.js';
import { MATE_SCORE_CP } from './evaluation.js';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' as Fen;
/** Posicao com as pretas na vez, usada para checar o sinal (ADR-005). */
const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' as Fen;

function line(
  multipv: number,
  pv: readonly string[],
  cp: number,
  depth = 12,
): EngineLine {
  return { multipv, depth, score: { type: 'cp', value: cp }, pv: pv as readonly Uci[] };
}

describe('buildCandidates', () => {
  it('returns the lines in MultiPV order, with SAN and evaluation', () => {
    const candidates = buildCandidates(STARTING_FEN, [
      line(2, ['d2d4', 'd7d5'], 30),
      line(1, ['e2e4', 'e7e5'], 40),
      line(3, ['g1f3'], 20),
    ]);

    expect(candidates).toEqual([
      { rank: 1, uci: 'e2e4', san: 'e4', cpWhitePov: 40, continuationSan: ['e4', 'e5'] },
      { rank: 2, uci: 'd2d4', san: 'd4', cpWhitePov: 30, continuationSan: ['d4', 'd5'] },
      { rank: 3, uci: 'g1f3', san: 'Nf3', cpWhitePov: 20, continuationSan: ['Nf3'] },
    ]);
  });

  it('includes the full calculated variation in continuationSan, not just the first move', () => {
    const candidates = buildCandidates(STARTING_FEN, [
      line(1, ['e2e4', 'e7e5', 'g1f3', 'b8c6'], 40),
    ]);

    expect(candidates[0]?.continuationSan).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('truncates the continuation instead of showing the whole search depth', () => {
    const candidates = buildCandidates(STARTING_FEN, [
      line(
        1,
        // Cavalos indo e voltando: 20 lances legais.
        Array.from({ length: 5 }, () => ['g1f3', 'g8f6', 'f3g1', 'f6g8']).flat(),
        40,
      ),
    ]);

    expect(candidates[0]?.continuationSan).toHaveLength(16);
  });

  it('stops the continuation at the first move that no longer validates', () => {
    const candidates = buildCandidates(STARTING_FEN, [line(1, ['e2e4', 'lance'], 40)]);

    expect(candidates[0]?.continuationSan).toEqual(['e4']);
  });

  it('is empty without lines', () => {
    expect(buildCandidates(STARTING_FEN, [])).toEqual([]);
  });

  it('honours the limit', () => {
    const lines = [line(1, ['e2e4'], 40), line(2, ['d2d4'], 30), line(3, ['g1f3'], 20)];

    expect(buildCandidates(STARTING_FEN, lines, 2)).toHaveLength(2);
    expect(buildCandidates(STARTING_FEN, lines, 0)).toEqual([]);
    expect(buildCandidates(STARTING_FEN, lines)).toHaveLength(CANDIDATE_COUNT);
  });

  it('drops lines left behind at a shallower depth', () => {
    const candidates = buildCandidates(STARTING_FEN, [
      line(1, ['e2e4'], 40, 12),
      line(2, ['d2d4'], 30, 12),
      line(3, ['g1f3'], 20, 11),
    ]);

    expect(candidates.map((candidate) => candidate.uci)).toEqual(['e2e4', 'd2d4']);
  });

  it('renumbers the ranks after dropping a line', () => {
    const candidates = buildCandidates(STARTING_FEN, [
      line(1, [], 40),
      line(2, ['d2d4'], 30),
      line(3, ['g1f3'], 20),
    ]);

    expect(candidates.map((candidate) => candidate.rank)).toEqual([1, 2]);
    expect(candidates[0]?.san).toBe('d4');
  });

  it('drops a move that is not legal in the position', () => {
    const candidates = buildCandidates(STARTING_FEN, [
      line(1, ['e2e5'], 40),
      line(2, ['e2e4'], 30),
    ]);

    expect(candidates.map((candidate) => candidate.uci)).toEqual(['e2e4']);
  });

  it('drops an unparseable move instead of throwing', () => {
    expect(buildCandidates(STARTING_FEN, [line(1, ['lance'], 40)])).toEqual([]);
  });

  it('converts the score to the white point of view (ADR-005)', () => {
    const candidates = buildCandidates(BLACK_TO_MOVE, [line(1, ['e7e5'], 30)]);

    expect(candidates[0]).toEqual({
      rank: 1,
      uci: 'e7e5',
      san: 'e5',
      cpWhitePov: -30,
      continuationSan: ['e5'],
    });
  });

  it('keeps the SAN of a capture and of a check', () => {
    // Dama branca em h5 pode tomar o peao de f7 com xeque.
    const fen = 'rnbqkbnr/pppppppp/8/7Q/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1' as Fen;
    const candidates = buildCandidates(fen, [line(1, ['h5f7'], 400)]);

    expect(candidates[0]?.san).toBe('Qxf7+');
  });

  it('reports a mate line as a mate score', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/5PP1/8/PPPPP2P/RNBQKBNR b KQkq - 0 2' as Fen;
    const candidates = buildCandidates(fen, [
      { multipv: 1, depth: 12, score: { type: 'mate', value: 1 }, pv: ['d8h4'] as Uci[] },
    ]);

    expect(candidates[0]?.san).toBe('Qh4#');
    expect(candidates[0]?.cpWhitePov).toBe(-(MATE_SCORE_CP - 1));
  });

  it('does not leave the position mutated between candidates', () => {
    // Se o `undo` faltasse, o segundo candidato seria ilegal (nao e a vez das
    // brancas depois do primeiro lance) e sumiria da lista.
    const candidates = buildCandidates(STARTING_FEN, [
      line(1, ['e2e4'], 40),
      line(2, ['d2d4'], 30),
      line(3, ['g1f3'], 20),
    ]);

    expect(candidates).toHaveLength(3);
  });
});

describe('formatLine', () => {
  it('numbers the moves starting with white', () => {
    expect(formatLine(STARTING_FEN, ['e4', 'e5', 'Nf3', 'Nc6'])).toBe(
      '1. e4 e5 2. ♘f3 ♞c6',
    );
  });

  it('opens with an ellipsis when black moves first', () => {
    const fen = 'rnbqk1nr/pp1ppp1p/4P1p1/2p5/8/8/PPPP1PPP/RNBQK1NR b KQkq - 0 4' as Fen;
    expect(formatLine(fen, ['dxe6', 'Nf3', 'Bg7'])).toBe('4... dxe6 5. ♘f3 ♝g7');
  });

  it('keeps castling and check, and draws the promoted piece', () => {
    expect(formatLine(STARTING_FEN, ['O-O', 'O-O-O', 'exd8=Q+'])).toBe(
      '1. O-O O-O-O 2. exd8=♕+',
    );
  });

  it('is empty for an empty line', () => {
    expect(formatLine(STARTING_FEN, [])).toBe('');
  });
});

describe('alternativeWinDrop', () => {
  function candidate(rank: number, cpWhitePov: number): CandidateMove {
    return {
      rank,
      uci: 'e2e4' as Uci,
      san: 'e4' as San,
      cpWhitePov,
      continuationSan: ['e4'],
    };
  }

  it('measures the drop from the mover point of view for white', () => {
    expect(alternativeWinDrop([candidate(1, 120), candidate(2, -80)], 'w')).toBeCloseTo(
      winPercentFromCp(120) - winPercentFromCp(-80),
      10,
    );
  });

  it('measures the drop from the mover point of view for black', () => {
    // Brancas em -300 e vantagem das pretas: a segunda linha devolve a partida.
    expect(alternativeWinDrop([candidate(1, -300), candidate(2, 50)], 'b')).toBeCloseTo(
      winPercentFromCp(50) - winPercentFromCp(-300),
      10,
    );
  });

  it('returns null when there is no second line to compare against', () => {
    expect(alternativeWinDrop([], 'w')).toBeNull();
    expect(alternativeWinDrop([candidate(1, 120)], 'w')).toBeNull();
  });

  it('never reports a negative drop', () => {
    // Linhas fora de ordem seriam bug da engine ou do parser; o piso em zero
    // impede que isso vire `great` concedido a esmo.
    expect(alternativeWinDrop([candidate(1, -80), candidate(2, 120)], 'w')).toBe(0);
  });
});
