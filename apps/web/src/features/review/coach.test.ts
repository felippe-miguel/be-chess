import { describe, expect, it } from 'vitest';

import { chessRules } from '@bechess/chess-core';
import type { AppliedMove } from '@bechess/chess-core';

import type { CandidateMove } from './candidates.js';
import type { MoveClassification } from './classification.js';
import {
  describeWin,
  explainCorrection,
  explainMove,
  findRescue,
  keyMoments,
  type Explanation,
} from './coach.js';
import { MATE_SCORE_CP } from './evaluation.js';
import { findTactic } from './tactics.js';
import type { MoveReview, PositionAnalysis } from './reviewModel.js';

interface Scenario {
  readonly fen: string;
  readonly played: string;
  /** O que a engine espera depois do lance jogado. */
  readonly reply?: string;
  /** A linha do melhor lance, a partir de `fen`. */
  readonly best?: string;
  readonly cpBefore?: number;
  readonly cpAfter?: number;
  readonly classification?: MoveClassification;
  /** A segunda melhor linha, a partir de `fen`. */
  readonly second?: string;
  readonly secondCp?: number;
}

function candidatesOf(fen: string, line: string | undefined): readonly CandidateMove[] {
  if (line === undefined) {
    return [];
  }
  const game = chessRules.createGame({ fen });
  const moves = line.split(' ').map((san) => {
    const applied = game.move(san);
    if (applied === null) {
      throw new Error(`lance ilegal no cenario: ${san}`);
    }
    return applied;
  });
  const first = moves[0];
  if (first === undefined) {
    return [];
  }
  return [
    {
      rank: 1,
      uci: first.uci,
      san: first.san,
      cpWhitePov: 0,
      continuationSan: moves.map((move) => move.san),
    },
  ];
}

function explainFull(scenario: Scenario): Explanation | null {
  const { fen, cpBefore = 0, cpAfter = 0 } = scenario;
  const played = chessRules.createGame({ fen }).move(scenario.played);
  if (played === null) {
    throw new Error(`lance ilegal no cenario: ${scenario.played}`);
  }

  const bestCandidates = [
    ...candidatesOf(fen, scenario.best),
    ...candidatesOf(fen, scenario.second).map((candidate) => ({
      ...candidate,
      rank: 2,
      cpWhitePov: scenario.secondCp ?? 0,
    })),
  ];
  const bestMove = bestCandidates[0]?.uci ?? null;
  const analyses: PositionAnalysis[] = [
    {
      ply: 0,
      fen,
      cpWhitePov: cpBefore,
      bestMove,
      candidates: bestCandidates,
      depth: 12,
    },
    {
      ply: 1,
      fen: played.fenAfter,
      cpWhitePov: cpAfter,
      bestMove: null,
      candidates: candidatesOf(played.fenAfter, scenario.reply),
      depth: 12,
    },
  ];
  const review: MoveReview = {
    ply: 1,
    san: played.san,
    uci: played.uci,
    color: played.color,
    cpBefore,
    cpAfter,
    cpl: 300,
    bestMove,
    playedBest: false,
    classification: scenario.classification ?? 'blunder',
    accuracy: 10,
    opening: null,
  };
  return explainMove(review, analyses);
}

function explain(scenario: Scenario): string | undefined {
  return explainFull(scenario)?.reason;
}

const NO_CONCRETE_REASON = 'Piora a posição, sem perda imediata de material.';

