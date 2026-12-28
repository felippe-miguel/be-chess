import { describe, expect, it } from 'vitest';

import { chessRules } from '@bechess/chess-core';

import type { MoveClassification } from './classification.js';
import { MATE_SCORE_CP } from './evaluation.js';
import { replay } from './coach.js';
import { INSIGHTS, moveInsights } from './insights.js';
import type { MoveReview, PositionAnalysis } from './reviewModel.js';

interface Scenario {
  readonly fen: string;
  readonly played: string;
  /** O que a engine espera depois do lance jogado. */
  readonly reply?: string;
  /** A linha do melhor lance; sem ela, o jogado e o melhor. */
  readonly best?: string;
  readonly cpBefore?: number;
  readonly cpAfter?: number;
  readonly classification?: MoveClassification;
}

function play(fen: string, line: string) {
  const game = chessRules.createGame({ fen });
  return line.split(' ').map((san) => {
    const move = game.move(san);
    if (move === null) {
      throw new Error(`lance ilegal no cenario: ${san}`);
    }
    return move;
  });
}

function analysis(
  ply: number,
  fen: string,
  cpWhitePov: number,
  line: string | undefined,
): PositionAnalysis {
  const moves = line === undefined ? [] : play(fen, line);
  const first = moves[0];
  return {
    ply,
    fen,
    cpWhitePov,
    bestMove: first?.uci ?? null,
    candidates:
      first === undefined
        ? []
        : [
            {
              rank: 1,
              uci: first.uci,
              san: first.san,
              cpWhitePov,
              continuationSan: moves.map((move) => move.san),
            },
          ],
    depth: 12,
  };
}

function insightsOf(scenario: Scenario) {
  const { fen, cpBefore = 0, cpAfter = 0 } = scenario;
  const played = play(fen, scenario.played)[0];
  if (played === undefined) {
    throw new Error('cenario sem lance');
  }
  const before = analysis(0, fen, cpBefore, scenario.best ?? scenario.played);
  const playedBest = before.bestMove === played.uci;
  const review: MoveReview = {
    ply: 1,
    san: played.san,
    uci: played.uci,
    color: played.color,
    cpBefore,
    cpAfter,
    cpl: 0,
    bestMove: before.bestMove,
    playedBest,
    classification: scenario.classification ?? (playedBest ? 'best' : 'blunder'),
    accuracy: 50,
    opening: null,
  };
  return moveInsights(review, [
    before,
    analysis(1, played.fenAfter, cpAfter, scenario.reply),
  ]);
}

const ids = (scenario: Scenario) => insightsOf(scenario).map((insight) => insight.id);

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('moveInsights: ameaca ignorada', () => {
  // Caso real: a dama de e4 estava atacada pelo bispo e o cavalo se mexeu.
  const real: Scenario = {
    fen: 'r1b1k2r/pp1n1ppp/2n1p3/6B1/2PPq3/3B1N2/P4PPP/R2Q1RK1 b kq - 2 13',
    played: 'Nce5',
    reply: 'Bxe4 h6 dxe5 hxg5 Nxg5',
    best: 'Qg4',
    cpBefore: 362,
    cpAfter: 897,
    classification: 'mistake',
  };

  it('says the queen was left hanging and the threat ignored', () => {
    const found = insightsOf(real);
    expect(found.map((insight) => insight.id)).toEqual([
      'hanging-piece',
      'ignored-threat',
    ]);
    for (const { text } of found) {
      expect(text.toLowerCase()).toContain('a dama de e4');
    }
  });

  it('stays quiet when the evaluation does not confirm the loss', () => {
    const found = ids({ ...real, cpAfter: 370, classification: 'good' });
    expect(found).not.toContain('hanging-piece');
    expect(found).not.toContain('ignored-threat');
  });
});

