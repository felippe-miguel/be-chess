import { describe, expect, it } from 'vitest';

import type { AppliedMove, Fen, San, Uci } from '@chesslab/chess-core';

import type { CandidateMove } from './candidates.js';
import { winPercentFromCp } from './classification.js';
import { MATE_SCORE_CP } from './evaluation.js';
import {
  analysisAtPly,
  buildMoveReviews,
  onlyLegalMovePlies,
  evalBarWhiteShare,
  formatEvaluation,
  graphGeometry,
  graphMarkers,
  keepValidAnalyses,
  moveVerdicts,
  nextPositionToAnalyze,
  evalBarReading,
  positionsToAnalyze,
  shouldAutoAnalyze,
  summarizeReviews,
  withAnalysis,
  worstMoves,
  type PositionAnalysis,
} from './reviewModel.js';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' as Fen;

/**
 * `AppliedMove` tem muitos campos que o review nao le; este builder mantem os
 * testes focados no que importa (ply, cor, uci e os dois FENs).
 */
function move(
  ply: number,
  uci: string,
  san: string,
  options: { isCheckmate?: boolean } = {},
): AppliedMove {
  const color = ply % 2 === 1 ? 'w' : 'b';
  return {
    ply,
    from: 'e2',
    to: 'e4',
    uci: uci as Uci,
    san,
    piece: 'p',
    color,
    isCapture: false,
    isEnPassant: false,
    isCastle: false,
    isCheck: false,
    isCheckmate: options.isCheckmate ?? false,
    fenBefore: `fen-before-${ply}` as Fen,
    fenAfter: `fen-after-${ply}` as Fen,
  } as AppliedMove;
}

function analysis(
  ply: number,
  cpWhitePov: number,
  bestMove: string | null = 'e2e4',
  candidates: readonly CandidateMove[] = [],
): PositionAnalysis {
  return {
    ply,
    fen: `fen-${ply}` as Fen,
    cpWhitePov,
    bestMove: bestMove as Uci | null,
    candidates,
    depth: 12,
  };
}

/** As duas melhores linhas de uma posicao, so com o que o `great` le. */
function twoLines(bestCp: number, secondCp: number): readonly CandidateMove[] {
  return [
    {
      rank: 1,
      uci: 'e2e4' as Uci,
      san: 'e4' as San,
      cpWhitePov: bestCp,
      continuationSan: ['e4'],
    },
    {
      rank: 2,
      uci: 'd2d4' as Uci,
      san: 'd4' as San,
      cpWhitePov: secondCp,
      continuationSan: ['d4'],
    },
  ];
}

describe('positionsToAnalyze', () => {
  it('returns only the initial position for a game with no moves', () => {
    const positions = positionsToAnalyze(STARTING_FEN, []);
    expect(positions).toEqual([{ ply: 0, fen: STARTING_FEN, mateDelivered: false }]);
  });

  it('returns N+1 positions for N moves (ADR-006)', () => {
    const history = [
      move(1, 'e2e4', 'e4'),
      move(2, 'e7e5', 'e5'),
      move(3, 'g1f3', 'Nf3'),
    ];
    expect(positionsToAnalyze(STARTING_FEN, history)).toHaveLength(history.length + 1);
  });

  it('chains each position as the result of the previous move', () => {
    const history = [move(1, 'e2e4', 'e4'), move(2, 'e7e5', 'e5')];
    expect(positionsToAnalyze(STARTING_FEN, history)).toEqual([
      { ply: 0, fen: 'fen-before-1', mateDelivered: false },
      { ply: 1, fen: 'fen-after-1', mateDelivered: false },
      { ply: 2, fen: 'fen-after-2', mateDelivered: false },
    ]);
  });

  it('prefers fenBefore of the first move over initialFen', () => {
    const [first] = positionsToAnalyze(STARTING_FEN, [move(1, 'e2e4', 'e4')]);
    expect(first?.fen).toBe('fen-before-1');
  });

  it('marks the position created by a checkmating move', () => {
    const history = [
      move(1, 'e2e4', 'e4'),
      move(2, 'd8h4', 'Qh4#', { isCheckmate: true }),
    ];
    const positions = positionsToAnalyze(STARTING_FEN, history);
    expect(positions[2]?.mateDelivered).toBe(true);
    expect(positions[1]?.mateDelivered).toBe(false);
  });
});

