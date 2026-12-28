import { describe, expect, it } from 'vitest';

import { chessRules } from '@bechess/chess-core';
import type { AppliedMove } from '@bechess/chess-core';

import type { CandidateMove } from './candidates.js';
import { explainMove } from './coach.js';
import { MATE_SCORE_CP } from './evaluation.js';
import { labelsByPly, mentorCategory } from './mentor.js';
import {
  buildMoveReviews,
  type MoveReview,
  type PositionAnalysis,
} from './reviewModel.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface Turn {
  readonly san: string;
  /** Avaliacao que o lance deixa, convencao das brancas. */
  readonly cp: number;
  /** Linha do melhor lance no lugar deste; ausente, o jogado foi o melhor. */
  readonly best?: string;
  /** Linha que a engine espera depois do lance. */
  readonly reply?: string;
  /** Avaliacao da segunda melhor linha antes do lance. */
  readonly secondCp?: number;
}

function movesOf(fen: string, line: string): readonly AppliedMove[] {
  const game = chessRules.createGame({ fen });
  return line.split(' ').map((san) => {
    const applied = game.move(san);
    if (applied === null) {
      throw new Error(`lance ilegal no cenario: ${san}`);
    }
    return applied;
  });
}

function candidate(fen: string, line: string, cpWhitePov: number): CandidateMove {
  const moves = movesOf(fen, line);
  const first = moves[0]!;
  return {
    rank: 1,
    uci: first.uci,
    san: first.san,
    cpWhitePov,
    continuationSan: moves.map((move) => move.san),
  };
}

/** Monta as analises da sequencia e devolve as avaliacoes, como a tela faz. */
function play(fen: string, cp: number, turns: readonly Turn[]) {
  const history = movesOf(fen, turns.map((turn) => turn.san).join(' '));
  const analyses: PositionAnalysis[] = [];
  for (let ply = 0; ply <= turns.length; ply += 1) {
    const position = ply === 0 ? history[0]!.fenBefore : history[ply - 1]!.fenAfter;
    const cpWhitePov = ply === 0 ? cp : turns[ply - 1]!.cp;
    const next = turns[ply];
    const reply = ply === 0 ? undefined : turns[ply - 1]!.reply;
    const candidates =
      next === undefined
        ? reply === undefined
          ? []
          : [candidate(position, reply, cpWhitePov)]
        : [candidate(position, next.best ?? reply ?? next.san, cpWhitePov)];
    if (next?.secondCp !== undefined) {
      const other = chessRules
        .createGame({ fen: position })
        .legalMoves()
        .find((move) => move.san !== next.san)!;
      candidates.push({ ...candidate(position, other.san, next.secondCp), rank: 2 });
    }
    analyses.push({
      ply,
      fen: position,
      cpWhitePov,
      bestMove: candidates[0]?.uci ?? null,
      candidates,
      depth: 12,
    });
  }
  const reviews = buildMoveReviews(history, analyses);
  return { reviews, analyses };
}

/** A categoria do ultimo lance da sequencia. */
function categoryOf(fen: string, cp: number, ...turns: Turn[]) {
  const { reviews, analyses } = play(fen, cp, turns);
  return mentorCategory(reviews.at(-1)!, analyses);
}

/** Posicao sem nada pendurado, para os casos decididos so pela avaliacao. */
const QUIET = '4k3/pppp4/8/8/8/8/PPPP4/4K3 w - - 0 1';

describe('mentorCategory: material perdido', () => {
  const FEN = 'r1b1k2r/pp1n1ppp/2n1p3/6B1/2PPq3/3B1N2/P4PPP/R2Q1RK1 b kq - 2 13';

  it('calls losing the queen a disaster and explains it', () => {
    const { reviews, analyses } = play(FEN, 362, [
      {
        san: 'Nce5',
        cp: 897,
        best: 'Qg4 Bc2 h6 Be3 O-O Qd3 Qh5',
        reply: 'Bxe4 h6 dxe5 hxg5 Nxg5 f6',
      },
    ]);
    const review = reviews[0]!;
    expect(mentorCategory(review, analyses)).toBe('disaster');
    expect(explainMove(review, analyses, 'disaster')?.reason).toBe(
      'Deixa a dama de e4 sem defesa: ♗xe4 ganha a peça.',
    );
  });

  const HANGING = '3rk3/8/8/8/8/5N2/8/3QK3 w - - 0 1';

  it('calls losing the queen a disaster even when still far ahead', () => {
    // +18 para +9: o teto de `clampCp` esconderia a perda.
    expect(
      categoryOf('3rk3/8/8/8/8/8/Q7/QQ4K1 w - - 0 1', 3000, {
        san: 'Qd5',
        cp: 2100,
        best: 'Kf2',
        reply: 'Rxd5',
      }),
    ).toBe('disaster');
  });

  it('does not punish a sacrifice the evaluation compensates', () => {
    expect(
      categoryOf(HANGING, 500, {
        san: 'Qd4',
        cp: 480,
        best: 'Ke2',
        reply: 'Rxd4 Nxd4',
      }),
    ).toBe('solid');
  });

  it('does not take a knight and a pawn for a rook', () => {
    // Cai o cavalo e depois o peao: 400 no total, sem torre nem dama.
    expect(
      categoryOf('3rk3/8/8/8/8/1P3N2/8/6K1 w - - 0 1', -700, {
        san: 'Nd4',
        cp: -1150,
        best: 'Kf2',
        reply: 'Rxd4 Kf2 Rd3 Ke2 Rxb3',
      }),
    ).toBe('slip');
  });

  it('calls a confirmed minor piece loss at least a slip', () => {
    // Perda grande em posicao decidida: a chance de vitoria quase nao muda.
    expect(
      categoryOf('3rk3/8/8/8/8/5N2/8/6K1 w - - 0 1', -700, {
        san: 'Nd4',
        cp: -1000,
        best: 'Kf2',
        reply: 'Rxd4',
      }),
    ).toBe('slip');
  });
});