describe('moveInsights: abertura', () => {
  it('notices development and the centre', () => {
    expect(ids({ fen: START, played: 'Nf3', reply: 'd5' })).toEqual(['developed']);
    expect(ids({ fen: START, played: 'e4', reply: 'e5' })).toEqual(['center']);
  });

  it('notices castling', () => {
    expect(ids({ fen: '4k3/8/8/8/8/8/5PPP/4K2R w K - 0 12', played: 'O-O' })).toContain(
      'castled',
    );
  });
});

describe('moveInsights: material e tatica', () => {
  it('names the fork and does not repeat it as material', () => {
    expect(
      ids({
        fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 20',
        played: 'Nc7+',
        reply: 'Kd7 Nxa8',
        cpBefore: 500,
        cpAfter: 500,
      }),
    ).toEqual(['fork']);
  });

  it('does not call a recapture a gain', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const [exd5, qxd5] = play(fen, 'exd5 Qxd5');
    const review: MoveReview = {
      ply: 2,
      san: 'Qxd5',
      uci: qxd5?.uci ?? '',
      color: 'b',
      cpBefore: 0,
      cpAfter: 0,
      cpl: 0,
      bestMove: qxd5?.uci ?? null,
      playedBest: true,
      classification: 'best',
      accuracy: 100,
      opening: null,
    };
    const found = moveInsights(review, [
      analysis(0, fen, 0, 'exd5'),
      analysis(1, exd5?.fenAfter ?? '', 0, 'Qxd5'),
      analysis(2, qxd5?.fenAfter ?? '', 0, 'Nc3'),
    ]);
    expect(found).toEqual([{ id: 'capture', text: 'Recaptura em d5.' }]);
  });
});

describe('moveInsights: mate e oportunidade', () => {
  it('notices an allowed mate', () => {
    expect(
      ids({
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
        played: 'g4',
        reply: 'Qh4#',
        best: 'Nc3',
        cpAfter: -(MATE_SCORE_CP - 1),
      }),
    ).toContain('allowed-mate');
  });

  it('notices a missed chance', () => {
    expect(
      ids({
        fen: '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 30',
        played: 'Ke2',
        reply: 'Qc4+',
        best: 'Rxd5',
        cpBefore: 500,
        cpAfter: -400,
      }),
    ).toContain('missed-chance');
  });

  it('notices checkmate and nothing else', () => {
    expect(
      ids({
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
        played: 'Qh4#',
      }),
    ).toEqual(['checkmate']);
  });
});

describe('moveInsights: defeito posicional', () => {
  // Dama cedo, com o melhor lance sendo outro.
  const early: Scenario = {
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    played: 'Qf3',
    reply: 'd6',
    best: 'Nf3',
    classification: 'mistake',
  };

  it('names the flaw of a moderate mistake', () => {
    expect(ids({ ...early, cpBefore: 30, cpAfter: -110 })).toEqual(['early-queen']);
  });

  it('does not blame a flaw for a collapse', () => {
    expect(
      ids({ ...early, cpBefore: 30, cpAfter: -600, classification: 'blunder' }),
    ).toEqual([]);
  });
});

const highlights = (scenario: Scenario) =>
  Object.fromEntries(
    insightsOf(scenario).map(({ id, highlight }) => [id, highlight ?? null]),
  );

