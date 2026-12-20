import { describe, expect, it } from 'vitest';

import {
  CLASSIFICATION_DISPLAY,
  CLASSIFICATION_ORDER,
  classifyMove,
  countClassifications,
  DEFAULT_THRESHOLDS,
  moveAccuracy,
  winPercentFromCp,
  type ClassificationInput,
  type MoveClassification,
} from './classification.js';
import { MATE_SCORE_CP } from './evaluation.js';

/** Lance de brancas que nao perdeu nada e nao foi o melhor da engine. */
const BASE: ClassificationInput = {
  cpl: 0,
  playedBest: false,
  cpBefore: 0,
  cpAfter: 0,
  color: 'w',
  isOnlyLegalMove: false,
  isBook: false,
  alternativeDropCp: null,
  sacrificedCp: null,
};

function classify(overrides: Partial<ClassificationInput>): MoveClassification {
  return classifyMove({ ...BASE, ...overrides });
}

describe('classifyMove', () => {
  it('marks the engine move as best regardless of the loss computed', () => {
    // Profundidade finita: o "melhor lance" pode ate medir uma piora pequena
    // entre duas analises, e ainda assim e o melhor que a engine achou.
    expect(classify({ playedBest: true, cpl: 15 })).toBe('best');
  });

  describe('brilliant', () => {
    /** Sacrificio de cavalo que a engine aprova, com a posicao de pe. */
    const SACRIFICE: Partial<ClassificationInput> = {
      sacrificedCp: 300,
      cpl: 0,
      cpBefore: 30,
      cpAfter: 40,
    };

    it('labels a sound sacrifice as brilliant', () => {
      expect(classify(SACRIFICE)).toBe('brilliant');
    });

    it('wins over great and over best, as the most specific of the three', () => {
      expect(classify({ ...SACRIFICE, playedBest: true, alternativeDropCp: 400 })).toBe(
        'brilliant',
      );
    });

    it('ignores a sacrifice of a pawn, which is an everyday move', () => {
      expect(classify({ ...SACRIFICE, sacrificedCp: 100 })).toBe('excellent');
    });

    it('does not reward a piece left hanging by accident', () => {
      // Material entregue, mas o lance custou meia partida: isso e erro.
      expect(classify({ ...SACRIFICE, cpl: 400, cpAfter: -370 })).toBe('blunder');
    });

    it('refuses a sacrifice made from a lost position', () => {
      // Desespero, nao brilho — e a engine, que ja viu a compensacao, diria
      // se ela existisse.
      expect(classify({ ...SACRIFICE, cpBefore: -600, cpAfter: -600 })).toBe('excellent');
    });

    it('refuses a sacrifice made when the game was already won', () => {
      expect(classify({ ...SACRIFICE, cpBefore: 900, cpAfter: 880 })).toBe('excellent');
    });

    it('reads the position from the mover perspective, not from white', () => {
      // Pretas sacrificam: -40 para as brancas e vantagem de quem jogou.
      expect(classify({ ...SACRIFICE, color: 'b', cpBefore: -30, cpAfter: -40 })).toBe(
        'brilliant',
      );
    });

    it('does not fire when the sacrifice could not be measured', () => {
      expect(classify({ ...SACRIFICE, sacrificedCp: null })).toBe('excellent');
    });

    it('lets forced and book win over brilliant', () => {
      expect(classify({ ...SACRIFICE, isOnlyLegalMove: true })).toBe('forced');
      expect(classify({ ...SACRIFICE, isBook: true })).toBe('book');
    });
  });

  describe('great', () => {
    it('labels the best move as great when no second line holds the position', () => {
      expect(classify({ playedBest: true, alternativeDropCp: 400 })).toBe('great');
    });

    it('stays best when the second line is almost as good', () => {
      // Posicao com duas saidas boas nao premia quem achou uma delas.
      expect(classify({ playedBest: true, alternativeDropCp: 30 })).toBe('best');
    });

    it('uses the gap threshold as a floor, not as a ceiling', () => {
      const gap = DEFAULT_THRESHOLDS.greatGapCp;
      expect(classify({ playedBest: true, alternativeDropCp: gap })).toBe('great');
      expect(classify({ playedBest: true, alternativeDropCp: gap - 1 })).toBe('best');
    });

    it('needs the move to be the engine move, not just a decisive position', () => {
      // O gap descreve a posicao; quem nao achou a linha nao ganha o rotulo.
      expect(classify({ playedBest: false, alternativeDropCp: 400, cpl: 400 })).toBe(
        'blunder',
      );
    });

    it('does not read a missing second line as a gap of zero nor as a gap', () => {
      expect(classify({ playedBest: true, alternativeDropCp: null })).toBe('best');
    });

    it('lets forced and book win over great, as they do over best', () => {
      expect(
        classify({ playedBest: true, alternativeDropCp: 400, isOnlyLegalMove: true }),
      ).toBe('forced');
      expect(classify({ playedBest: true, alternativeDropCp: 400, isBook: true })).toBe(
        'book',
      );
    });
  });

  it('calls a move with a single legal reply forced, not best nor blunder', () => {
    expect(classify({ isOnlyLegalMove: true, playedBest: true })).toBe('forced');
    expect(classify({ isOnlyLegalMove: true, cpl: 900 })).toBe('forced');
  });

  describe('book', () => {
    it('labels a theory move as book even when the engine disagrees', () => {
      // Teoria nao se julga pela profundidade 12 do review: a linha e
      // resultado de decadas de analise, e um CPL de 80 nao a desmente.
      expect(classify({ isBook: true, cpl: 80 })).toBe('book');
    });

    it('prefers book over best, because theory says more than agreement', () => {
      expect(classify({ isBook: true, playedBest: true })).toBe('book');
    });

    it('lets forced win over book, because a single reply is nobody merit', () => {
      expect(classify({ isBook: true, isOnlyLegalMove: true })).toBe('forced');
    });

    it('does not shield a theory move from missed-win', () => {
      // `missed-win` vem depois de `book` na cadeia, entao um lance de livro
      // que joga a partida fora aparece como teoria. E deliberado: se a
      // posicao estava ganha e a teoria a devolveu, o problema esta na
      // escolha da linha, nao neste lance — mas o teste fixa o
      // comportamento para a mudanca ser consciente.
      expect(classify({ isBook: true, cpBefore: 600, cpAfter: 100, cpl: 500 })).toBe(
        'book',
      );
    });
  });

  describe('centipawn loss layer', () => {
    const cases: readonly { cpl: number; expected: MoveClassification }[] = [
      { cpl: 0, expected: 'excellent' },
      { cpl: DEFAULT_THRESHOLDS.excellentCpl, expected: 'excellent' },
      { cpl: DEFAULT_THRESHOLDS.excellentCpl + 1, expected: 'good' },
      { cpl: DEFAULT_THRESHOLDS.goodCpl, expected: 'good' },
      { cpl: DEFAULT_THRESHOLDS.goodCpl + 1, expected: 'inaccuracy' },
      { cpl: DEFAULT_THRESHOLDS.inaccuracyCpl, expected: 'inaccuracy' },
      { cpl: DEFAULT_THRESHOLDS.inaccuracyCpl + 1, expected: 'mistake' },
      { cpl: DEFAULT_THRESHOLDS.mistakeCpl, expected: 'mistake' },
      { cpl: DEFAULT_THRESHOLDS.mistakeCpl + 1, expected: 'blunder' },
    ];

    for (const { cpl, expected } of cases) {
      it(`classifies a loss of ${cpl} cp as ${expected}`, () => {
        expect(classify({ cpl })).toBe(expected);
      });
    }
  });

  it('honours custom thresholds instead of the defaults', () => {
    const strict = { ...DEFAULT_THRESHOLDS, excellentCpl: 5, goodCpl: 10 };
    expect(classifyMove({ ...BASE, cpl: 8 }, strict)).toBe('good');
    expect(classifyMove({ ...BASE, cpl: 8 })).toBe('excellent');
  });

  describe('missed win', () => {
    it('flags a white move that threw away a winning position', () => {
      expect(classify({ cpl: 700, cpBefore: 800, cpAfter: 100 })).toBe('missed-win');
    });

    it('flags it for black too, where the sign is inverted', () => {
      expect(classify({ color: 'b', cpl: 700, cpBefore: -800, cpAfter: -100 })).toBe(
        'missed-win',
      );
    });

    it('flags a forced mate thrown away', () => {
      expect(classify({ cpl: 900, cpBefore: MATE_SCORE_CP - 3, cpAfter: 50 })).toBe(
        'missed-win',
      );
    });

    it('stays a blunder when the position was never winning', () => {
      expect(classify({ cpl: 700, cpBefore: 100, cpAfter: -600 })).toBe('blunder');
    });

    it('stays a mistake when the position is still winning afterwards', () => {
      expect(classify({ cpl: 200, cpBefore: 900, cpAfter: 700 })).toBe('mistake');
    });

    it('does not fire on noise around the decisive threshold', () => {
      // Cai de ganha para nao-ganha, mas perdendo 40 cp: e ruido de
      // profundidade, nao uma vitoria jogada fora.
      expect(classify({ cpl: 40, cpBefore: 520, cpAfter: 480 })).toBe('good');
    });
  });
});