describe('mentorCategory: avaliacao', () => {
  it('calls close alternatives both solid', () => {
    expect(categoryOf(QUIET, 30, { san: 'd4', cp: 20, best: 'd3' })).toBe('solid');
    expect(categoryOf(QUIET, 30, { san: 'c3', cp: -10, best: 'd3' })).toBe('solid');
  });

  it('keeps a light inaccuracy solid, without talking about a mistake', () => {
    const { reviews, analyses } = play(QUIET, 80, [{ san: 'c3', cp: 0, best: 'd4' }]);
    const review = reviews[0]!;
    expect(review.classification).toBe('inaccuracy');
    expect(mentorCategory(review, analyses)).toBe('solid');
    expect(explainMove(review, analyses, 'solid')?.reason).not.toContain(
      'Piora a posição',
    );
  });

  it('separates slip from disaster by the chance thrown away', () => {
    expect(categoryOf(QUIET, 0, { san: 'c3', cp: -160, best: 'd4' })).toBe('slip');
    expect(categoryOf(QUIET, 0, { san: 'c3', cp: -300, best: 'd4' })).toBe('disaster');
  });

  it('calls giving back the gift a slip', () => {
    expect(
      categoryOf(
        QUIET,
        0,
        { san: 'd3', cp: -400, best: 'd4' },
        { san: 'd6', cp: 0, best: 'd5' },
      ),
    ).toBe('slip');
  });

  it('calls allowing mate a disaster, however lost the game was', () => {
    expect(
      categoryOf(QUIET, -1500, { san: 'c3', cp: -(MATE_SCORE_CP - 3), best: 'd4' }),
    ).toBe('disaster');
  });

  it('never blames the best move, even when mate becomes visible after it', () => {
    expect(
      categoryOf(QUIET, -1200, { san: 'd3', cp: -(MATE_SCORE_CP - 6), best: 'd3' }),
    ).toBe('best');
  });

  it('calls stalemating a won game a disaster, even right after a gift', () => {
    expect(
      categoryOf(
        '7k/8/5K2/6Q1/8/8/8/8 b - - 0 1',
        0,
        { san: 'Kh7', cp: 900, best: 'Kh7' },
        { san: 'Qg6+', cp: 900, best: 'Qg6+' },
        { san: 'Kh8', cp: 900 },
        { san: 'Qf7', cp: 0, best: 'Qg7#' },
      ),
    ).toBe('disaster');
  });
});

describe('mentorCategory: rotulos herdados', () => {
  const rated = (classification: MoveReview['classification']) =>
    mentorCategory(
      { ...play(QUIET, 0, [{ san: 'd3', cp: 0 }]).reviews[0]!, classification },
      [],
    );

  it('maps the classic label when nothing went wrong', () => {
    expect(rated('brilliant')).toBe('legendary');
    expect(rated('great')).toBe('outstanding');
    expect(rated('best')).toBe('best');
    expect(rated('excellent')).toBe('solid');
    expect(rated('tricky')).toBe('solid');
  });

  it('never blames a forced or book move', () => {
    const { reviews, analyses } = play(START, 0, [{ san: 'f3', cp: -900, best: 'e4' }]);
    const rate = (classification: MoveReview['classification']) =>
      mentorCategory({ ...reviews[0]!, classification }, analyses);
    expect(rate('forced')).toBe('solid');
    expect(rate('book')).toBe('book');
  });

  it('labels every move in the chosen mode', () => {
    const { reviews, analyses } = play(QUIET, 0, [{ san: 'd3', cp: 0 }]);
    expect(labelsByPly('classic', reviews, analyses).get(1)).toBe('best');
    expect(labelsByPly('mentor', reviews, analyses).get(1)).toBe('best');
  });
});