describe('buildMoveReviews', () => {
  it('pairs each move with the positions before and after it', () => {
    const history = [move(1, 'e2e4', 'e4'), move(2, 'e7e5', 'e5')];
    const analyses = [analysis(0, 20), analysis(1, 30), analysis(2, 10)];

    const reviews = buildMoveReviews(history, analyses);

    expect(reviews).toHaveLength(2);
    expect(reviews[0]).toMatchObject({ ply: 1, cpBefore: 20, cpAfter: 30, color: 'w' });
    expect(reviews[1]).toMatchObject({ ply: 2, cpBefore: 30, cpAfter: 10, color: 'b' });
  });

  it('computes CPL from the perspective of whoever moved', () => {
    const history = [move(1, 'e2e4', 'e4'), move(2, 'e7e5', 'e5')];
    // Brancas: 100 -> 40 (perdem 60). Pretas: 40 -> 90 (perdem 50).
    const analyses = [analysis(0, 100), analysis(1, 40), analysis(2, 90)];

    const reviews = buildMoveReviews(history, analyses);

    expect(reviews[0]?.cpl).toBe(60);
    expect(reviews[1]?.cpl).toBe(50);
  });

  it('flags the move that matches the engine best move', () => {
    const history = [move(1, 'e2e4', 'e4'), move(2, 'e7e5', 'e5')];
    const analyses = [analysis(0, 0, 'e2e4'), analysis(1, 0, 'c7c5'), analysis(2, 0)];

    const reviews = buildMoveReviews(history, analyses);

    expect(reviews[0]?.playedBest).toBe(true);
    expect(reviews[1]?.playedBest).toBe(false);
  });

  it('reads great from the gap between the two best lines of the position', () => {
    const history = [move(1, 'e2e4', 'e4')];
    // A engine aponta e2e4 valendo +120; a segunda linha cai para -80.
    const analyses = [analysis(0, 120, 'e2e4', twoLines(120, -80)), analysis(1, 120)];

    const reviews = buildMoveReviews(history, analyses);

    expect(reviews[0]?.classification).toBe('great');
  });

  it('keeps calling the best move best when the analysis had no second line', () => {
    const history = [move(1, 'e2e4', 'e4')];
    const analyses = [analysis(0, 120, 'e2e4'), analysis(1, 120)];

    const reviews = buildMoveReviews(history, analyses);

    expect(reviews[0]?.classification).toBe('best');
  });

  it('skips moves whose positions were not analyzed, instead of inventing numbers', () => {
    const history = [
      move(1, 'e2e4', 'e4'),
      move(2, 'e7e5', 'e5'),
      move(3, 'g1f3', 'Nf3'),
    ];
    // Analise interrompida: a posicao do ply 3 nunca chegou.
    const analyses = [analysis(0, 0), analysis(1, 0), analysis(2, 0)];

    const reviews = buildMoveReviews(history, analyses);

    expect(reviews.map((review) => review.ply)).toEqual([1, 2]);
  });

  it('returns nothing when there are no analyses at all', () => {
    expect(buildMoveReviews([move(1, 'e2e4', 'e4')], [])).toEqual([]);
  });
});

describe('evalBarReading', () => {
  it('reads the analysis of the displayed ply when it is ready', () => {
    const reading = evalBarReading([analysis(0, 10), analysis(1, 120)], 1);

    expect(reading).toEqual({ cpWhitePov: 120, isStale: false });
  });

  it('holds the previous evaluation while the current one is being measured', () => {
    // E o caso do review ao vivo: o lance 2 ja esta na tela e a analise dele
    // chega um segundo depois. Esvaziar a barra nesse intervalo a fazia
    // piscar a cada lance.
    const reading = evalBarReading([analysis(0, 10), analysis(1, 120)], 2);

    expect(reading).toEqual({ cpWhitePov: 120, isStale: true });
  });

  it('never borrows the evaluation of a later ply', () => {
    // Navegar para tras num review incompleto nao pode mostrar o futuro.
    const reading = evalBarReading([analysis(3, 400)], 1);

    expect(reading).toEqual({ cpWhitePov: null, isStale: false });
  });

  it('holds the nearest earlier ply, not the first one analyzed', () => {
    const reading = evalBarReading(
      [analysis(0, 10), analysis(1, 120), analysis(2, 80)],
      5,
    );

    expect(reading).toEqual({ cpWhitePov: 80, isStale: true });
  });

  it('is empty when nothing was analyzed at all', () => {
    expect(evalBarReading([], 3)).toEqual({ cpWhitePov: null, isStale: false });
  });
});