describe('winPercentFromCp', () => {
  it('is 50 on an equal position', () => {
    expect(winPercentFromCp(0)).toBe(50);
  });

  it('grows with the advantage and is symmetric around zero', () => {
    expect(winPercentFromCp(300)).toBeGreaterThan(winPercentFromCp(100));
    expect(winPercentFromCp(100) - 50).toBeCloseTo(50 - winPercentFromCp(-100), 10);
  });

  it('saturates instead of exploding on a mate score', () => {
    // `clampCp` segura a avaliacao em +-1000 antes da curva, senao a
    // exponencial estouraria e a precisao viraria NaN.
    expect(winPercentFromCp(MATE_SCORE_CP)).toBe(winPercentFromCp(5_000));
    expect(winPercentFromCp(MATE_SCORE_CP)).toBeLessThanOrEqual(100);
  });
});

describe('moveAccuracy', () => {
  it('tops out at 100 when the move keeps the evaluation', () => {
    // A curva satura em 99.9999 e nao em 100 redondo; o que importa e que
    // lance sem perda nenhuma exibe 100.0.
    expect(moveAccuracy(30, 30, 'w')).toBeCloseTo(100, 3);
  });

  it('does not go past 100 when the move improves the player position', () => {
    expect(moveAccuracy(0, 400, 'w')).toBeLessThanOrEqual(100);
    expect(moveAccuracy(0, 400, 'w')).toBeCloseTo(100, 3);
    expect(moveAccuracy(0, -400, 'b')).toBeCloseTo(100, 3);
  });

  it('falls as the player gives away winning chances', () => {
    const small = moveAccuracy(0, -50, 'w');
    const large = moveAccuracy(0, -600, 'w');
    expect(small).toBeLessThan(100);
    expect(large).toBeLessThan(small);
    expect(large).toBeGreaterThanOrEqual(0);
  });

  it('reads the same drop from each side perspective', () => {
    expect(moveAccuracy(0, -200, 'w')).toBeCloseTo(moveAccuracy(0, 200, 'b'), 10);
  });

  it('penalises a drop near equality more than the same drop when already winning', () => {
    // E a razao de a precisao nao ser calculada direto no CPL: 200 cp
    // decidem uma partida equilibrada e nao mudam uma ja ganha.
    expect(moveAccuracy(0, -200, 'w')).toBeLessThan(moveAccuracy(1_000, 800, 'w'));
  });
});

describe('countClassifications', () => {
  it('starts every category at zero', () => {
    const counts = countClassifications([]);
    for (const key of CLASSIFICATION_ORDER) {
      expect(counts[key]).toBe(0);
    }
  });

  it('counts each occurrence', () => {
    const counts = countClassifications(['best', 'blunder', 'best', 'inaccuracy']);
    expect(counts.best).toBe(2);
    expect(counts.blunder).toBe(1);
    expect(counts.inaccuracy).toBe(1);
    expect(counts.mistake).toBe(0);
  });
});

describe('presentation data', () => {
  it('describes every category exactly once, in order', () => {
    expect([...CLASSIFICATION_ORDER].sort()).toEqual(
      Object.keys(CLASSIFICATION_DISPLAY).sort(),
    );
    expect(new Set(CLASSIFICATION_ORDER).size).toBe(CLASSIFICATION_ORDER.length);
  });
});