describe('moveInsights: destaque', () => {
  it('points at the queen left hanging and at the capture', () => {
    const at = { squares: ['e4'], arrow: { from: 'd3', to: 'e4' } };
    expect(
      highlights({
        fen: 'r1b1k2r/pp1n1ppp/2n1p3/6B1/2PPq3/3B1N2/P4PPP/R2Q1RK1 b kq - 2 13',
        played: 'Nce5',
        reply: 'Bxe4 h6 dxe5 hxg5 Nxg5',
        best: 'Qg4',
        cpBefore: 362,
        cpAfter: 897,
        classification: 'mistake',
      }),
    ).toEqual({ 'hanging-piece': at, 'ignored-threat': at });
  });

  it('points at the targets of an own fork, without an arrow', () => {
    const found = highlights({
      fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 20',
      played: 'Nc7+',
      reply: 'Kd7 Nxa8',
      cpBefore: 500,
      cpAfter: 500,
    });
    expect(found['fork']?.arrow).toBeNull();
    expect([...(found['fork']?.squares ?? [])].sort()).toEqual(['a8', 'e8']);
  });

  it('points at the pieces of an allowed fork and at the move that makes it', () => {
    const found = highlights({
      fen: 'r3k3/7p/8/3N4/8/8/8/4K3 b - - 0 20',
      played: 'h6',
      reply: 'Nc7+ Kd7 Nxa8',
      best: 'Rc8',
      cpBefore: 0,
      cpAfter: 500,
    });
    expect(found['allowed-fork']?.arrow).toEqual({ from: 'd5', to: 'c7' });
    expect([...(found['allowed-fork']?.squares ?? [])].sort()).toEqual(['a8', 'e8']);
  });

  it('points at the king that is going to be mated', () => {
    const found = highlights({
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
      played: 'g4',
      reply: 'Qh4#',
      best: 'Nc3',
      cpAfter: -(MATE_SCORE_CP - 1),
    });
    expect(found['allowed-mate']).toEqual({
      squares: ['e1'],
      arrow: { from: 'd8', to: 'h4' },
    });
  });

  it('shows nothing for a chance that belongs to the previous position', () => {
    const found = highlights({
      fen: '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 30',
      played: 'Ke2',
      reply: 'Qc4+',
      best: 'Rxd5',
      cpBefore: 500,
      cpAfter: -400,
    });
    expect(found['missed-chance']).toBeNull();
  });
});

describe('moveInsights: xeque nao e resgate', () => {
  it('does not call a piece saved because the check delays the capture', () => {
    // A torre de a1 segue atacada pelo bispo; Te2 so ganha um tempo.
    expect(
      ids({ fen: '4k3/8/8/8/3b4/8/6RK/N7 w - - 0 30', played: 'Re2+', reply: 'Be3' }),
    ).not.toContain('defended');
  });
});

describe('moveInsights: cache', () => {
  it('returns the same list for the same analyses', () => {
    const [e4] = play(START, 'e4');
    const analyses = [
      analysis(0, START, 0, 'e4'),
      analysis(1, e4?.fenAfter ?? '', 0, 'e5'),
    ];
    const review = {
      ply: 1,
      san: 'e4',
      color: 'w',
      classification: 'best',
    } as MoveReview;
    expect(moveInsights(review, analyses)).toBe(moveInsights(review, analyses));
  });
});

describe('moveInsights: destaque', () => {
  it('keeps the arrow when the reply was already read in an earlier line', () => {
    // A linha do lance anterior passa pela mesma captura, em outro ply.
    replay('r1b1k2r/pp1n1ppp/2n1p3/3q2B1/2PP4/5N2/4BPPP/R2Q1RK1 b kq - 0 12', [
      'Qe4',
      'Bd3',
      'Nce5',
      'Bxe4',
    ]);
    const [hanging] = insightsOf({
      fen: 'r1b1k2r/pp1n1ppp/2n1p3/6B1/2PPq3/3B1N2/5PPP/R2Q1RK1 b kq - 2 13',
      played: 'Nce5',
      reply: 'Bxe4 h6 dxe5 hxg5 Nxg5',
      best: 'Qg4',
      cpBefore: 362,
      cpAfter: 897,
      classification: 'mistake',
    });
    expect(hanging).toMatchObject({
      id: 'hanging-piece',
      highlight: { squares: ['e4'], arrow: { from: 'd3', to: 'e4' } },
    });
  });
});

describe('moveInsights: contrato', () => {
  it('only returns ids defined in INSIGHTS', () => {
    const found = ids({ fen: START, played: 'Nf3', reply: 'd5' });
    expect(found.every((id) => id in INSIGHTS)).toBe(true);
  });

  it('returns nothing without analysis', () => {
    const review = { ply: 1, san: 'e4' } as MoveReview;
    expect(moveInsights(review, [])).toEqual([]);
  });
});