describe('shouldAutoAnalyze', () => {
  const BASE = {
    enabled: true,
    status: 'idle',
    historyLength: 4,
    done: 2,
    total: 5,
  } as const;

  it('starts when there is something pending and the toggle is on', () => {
    expect(shouldAutoAnalyze(BASE)).toBe(true);
  });

  it('does nothing with the toggle off', () => {
    expect(shouldAutoAnalyze({ ...BASE, enabled: false })).toBe(false);
  });

  it('does not stack a second run over the one already running', () => {
    expect(shouldAutoAnalyze({ ...BASE, status: 'running' })).toBe(false);
  });

  it('does not reanalyze a game that is already fully analyzed', () => {
    expect(shouldAutoAnalyze({ ...BASE, done: 5, total: 5 })).toBe(false);
  });

  it('respects an interrupted analysis until the next move', () => {
    // `cancel()` deixa o status em `done` com posicoes pendentes: religar ali
    // desfaria o clique em "Interromper".
    expect(shouldAutoAnalyze({ ...BASE, status: 'done' })).toBe(false);
  });

  it('does not retry an engine that failed, to avoid looping on the failure', () => {
    expect(shouldAutoAnalyze({ ...BASE, status: 'failed' })).toBe(false);
  });

  it('has nothing to analyze in a game with no moves', () => {
    expect(shouldAutoAnalyze({ ...BASE, historyLength: 0, done: 0, total: 1 })).toBe(
      false,
    );
  });
});

describe('summarizeReviews', () => {
  it('averages CPL per side', () => {
    const history = [
      move(1, 'e2e4', 'e4'),
      move(2, 'e7e5', 'e5'),
      move(3, 'g1f3', 'Nf3'),
      move(4, 'b8c6', 'Nc6'),
    ];
    // Brancas perdem 0 e 100 (media 50); pretas perdem 20 e 40 (media 30).
    const analyses = [
      analysis(0, 0),
      analysis(1, 0),
      analysis(2, 20),
      analysis(3, -80),
      analysis(4, -40),
    ];

    const summary = summarizeReviews(buildMoveReviews(history, analyses));

    expect(summary.white).toMatchObject({ moves: 2, averageCpl: 50 });
    expect(summary.black).toMatchObject({ moves: 2, averageCpl: 30 });
  });

  it('counts best moves per side', () => {
    const history = [move(1, 'e2e4', 'e4'), move(2, 'e7e5', 'e5')];
    const analyses = [analysis(0, 0, 'e2e4'), analysis(1, 0, 'c7c5'), analysis(2, 0)];

    const summary = summarizeReviews(buildMoveReviews(history, analyses));

    expect(summary.white.bestMoves).toBe(1);
    expect(summary.black.bestMoves).toBe(0);
  });

  it('reports zeroes for a side with no moves', () => {
    const analyses = [analysis(0, 0), analysis(1, 0)];
    const summary = summarizeReviews(buildMoveReviews([move(1, 'e2e4', 'e4')], analyses));

    expect(summary.black).toMatchObject({
      moves: 0,
      averageCpl: 0,
      bestMoves: 0,
      accuracy: 0,
    });
  });
});