describe('explainMove: mate', () => {
  it('explains a move that allows mate', () => {
    expect(
      explain({
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
        played: 'g4',
        reply: 'Qh4#',
        cpAfter: -(MATE_SCORE_CP - 1),
      }),
    ).toBe('Permite mate em 1, começando por ♛h4#.');
  });

  it('explains a missed mate', () => {
    expect(
      explain({
        fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
        played: 'Kf2',
        best: 'Ra8#',
        cpBefore: MATE_SCORE_CP - 1,
        cpAfter: 500,
      }),
    ).toBe('Havia mate em 1, começando por ♖a8#.');
  });

  it('reads the mate from the side of black too', () => {
    expect(
      explain({
        fen: 'r5k1/8/8/8/8/8/5PPP/6K1 b - - 0 1',
        played: 'Kf7',
        best: 'Ra1#',
        cpBefore: -(MATE_SCORE_CP - 1),
        cpAfter: -500,
      }),
    ).toBe('Havia mate em 1, começando por ♜a1#.');
  });

  it('explains a stalemate before anything else', () => {
    expect(
      explain({
        fen: '7k/8/8/6Q1/8/8/8/K7 w - - 0 1',
        played: 'Qg6',
        best: 'Kb2',
        cpBefore: MATE_SCORE_CP - 6,
      }),
    ).toBe('Afoga o rei adversário, e a partida acaba empatada.');
  });
});

describe('explainMove: material entregue', () => {
  it('names the piece left without defense', () => {
    expect(
      explain({
        fen: '3rk3/8/8/8/8/5N2/8/6K1 w - - 0 1',
        played: 'Nd4',
        reply: 'Rxd4 Kf2',
        best: 'Kf2 Rd5',
      }),
    ).toBe('Deixa o cavalo de d4 sem defesa: ♜xd4 ganha a peça.');
  });

  it('accepts a line that ends in the capture when nobody can recapture', () => {
    expect(
      explain({
        fen: '3rk3/8/8/8/8/5N2/8/6K1 w - - 0 1',
        played: 'Nd4',
        reply: 'Rxd4',
      }),
    ).toBe('Deixa o cavalo de d4 sem defesa: ♜xd4 ganha a peça.');
  });

  it('does not take an even trade for a lost piece', () => {
    // O bispo toma o cavalo e e recapturado: saldo zero.
    expect(
      explain({
        fen: '4k3/8/8/8/6b1/8/3N2P1/6K1 w - - 0 1',
        played: 'Nf3',
        reply: 'Bxf3 gxf3 Ke7',
      }),
    ).toBe(NO_CONCRETE_REASON);
  });

  it('waits for a recapture delayed by an in-between move', () => {
    // Antes de recapturar em f3 as brancas dao xeque: a peca volta mesmo assim.
    expect(
      explain({
        fen: '4k3/8/8/8/6b1/8/3N2P1/R5K1 w - - 0 1',
        played: 'Nf3',
        reply: 'Bxf3 Ra8+ Ke7 gxf3',
      }),
    ).toBe(NO_CONCRETE_REASON);
  });

  it('calls it material when a defended piece falls to a cheaper one', () => {
    expect(
      explain({
        fen: '4k3/8/8/8/6b1/8/3R4/6K1 w - - 0 1',
        played: 'Rd1',
        reply: 'Bxd1',
      }),
    ).toBe('Deixa a torre de d1 sem defesa: ♝xd1 ganha a peça.');
    // Com o rei cobrindo d1 e torre por bispo: a qualidade, nao a torre inteira.
    expect(
      explain({
        fen: '4k3/8/8/8/6b1/8/3R4/4K3 w - - 0 1',
        played: 'Rd1',
        reply: 'Bxd1 Kxd1',
      }),
    ).toBe('Permite ♝xd1, que ganha material.');
  });

  it('does not blame the move for what the best move also loses', () => {
    expect(
      explain({
        fen: '3rk3/8/8/8/3N4/8/8/6K1 w - - 0 1',
        played: 'Kh1',
        reply: 'Rxd4 Kg2',
        best: 'Kf2 Rxd4 Ke3',
      }),
    ).toBe(NO_CONCRETE_REASON);
  });

  it('ignores a pawn that only falls later in the line', () => {
    expect(
      explain({
        fen: '4k3/8/8/2p5/8/8/8/R3K3 w - - 0 1',
        played: 'Kd2',
        reply: 'c4',
        best: 'Ra5 Kd7 Rxc5 Kd6',
      }),
    ).toBe(NO_CONCRETE_REASON);
  });

  it('does not name a piece that falls in both lines', () => {
    // O cavalo cai de qualquer jeito; o lance jogado perde so um peao a mais.
    expect(
      explain({
        fen: '3rk3/8/8/8/3N4/8/3P4/6K1 w - - 0 1',
        played: 'Kh1',
        reply: 'Rxd4 Kg1 Rxd2 Kf1',
        best: 'Kf2 Rxd4 Ke3 Rd8',
      }),
    ).toBe(NO_CONCRETE_REASON);
  });

  it('names the promotion square', () => {
    expect(
      explain({
        fen: '4k3/8/8/8/8/8/p7/2K5 w - - 0 1',
        played: 'Kd2',
        reply: 'a1=Q Ke3',
        best: 'Kb2 Kd7',
      }),
    ).toBe('Permite a promoção do peão em a1.');
  });
});

