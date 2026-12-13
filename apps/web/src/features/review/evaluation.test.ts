import { describe, expect, it } from 'vitest';

import {
  centipawnLoss,
  clampCp,
  EVAL_CLAMP_CP,
  MATE_SCORE_CP,
  sideToMoveFromFen,
  terminalScore,
  toWhitePovCp,
} from './evaluation.js';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('sideToMoveFromFen', () => {
  it('reads white to move', () => {
    expect(sideToMoveFromFen(STARTING_FEN)).toBe('w');
  });

  it('reads black to move', () => {
    expect(
      sideToMoveFromFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'),
    ).toBe('b');
  });

  it('falls back to white on a malformed fen instead of throwing', () => {
    expect(sideToMoveFromFen('nonsense')).toBe('w');
  });
});

describe('toWhitePovCp', () => {
  it('keeps the sign when white is to move', () => {
    expect(toWhitePovCp({ type: 'cp', value: 120 }, 'w')).toBe(120);
    expect(toWhitePovCp({ type: 'cp', value: -80 }, 'w')).toBe(-80);
  });

  it('flips the sign when black is to move', () => {
    // Engine diz "+120 para quem joga"; quem joga e preto, entao as brancas
    // estao 120 atras. Este e o bug de sinal que o ADR-005 existe para evitar.
    expect(toWhitePovCp({ type: 'cp', value: 120 }, 'b')).toBe(-120);
    expect(toWhitePovCp({ type: 'cp', value: -80 }, 'b')).toBe(80);
  });

  it('turns a mate for the side to move into a large positive score', () => {
    expect(toWhitePovCp({ type: 'mate', value: 3 }, 'w')).toBe(MATE_SCORE_CP - 3);
    expect(toWhitePovCp({ type: 'mate', value: 3 }, 'b')).toBe(-(MATE_SCORE_CP - 3));
  });

  it('turns a mate against the side to move into a large negative score', () => {
    expect(toWhitePovCp({ type: 'mate', value: -2 }, 'w')).toBe(-(MATE_SCORE_CP - 2));
    expect(toWhitePovCp({ type: 'mate', value: -2 }, 'b')).toBe(MATE_SCORE_CP - 2);
  });

  it('ranks a closer mate above a distant one', () => {
    const mateIn1 = toWhitePovCp({ type: 'mate', value: 1 }, 'w');
    const mateIn7 = toWhitePovCp({ type: 'mate', value: 7 }, 'w');
    expect(mateIn1).toBeGreaterThan(mateIn7);
  });

  it('ranks any mate above any material advantage', () => {
    const mateIn20 = toWhitePovCp({ type: 'mate', value: 20 }, 'w');
    const hugeMaterial = toWhitePovCp({ type: 'cp', value: 5_000 }, 'w');
    expect(mateIn20).toBeGreaterThan(hugeMaterial);
  });

  it('treats mate 0 as the side to move being already mated', () => {
    expect(toWhitePovCp({ type: 'mate', value: 0 }, 'w')).toBe(-MATE_SCORE_CP);
    expect(toWhitePovCp({ type: 'mate', value: 0 }, 'b')).toBe(MATE_SCORE_CP);
  });
});

describe('clampCp', () => {
  it('leaves values inside the range untouched', () => {
    expect(clampCp(430)).toBe(430);
    expect(clampCp(-430)).toBe(-430);
  });

  it('clamps extremes to the limit, keeping the sign', () => {
    expect(clampCp(MATE_SCORE_CP)).toBe(EVAL_CLAMP_CP);
    expect(clampCp(-MATE_SCORE_CP)).toBe(-EVAL_CLAMP_CP);
  });
});

describe('centipawnLoss', () => {
  it('is zero for a move that keeps the evaluation', () => {
    expect(centipawnLoss(50, 50, 'w')).toBe(0);
    expect(centipawnLoss(50, 50, 'b')).toBe(0);
  });

  it('measures how much white gave away', () => {
    // Brancas estavam +120 e a posicao caiu para +20: perderam 100.
    expect(centipawnLoss(120, 20, 'w')).toBe(100);
  });

  it('measures how much black gave away, with the sign inverted', () => {
    // Pretas estavam melhor (-120) e a posicao subiu para -20: perderam 100.
    expect(centipawnLoss(-120, -20, 'b')).toBe(100);
  });

  it('floors at zero when the evaluation improves for the mover', () => {
    expect(centipawnLoss(20, 300, 'w')).toBe(0);
    expect(centipawnLoss(-20, -300, 'b')).toBe(0);
  });

  it('counts an advantage that flips sides', () => {
    expect(centipawnLoss(200, -150, 'w')).toBe(350);
  });

  it('caps the loss of a thrown-away mate instead of letting it dominate', () => {
    // Sem o teto, trocar mate por "+8 peoes" valeria dezenas de milhares de
    // centipeoes e sozinho definiria a media do lado.
    const loss = centipawnLoss(MATE_SCORE_CP - 3, 800, 'w');
    expect(loss).toBe(EVAL_CLAMP_CP - 800);
  });

  it('never exceeds twice the clamp', () => {
    const loss = centipawnLoss(MATE_SCORE_CP, -MATE_SCORE_CP, 'w');
    expect(loss).toBe(2 * EVAL_CLAMP_CP);
  });
});

describe('terminalScore', () => {
  it('reports mate for the side that just got checkmated', () => {
    expect(terminalScore(true)).toEqual({ type: 'mate', value: 0 });
  });

  it('reports a draw for any other terminal position', () => {
    expect(terminalScore(false)).toEqual({ type: 'cp', value: 0 });
  });

  it('round-trips through toWhitePovCp as a loss for the mated side', () => {
    // Mate com as pretas na vez: brancas deram o mate, avaliacao +MATE.
    expect(toWhitePovCp(terminalScore(true), 'b')).toBe(MATE_SCORE_CP);
    expect(toWhitePovCp(terminalScore(false), 'b')).toBe(0);
  });
});