describe('worstMoves', () => {
  const history = [
    move(1, 'e2e4', 'e4'),
    move(2, 'e7e5', 'e5'),
    move(3, 'g1f3', 'Nf3'),
    move(4, 'b8c6', 'Nc6'),
  ];
  // CPL: ply 1 = 0, ply 2 = 300, ply 3 = 150, ply 4 = 0.
  const analyses = [
    analysis(0, 0),
    analysis(1, 0),
    analysis(2, 300),
    analysis(3, 150),
    analysis(4, 150),
  ];

  it('orders by loss, worst first', () => {
    const worst = worstMoves(buildMoveReviews(history, analyses), 2);
    expect(worst.map((review) => review.ply)).toEqual([2, 3]);
  });

  it('never includes moves with no loss', () => {
    const worst = worstMoves(buildMoveReviews(history, analyses), 10);
    expect(worst.every((review) => review.cpl > 0)).toBe(true);
  });

  it('is empty for a flawless game', () => {
    const flawless = [analysis(0, 0), analysis(1, 0), analysis(2, 0)];
    const reviews = buildMoveReviews(history.slice(0, 2), flawless);
    expect(worstMoves(reviews, 3)).toEqual([]);
  });
});

describe('graphGeometry', () => {
  it('puts an equal position on the zero line', () => {
    const geometry = graphGeometry([analysis(0, 0), analysis(1, 0)], 100, 40);
    expect(geometry.zeroY).toBe(20);
    expect(geometry.points.map((point) => point.y)).toEqual([20, 20]);
  });

  it('draws a white advantage above the zero line', () => {
    const geometry = graphGeometry([analysis(0, 300)], 100, 40);
    expect(geometry.points[0]?.y).toBeLessThan(geometry.zeroY);
  });

  it('draws a black advantage below the zero line', () => {
    const geometry = graphGeometry([analysis(0, -300)], 100, 40);
    expect(geometry.points[0]?.y).toBeGreaterThan(geometry.zeroY);
  });

  it('uses the win chance as height, so a decided game stays near the edge', () => {
    const geometry = graphGeometry(
      [analysis(0, MATE_SCORE_CP), analysis(1, 500)],
      100,
      40,
    );
    expect(geometry.points[0]?.y).toBe(0);
    expect(geometry.points[1]?.y).toBeCloseTo(40 * (1 - winPercentFromCp(500) / 100), 10);
  });

  it('spreads the positions evenly across the width', () => {
    const geometry = graphGeometry(
      [analysis(0, 0), analysis(1, 0), analysis(2, 0)],
      100,
      40,
    );
    expect(geometry.points.map((point) => point.x)).toEqual([0, 50, 100]);
  });

  it('closes the area under the curve at the bottom of the graph', () => {
    const geometry = graphGeometry([analysis(0, 0), analysis(1, MATE_SCORE_CP)], 100, 40);
    expect(geometry.area).toBe('0,40 0,20 100,0 100,40');
  });

  it('handles an empty analysis without dividing by zero', () => {
    expect(graphGeometry([], 100, 40)).toEqual({ points: [], zeroY: 20, area: '' });
  });

  it('keeps a single position at the left edge', () => {
    const geometry = graphGeometry([analysis(0, 0)], 100, 40);
    expect(geometry.points[0]?.x).toBe(0);
  });
});

describe('formatEvaluation', () => {
  it('formats a white advantage with a plus sign', () => {
    expect(formatEvaluation(140)).toBe('+1.4');
  });

  it('formats a black advantage with a minus sign', () => {
    expect(formatEvaluation(-35)).toBe('-0.3');
  });

  it('formats an equal position without a sign', () => {
    expect(formatEvaluation(0)).toBe('0.0');
  });

  it('formats mate for white', () => {
    expect(formatEvaluation(MATE_SCORE_CP - 3)).toBe('M3');
  });

  it('formats mate against white', () => {
    expect(formatEvaluation(-(MATE_SCORE_CP - 3))).toBe('-M3');
  });

  it('formats a mate already on the board', () => {
    expect(formatEvaluation(-MATE_SCORE_CP)).toBe('#');
  });

  it('does not mistake a huge material advantage for mate', () => {
    expect(formatEvaluation(1_000)).toBe('+10.0');
  });
});