describe('explainMove: garfo', () => {
  it('names both targets of an allowed fork', () => {
    expect(
      explain({
        fen: '4k2r/8/8/3N4/8/8/8/3K4 b - - 0 1',
        played: 'Rh7',
        reply: 'Nf6+ Kf7 Nxh7',
        best: 'Kd7 Nf6+',
      }),
    ).toBe('Permite um garfo: ♘f6+ ataca o rei e a torre de h7.');
  });

  it('looks past the pawn the forking move takes on the way', () => {
    // 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 h6: Nxf7 leva um peao, mas o que
    // decide e o ataque a dama e a torre.
    expect(
      explain({
        fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4',
        played: 'h6',
        reply: 'Nxf7 Na5 Nxd8 Nxe4 Bf7+ Kxd8',
        best: 'd5 exd5 Na5 Bb5+ Bd7 Qe2',
      }),
    ).toBe('Permite um garfo: ♘xf7 ataca a dama de d8 e a torre de h8.');
  });

  it('explains a missed fork', () => {
    expect(
      explain({
        fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
        played: 'Kd2',
        best: 'Nc7+ Kd7 Nxa8 Kc6',
        reply: 'Kd7',
        classification: 'miss',
      }),
    ).toBe('Havia um garfo: ♘c7+ atacava o rei e a torre de a8.');
  });
});

describe('explainMove: oportunidade perdida', () => {
  it('names the piece that was there to take', () => {
    expect(
      explain({
        fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1',
        played: 'Ke2',
        reply: 'Nc3+ Kd3',
        best: 'Rxd5 Ke7',
      }),
    ).toBe('Dava para ganhar o cavalo de d5 com ♖xd5.');
  });

  it('says nothing when the played move wins the same piece', () => {
    expect(
      explain({
        fen: '4k3/8/8/3n4/8/4N3/8/3RK3 w - - 0 1',
        played: 'Nxd5',
        reply: 'Kd7',
        best: 'Rxd5 Ke7',
      }),
    ).toBe(NO_CONCRETE_REASON);
  });

  it('puts the en passant pawn on the square where it stood', () => {
    expect(
      explain({
        fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1',
        played: 'Ke2',
        reply: 'd4',
        best: 'exd6 Kd7',
      }),
    ).toBe('Dava para ganhar o peão de d5 com exd6.');
  });
});