describe('graphMarkers', () => {
  const history = [move(1, 'e2e4', 'e4'), move(2, 'e7e5', 'e5'), move(3, 'g1f3', 'Nf3')];
  // Brancas: erro grave no ply 1, imprecisao no 3. Pretas: nada no 2.
  const analyses = [
    analysis(0, 0, 'd2d4'),
    analysis(1, -400, 'e7e5'),
    analysis(2, -400, 'd2d4'),
    analysis(3, -480),
  ];

  it('marks only the moves that decided the game, on top of the curve', () => {
    const { points } = graphGeometry(analyses, 90, 40);
    const markers = graphMarkers(points, buildMoveReviews(history, analyses));

    expect(markers).toEqual([
      { ply: 1, x: points[1]?.x, y: points[1]?.y, classification: 'blunder' },
    ]);
  });

  it('skips a move whose position is not on the graph', () => {
    const { points } = graphGeometry(analyses.slice(0, 1), 90, 40);
    expect(graphMarkers(points, buildMoveReviews(history, analyses))).toEqual([]);
  });
});

describe('evalBarWhiteShare', () => {
  it('coloca o equilibrio no meio da barra', () => {
    expect(evalBarWhiteShare(0)).toBe(0.5);
  });

  it('so encosta nas pontas com mate', () => {
    expect(evalBarWhiteShare(MATE_SCORE_CP)).toBe(1);
    expect(evalBarWhiteShare(-MATE_SCORE_CP)).toBe(0);
    expect(evalBarWhiteShare(MATE_SCORE_CP - 5)).toBe(1);
    expect(evalBarWhiteShare(3_000)).toBeLessThan(1);
    expect(evalBarWhiteShare(-3_000)).toBeGreaterThan(0);
  });

  it('e simetrica e monotonica', () => {
    expect(evalBarWhiteShare(500)).toBeCloseTo(1 - evalBarWhiteShare(-500), 10);
    expect(evalBarWhiteShare(200)).toBeGreaterThan(evalBarWhiteShare(100));
  });

  it('concorda com o grafico na mesma avaliacao', () => {
    // A barra e a leitura do grafico no ply exibido: a fatia das brancas tem
    // de ser a mesma coisa que a altura do ponto, so invertida (no SVG o eixo
    // Y cresce para baixo).
    const height = 100;
    const analyses: PositionAnalysis[] = [
      {
        ply: 0,
        fen: 'x' as Fen,
        cpWhitePov: 300,
        bestMove: null,
        candidates: [],
        depth: 12,
      },
    ];
    const { points } = graphGeometry(analyses, 10, height);
    const point = points[0];

    expect(point).toBeDefined();
    expect(1 - (point?.y ?? 0) / height).toBeCloseTo(evalBarWhiteShare(300), 10);
  });
});

describe('analysisAtPly', () => {
  const analyses: PositionAnalysis[] = [
    {
      ply: 0,
      fen: 'a' as Fen,
      cpWhitePov: 10,
      bestMove: null,
      candidates: [],
      depth: 12,
    },
    {
      ply: 2,
      fen: 'b' as Fen,
      cpWhitePov: -20,
      bestMove: null,
      candidates: [],
      depth: 12,
    },
  ];

  it('acha pelo ply, nao pela posicao na lista', () => {
    expect(analysisAtPly(analyses, 2)?.cpWhitePov).toBe(-20);
  });

  it('devolve undefined para ply ainda nao analisado', () => {
    expect(analysisAtPly(analyses, 1)).toBeUndefined();
    expect(analysisAtPly([], 0)).toBeUndefined();
  });
});

describe('onlyLegalMovePlies', () => {
  // Rei branco em h1 sem nenhuma outra peca; a torre preta em g2 esta
  // indefesa e cobre a coluna g e a segunda fileira, entao Kxg2 e o unico
  // lance possivel.
  const SINGLE_REPLY_FEN = 'k7/8/8/8/8/8/6r1/7K w - - 0 1' as Fen;

  function moveFrom(ply: number, fenBefore: Fen): AppliedMove {
    return { ...move(ply, 'h1g2', 'Kxg2'), fenBefore };
  }

  it('finds the ply whose previous position had a single legal move', () => {
    const plies = onlyLegalMovePlies([moveFrom(1, SINGLE_REPLY_FEN)]);

    expect([...plies]).toEqual([1]);
  });

  it('leaves out a position with several legal moves', () => {
    const plies = onlyLegalMovePlies([moveFrom(1, STARTING_FEN)]);

    expect(plies.size).toBe(0);
  });
});

describe('buildMoveReviews classification', () => {
  it('labels each move and feeds the forced plies through', () => {
    const history = [move(1, 'e2e4', 'e4'), move(2, 'g8f6', 'Nf6')];
    const analyses = [analysis(0, 0), analysis(1, 0, 'e2e4'), analysis(2, -600)];

    const reviews = buildMoveReviews(history, analyses, {
      forcedPlies: new Set([2]),
    });

    // Ply 1 jogou o lance que a engine apontou; ply 2 so tinha um lance
    // legal, entao a perda de 600 cp nao vira erro.
    expect(reviews.map((review) => review.classification)).toEqual(['best', 'forced']);
  });

  it('feeds the opening lines through and carries them on the review', () => {
    const history = [move(1, 'e2e4', 'e4'), move(2, 'c7c5', 'c5')];
    const analyses = [analysis(0, 0, 'd2d4'), analysis(1, -300), analysis(2, 0)];
    const sicilian = { eco: 'B20', name: 'Sicilian Defense' };

    const reviews = buildMoveReviews(history, analyses, {
      openingsByPly: new Map([[1, sicilian]]),
    });

    // Ply 1 esta na teoria, entao a perda de 300 cp nao vira erro grave; ply 2
    // ja esta fora da base e volta a ser julgado pelo CPL.
    expect(reviews[0]?.classification).toBe('book');
    expect(reviews[0]?.opening).toEqual(sicilian);
    expect(reviews[1]?.classification).not.toBe('book');
    expect(reviews[1]?.opening).toBeNull();
  });

  it('classifies without forced plies when none are given', () => {
    const history = [move(1, 'e2e4', 'e4')];
    const analyses = [analysis(0, 0, 'd2d4'), analysis(1, -400)];

    const reviews = buildMoveReviews(history, analyses);

    expect(reviews[0]?.classification).toBe('blunder');
    expect(reviews[0]?.accuracy).toBeLessThan(100);
  });

  it('reports accuracy and counts per side', () => {
    const history = [move(1, 'e2e4', 'e4'), move(2, 'g8f6', 'Nf6')];
    const analyses = [analysis(0, 0, 'e2e4'), analysis(1, 0, 'g8f6'), analysis(2, 0)];

    const summary = summarizeReviews(buildMoveReviews(history, analyses));

    expect(summary.white.counts.best).toBe(1);
    expect(summary.black.counts.best).toBe(1);
    expect(summary.white.accuracy).toBeCloseTo(100, 3);
  });
});

describe('keepValidAnalyses', () => {
  /** Analise cujo FEN bate com a posicao do mesmo indice em `positionsToAnalyze`. */
  function analysisAt(ply: number, fen: string): PositionAnalysis {
    return { ...analysis(ply, 10), fen: fen as Fen };
  }

  const history = [move(1, 'e2e4', 'e4'), move(2, 'e7e5', 'e5')];
  const analyzed = [
    analysisAt(0, 'fen-before-1'),
    analysisAt(1, 'fen-after-1'),
    analysisAt(2, 'fen-after-2'),
  ];

  it('keeps everything when a new move only extends the game', () => {
    const grown = [...history, move(3, 'g1f3', 'Nf3')];
    const positions = positionsToAnalyze(STARTING_FEN, grown);
    expect(keepValidAnalyses(positions, analyzed)).toEqual(analyzed);
  });

  it('keeps the whole analysis when the game did not change', () => {
    const positions = positionsToAnalyze(STARTING_FEN, history);
    expect(keepValidAnalyses(positions, analyzed)).toBe(analyzed);
  });

  it('drops the undone plies when a move is taken back', () => {
    const positions = positionsToAnalyze(STARTING_FEN, [history[0] as AppliedMove]);
    expect(keepValidAnalyses(positions, analyzed)).toEqual(analyzed.slice(0, 2));
  });

  it('drops everything when the game diverges at the first position', () => {
    const other = [move(9, 'd2d4', 'd4')];
    const positions = positionsToAnalyze(STARTING_FEN, other);
    expect(keepValidAnalyses(positions, analyzed)).toEqual([]);
  });

  it('cuts at the first position whose fen no longer matches', () => {
    const positions = positionsToAnalyze(STARTING_FEN, history);
    const stale = [
      analyzed[0] as PositionAnalysis,
      analysisAt(1, 'fen-de-outra-partida'),
    ];
    expect(keepValidAnalyses(positions, stale)).toEqual(analyzed.slice(0, 1));
  });
});