describe('explainMove: lance bom', () => {
  const good = (scenario: Scenario) =>
    explainFull({ classification: 'best', ...scenario });

  it('names the piece the move wins', () => {
    expect(
      good({
        fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1',
        played: 'Rxd5',
        reply: 'Ke7',
      })?.reason,
    ).toBe('Ganha o cavalo de d5.');
  });

  it('names the fork the move makes', () => {
    expect(
      good({
        fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
        played: 'Nc7+',
        reply: 'Kd7 Nxa8 Kc6',
      })?.reason,
    ).toBe('Faz um garfo: ♘c7+ ataca o rei e a torre de a8.');
  });

  it('says the attacked piece was moved away', () => {
    expect(
      good({
        fen: '3rk3/8/8/8/3N4/8/8/6K1 w - - 0 20',
        played: 'Nf3',
        reply: 'Ke7',
      })?.reason,
    ).toBe('Tira o cavalo de d4 do ataque.');
  });

  it('recognizes development in the opening', () => {
    expect(
      good({
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        played: 'Nf3',
        reply: 'Nc6',
      })?.reason,
    ).toBe('Desenvolve o cavalo.');
  });

  it('says what the second option lost when only one move served', () => {
    expect(
      good({
        fen: '3rk3/8/8/8/3N4/8/8/6K1 w - - 0 20',
        played: 'Nf3',
        reply: 'Ke7',
        best: 'Nf3 Ke7',
        second: 'Kf2 Rxd4 Ke3',
        classification: 'great',
      }),
    ).toEqual({
      reason: 'Tira o cavalo de d4 do ataque.',
      detail: 'Era o único bom lance. A segunda opção, ♔f2, perdia o cavalo de d4.',
    });
  });

  it('falls back to what the evaluation shows', () => {
    expect(
      good({
        fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 20',
        played: 'Kd1',
        reply: 'Kd7',
        cpAfter: 20,
        classification: 'good',
      }),
    ).toEqual({ reason: 'Mantém a posição equilibrada.', detail: null });
  });
});

describe('explainMove: sem motivo concreto', () => {
  const quiet = {
    fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1',
    played: 'Kd1',
    reply: 'Kd7',
    best: 'e4 Kd7',
  };

  it('does not invent a cause and contrasts with the best move', () => {
    expect(explainFull(quiet)).toEqual({
      reason: NO_CONCRETE_REASON,
      detail: 'Melhor era e4: avança o peão passado.',
    });
  });

  it('says how the standing changed', () => {
    expect(explain({ ...quiet, cpBefore: 150, cpAfter: 0 })).toBe(
      'A posição passa de uma vantagem para o equilíbrio.',
    );
  });
});

describe('explainMove: taticas e posicao', () => {
  it('names the pin that wins the piece', () => {
    expect(
      explain({
        fen: '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 20',
        played: 'Bb5',
        reply: 'Kd7 Bxc6+ Kxc6',
        classification: 'best',
      }),
    ).toBe('Faz uma cravada: ♗b5 prende o cavalo de c6 ao rei.');
  });

  it('points at the structure the best move would keep', () => {
    expect(
      explain({
        fen: '4k3/8/8/8/8/3n4/2PP4/4K3 w - - 0 20',
        played: 'cxd3',
        reply: 'Kd7',
        best: 'Kf1 Kd7',
      }),
    ).toBe('Deixa peões dobrados na coluna d.');
  });
});

describe('explainMove: rotulo do modo', () => {
  // O mesmo lance lido com outro rotulo: a explicacao acompanha a tela.
  const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
  const move = chessRules.createGame({ fen }).move('Kd1')!;
  const position = { bestMove: null, candidates: [], cpWhitePov: 0, depth: 12 };
  const analyses = [
    { ...position, ply: 0, fen },
    { ...position, ply: 1, fen: move.fenAfter },
  ];
  const review = {
    ply: 1,
    san: move.san,
    color: 'w',
    cpBefore: 0,
    cpAfter: 0,
    bestMove: null,
    classification: 'inaccuracy',
    opening: null,
  } as unknown as MoveReview;

  it('does not speak of a mistake when the label is solid', () => {
    expect(explainMove(review, analyses)?.reason).toBe(NO_CONCRETE_REASON);
    expect(explainMove(review, analyses, 'solid')?.reason).toBe(
      'Mantém a posição equilibrada.',
    );
  });

  it('explains the mistake when the label is a slip', () => {
    expect(explainMove(review, analyses, 'slip')?.reason).toBe(NO_CONCRETE_REASON);
  });
});