describe('keepValidAnalyses with gaps', () => {
  it('keeps a later position even when an earlier one is still pending', () => {
    const positions = [0, 1, 2].map((ply) => ({ ply, fen: `fen-${ply}` as Fen }));
    const sparse = [analysis(0, 10), analysis(2, 30)];

    expect(keepValidAnalyses(positions, sparse)).toBe(sparse);
  });
});

describe('nextPositionToAnalyze', () => {
  const positions = [0, 1, 2, 3, 4].map((ply) => ({ ply }));

  it('starts with the displayed position, not the oldest one', () => {
    expect(nextPositionToAnalyze(positions, [], 4)?.ply).toBe(4);
  });

  it('then takes the position before it, which the classification needs', () => {
    expect(nextPositionToAnalyze(positions, [analysis(4, 0)], 4)?.ply).toBe(3);
  });

  it('then fills the rest in game order', () => {
    const done = [analysis(3, 0), analysis(4, 0)];
    expect(nextPositionToAnalyze(positions, done, 4)?.ply).toBe(0);
  });

  it('returns undefined when everything is analyzed', () => {
    const done = positions.map(({ ply }) => analysis(ply, 0));
    expect(nextPositionToAnalyze(positions, done, 4)).toBeUndefined();
  });
});

describe('withAnalysis', () => {
  it('inserts in ply order', () => {
    const result = withAnalysis([analysis(0, 0), analysis(2, 0)], analysis(1, 0));
    expect(result.map(({ ply }) => ply)).toEqual([0, 1, 2]);
  });

  it('replaces the same ply without touching its neighbours', () => {
    const result = withAnalysis([analysis(0, 5), analysis(1, 10)], analysis(1, 99));
    expect(result.map(({ cpWhitePov }) => cpWhitePov)).toEqual([5, 99]);
  });
});

describe('moveVerdicts', () => {
  const FEN_AFTER = 'rnbqkbnr/pppppppp/8/8/8/P7/1PPPPPPP/RNBQKBNR b KQkq - 0 1' as Fen;
  const history = [move(1, 'a2a3', 'a3')];

  function line(uci: string, sans: readonly string[], cpWhitePov: number): CandidateMove {
    return {
      rank: 1,
      uci: uci as Uci,
      san: sans[0] as San,
      cpWhitePov,
      continuationSan: sans as readonly San[],
    };
  }

  function verdictsFor(played: string, cpAfter: number) {
    const analyses = [
      analysis(0, 60, 'g1f3', [line('g1f3', ['Nf3', 'Nf6', 'c4'], 60)]),
      {
        ...analysis(1, cpAfter, 'e7e5', [line('e7e5', ['e5', 'Nc3'], cpAfter)]),
        fen: FEN_AFTER,
      },
    ];
    const [review] = buildMoveReviews([{ ...history[0]!, uci: played as Uci }], analyses);
    return moveVerdicts(review!, analyses);
  }

  it('puts the played move next to the better one, each with its own line', () => {
    expect(verdictsFor('a2a3', -120)).toEqual({
      played: {
        uci: 'a2a3',
        san: 'a3',
        classification: 'mistake',
        cpWhitePov: -120,
        line: '1... e5 2. ♘c3',
      },
      better: {
        uci: 'g1f3',
        san: 'Nf3',
        classification: 'best',
        cpWhitePov: 60,
        line: '1... ♞f6 2. c4',
      },
    });
  });

  it('has no better move when the best one was played', () => {
    expect(verdictsFor('g1f3', 60)?.better).toBeNull();
  });

  it('is null while one of the two positions is missing', () => {
    const analyses = [analysis(0, 0), analysis(1, 0)];
    const [review] = buildMoveReviews(history, analyses);
    expect(moveVerdicts(review!, analyses.slice(1))).toBeNull();
  });
});