describe('explainCorrection', () => {
  /** `line` e a do candidato; `played`, o lance dado no treino. */
  function correct(fen: string, line: string, cpWhitePov: number, played?: string) {
    const move = chessRules.createGame({ fen }).move(played ?? line.split(' ')[0] ?? '')!;
    const candidates = candidatesOf(fen, line).map((candidate) => ({
      ...candidate,
      cpWhitePov,
    }));
    const before = { ply: 4, fen, cpWhitePov, bestMove: null, candidates, depth: 12 };
    return explainCorrection(move, 5, [before]);
  }
  const QUIET = '4k3/8/8/8/8/8/3P4/4K3 w - - 0 1';
  const MATE = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';

  it('explains the corrected move by its own line', () => {
    expect(correct('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', 'Qxd8+ Kxd8', 0)).not.toContain(
      'Ganha',
    );
    expect(correct('3q3k/8/8/6B1/8/8/8/4K3 w - - 0 1', 'Bxd8 Kg7', 0)).toBe(
      'Ganha a dama de d8.',
    );
  });

  it('describes the position it keeps, never the one the mistake left', () => {
    expect(correct(QUIET, 'Kd1 Kd8', 400)).toBe('Mantém uma vantagem decisiva.');
    expect(correct(QUIET, 'Kd1 Kd8', -400)).toBe(
      'É a melhor defesa, mas ainda fica com uma posição perdida.',
    );
  });

  it('accepts a mate the engine did not list, and nothing else', () => {
    expect(correct(MATE, 'Kf2', 500, 'Ra8#')).toBe('Dá xeque-mate.');
    expect(correct(MATE, 'Kf2', 500, 'Ra7')).toBeNull();
  });
});

describe('keyMoments', () => {
  it('is empty while nothing was analyzed', () => {
    const review = {
      ply: 1,
      classification: 'blunder',
    } as Parameters<typeof keyMoments>[0][number];
    expect(keyMoments([review], [])).toEqual([]);
  });
});

describe('describeWin: peca presa', () => {
  const [b3, kd2] = ((): AppliedMove[] => {
    const game = chessRules.createGame({ fen: '4k3/8/8/1p6/b7/8/1PP5/4K3 w - - 0 1' });
    return ['b3', 'Kd7', 'Kd2'].flatMap((san) => game.move(san) ?? []);
  })().filter((move) => move.color === 'w') as [AppliedMove, AppliedMove];
  const gain = {
    event: kd2,
    fork: null,
    tactic: findTactic(b3),
    wonCp: 300,
    totalCp: 300,
  };

  it('traps a piece instead of "making" a trapped one', () => {
    expect(describeWin({ ...gain, first: b3 })).toMatch(/^Prende uma peça: /);
    expect(describeWin({ ...gain, first: kd2 })).toMatch(/^Prepara uma peça presa: /);
  });
});

describe('findRescue', () => {
  const rescue = (fen: string, san: string) => {
    const move = chessRules.createGame({ fen }).move(san);
    if (move === null) {
      throw new Error(`lance ilegal no cenario: ${san}`);
    }
    return findRescue(move);
  };

  it('does not save a piece that a check only postpones losing', () => {
    expect(rescue('4k3/8/8/8/3b4/8/6RK/N7 w - - 0 30', 'Re2+')).toBeNull();
  });

  it('does not call a defended piece attacked because its side is in check', () => {
    // O cavalo de a1 tem a torre de a5; o xeque so impede a recaptura agora.
    expect(rescue('4r1k1/8/8/R7/3b4/8/8/N3K3 w - - 0 30', 'Kf1')).toBeNull();
  });

  it('keeps a real escape that happens to give check', () => {
    expect(rescue('4k3/8/8/8/3b4/8/8/R6K w - - 0 30', 'Re1+')).toMatchObject({
      escaped: true,
      square: 'e1',
    });
    expect(rescue('4k3/8/8/8/3b4/8/4R3/N6K w - - 0 30', 'Re1+')).toMatchObject({
      escaped: false,
      square: 'a1',
    });
  });
});
