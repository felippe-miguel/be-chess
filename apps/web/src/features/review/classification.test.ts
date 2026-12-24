import { describe, expect, it } from 'vitest';

import {
  CLASSIFICATION_DISPLAY,
  CLASSIFICATION_ORDER,
  classifyMove,
  countClassifications,
  DEFAULT_THRESHOLDS,
  gameAccuracy,
  moveAccuracy,
  winDrop,
  winPercentFromCp,
  type AccuracyMove,
  type ClassificationInput,
  type MoveClassification,
} from './classification.js';
import { MATE_SCORE_CP } from './evaluation.js';

/** Lance de brancas que nao perdeu nada e nao foi o melhor da engine. */
const BASE: ClassificationInput = {
  playedBest: false,
  cpBefore: 0,
  cpAfter: 0,
  color: 'w',
  isOnlyLegalMove: false,
  isBook: false,
  alternativeWinDrop: null,
  sacrificedCp: 0,
  cpPrevious: null,
  isTrap: false,
};

function classify(overrides: Partial<ClassificationInput>): MoveClassification {
  return classifyMove({ ...BASE, ...overrides });
}

describe('classifyMove', () => {
  it('marks the engine move as best regardless of the loss computed', () => {
    // Profundidade finita: o "melhor lance" pode ate medir uma piora pequena
    // entre duas analises, e ainda assim e o melhor que a engine achou.
    expect(classify({ playedBest: true, cpAfter: -15 })).toBe('best');
  });

  describe('brilliant', () => {
    /** Sacrificio de cavalo que a engine aprova, com a posicao de pe. */
    const SACRIFICE: Partial<ClassificationInput> = {
      sacrificedCp: 300,
      cpBefore: 30,
      cpAfter: 40,
    };

    it('labels a sound sacrifice as brilliant', () => {
      expect(classify(SACRIFICE)).toBe('brilliant');
    });

    it('wins over great and over best, as the most specific of the three', () => {
      expect(classify({ ...SACRIFICE, playedBest: true, alternativeWinDrop: 30 })).toBe(
        'brilliant',
      );
    });

    it('ignores a sacrifice of a pawn, which is an everyday move', () => {
      expect(classify({ ...SACRIFICE, sacrificedCp: 100 })).toBe('excellent');
    });

    it('does not reward a piece left hanging by accident', () => {
      // Material entregue, mas o lance custou meia partida: isso e erro.
      expect(classify({ ...SACRIFICE, cpAfter: -370 })).toBe('blunder');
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
      expect(classify({ ...SACRIFICE, sacrificedCp: 0 })).toBe('excellent');
    });

    it('lets forced and book win over brilliant', () => {
      expect(classify({ ...SACRIFICE, isOnlyLegalMove: true })).toBe('forced');
      expect(classify({ ...SACRIFICE, isBook: true })).toBe('book');
    });
  });

  describe('great', () => {
    it('labels the best move as great when no second line holds the position', () => {
      expect(classify({ playedBest: true, alternativeWinDrop: 30 })).toBe('great');
    });

    it('stays best when the second line is almost as good', () => {
      // Posicao com duas saidas boas nao premia quem achou uma delas.
      expect(classify({ playedBest: true, alternativeWinDrop: 2 })).toBe('best');
    });

    it('uses the gap threshold as a floor, not as a ceiling', () => {
      const gap = DEFAULT_THRESHOLDS.greatGapDrop;
      expect(classify({ playedBest: true, alternativeWinDrop: gap })).toBe('great');
      expect(classify({ playedBest: true, alternativeWinDrop: gap - 1 })).toBe('best');
    });

    it('does not reward the least bad move of a lost position', () => {
      // Bxb6 da partida de calibracao: a alternativa era pior, mas -530 ja
      // estava perdido dos dois jeitos.
      expect(
        classify({
          playedBest: true,
          alternativeWinDrop: 8,
          cpBefore: -532,
          cpAfter: -534,
        }),
      ).toBe('best');
    });

    it('needs the move to be the engine move, not just a decisive position', () => {
      // O gap descreve a posicao; quem nao achou a linha nao ganha o rotulo.
      expect(classify({ playedBest: false, alternativeWinDrop: 30, cpAfter: -400 })).toBe(
        'blunder',
      );
    });

    it('does not read a missing second line as a gap of zero nor as a gap', () => {
      expect(classify({ playedBest: true, alternativeWinDrop: null })).toBe('best');
    });

    it('lets forced and book win over great, as they do over best', () => {
      expect(
        classify({ playedBest: true, alternativeWinDrop: 30, isOnlyLegalMove: true }),
      ).toBe('forced');
      expect(classify({ playedBest: true, alternativeWinDrop: 30, isBook: true })).toBe(
        'book',
      );
    });
  });

  it('calls a move with a single legal reply forced, not best nor blunder', () => {
    expect(classify({ isOnlyLegalMove: true, playedBest: true })).toBe('forced');
    expect(classify({ isOnlyLegalMove: true, cpAfter: -900 })).toBe('forced');
  });

  describe('book', () => {
    it('labels a theory move as book even when the engine disagrees', () => {
      // Teoria nao se julga pela profundidade 12 do review: a linha e
      // resultado de decadas de analise, e perder 80 cp nao a desmente.
      expect(classify({ isBook: true, cpAfter: -80 })).toBe('book');
    });

    it('prefers book over best, because theory says more than agreement', () => {
      expect(classify({ isBook: true, playedBest: true })).toBe('book');
    });

    it('lets forced win over book, because a single reply is nobody merit', () => {
      expect(classify({ isBook: true, isOnlyLegalMove: true })).toBe('forced');
    });

    it('does not shield a theory move from missed-win', () => {
      // `miss` vem depois de `book` na cadeia, entao um lance de livro
      // que joga a partida fora aparece como teoria. E deliberado: se a
      // posicao estava ganha e a teoria a devolveu, o problema esta na
      // escolha da linha, nao neste lance — mas o teste fixa o
      // comportamento para a mudanca ser consciente.
      expect(classify({ isBook: true, cpBefore: 600, cpAfter: 100 })).toBe('book');
    });
  });

  describe('win chance layer', () => {
    // Partindo do equilibrio, onde 1 cp vale cerca de 0.09% de chance.
    const cases: readonly { cpAfter: number; expected: MoveClassification }[] = [
      { cpAfter: 0, expected: 'excellent' },
      { cpAfter: -20, expected: 'excellent' },
      { cpAfter: -25, expected: 'good' },
      { cpAfter: -50, expected: 'good' },
      { cpAfter: -60, expected: 'inaccuracy' },
      { cpAfter: -105, expected: 'inaccuracy' },
      { cpAfter: -115, expected: 'mistake' },
      { cpAfter: -225, expected: 'mistake' },
      { cpAfter: -240, expected: 'blunder' },
    ];

    for (const { cpAfter, expected } of cases) {
      it(`classifies going from 0 to ${cpAfter} cp as ${expected}`, () => {
        expect(classify({ cpAfter })).toBe(expected);
      });
    }

    it('forgives in a decided game what it would punish in an even one', () => {
      // 60 cp a menos em -700 nao mudam o resultado de ninguem.
      expect(classify({ cpBefore: -700, cpAfter: -760 })).toBe('excellent');
      expect(classify({ cpBefore: 0, cpAfter: -60 })).toBe('inaccuracy');
    });
  });

  it('honours custom thresholds instead of the defaults', () => {
    const strict = { ...DEFAULT_THRESHOLDS, excellentDrop: 0.5 };
    expect(classifyMove({ ...BASE, cpAfter: -15 }, strict)).toBe('good');
    expect(classifyMove({ ...BASE, cpAfter: -15 })).toBe('excellent');
  });

  describe('tricky', () => {
    it('labels a good or inaccurate move that sets a trap', () => {
      expect(classify({ cpAfter: -30, isTrap: true })).toBe('tricky');
      expect(classify({ cpAfter: -90, isTrap: true })).toBe('tricky');
    });

    it('does not rescue a real mistake', () => {
      expect(classify({ cpAfter: -200, isTrap: true })).toBe('mistake');
    });
  });

  describe('miss after the opponent erred', () => {
    it('flags handing back what the opponent gave', () => {
      expect(classify({ cpPrevious: 0, cpBefore: 300, cpAfter: 0 })).toBe('miss');
    });

    it('is a plain error when the move ends worse than before the gift', () => {
      expect(classify({ cpPrevious: 0, cpBefore: 300, cpAfter: -300 })).toBe('blunder');
    });
  });

  describe('missed win', () => {
    it('flags a white move that threw away a winning position', () => {
      expect(classify({ cpBefore: 800, cpAfter: 100 })).toBe('miss');
    });

    it('flags it for black too, where the sign is inverted', () => {
      expect(classify({ color: 'b', cpBefore: -800, cpAfter: -100 })).toBe('miss');
    });

    it('flags a forced mate thrown away', () => {
      expect(classify({ cpBefore: MATE_SCORE_CP - 3, cpAfter: 50 })).toBe('miss');
    });

    it('stays a blunder when the position was never winning', () => {
      expect(classify({ cpBefore: 100, cpAfter: -600 })).toBe('blunder');
    });

    it('stays a mistake when most of the advantage survives', () => {
      // 14... b5 da partida de calibracao: cruza +500, mas segue quase ganha.
      expect(classify({ cpBefore: 876, cpAfter: 474 })).toBe('mistake');
    });

    it('does not fire on noise around the decisive threshold', () => {
      expect(classify({ cpBefore: 520, cpAfter: 480 })).toBe('excellent');
    });
  });

  /**
   * Partida de calibracao (Ryokichi x felippemiguel, chess.com 1097101088):
   * avaliacoes da nossa engine em profundidade 12, rotulo do chess.com.
   */
  describe('moves labelled by chess.com', () => {
    const cases: readonly (Partial<ClassificationInput> & {
      name: string;
      expected: MoveClassification;
    })[] = [
      { name: '6. Nb7', color: 'w', cpBefore: 14, cpAfter: -450, expected: 'blunder' },
      { name: '7. Ba6', color: 'w', cpBefore: -410, cpAfter: -876, expected: 'mistake' },
      {
        name: '8... Nxa6',
        color: 'b',
        cpBefore: -546,
        cpAfter: -541,
        playedBest: true,
        alternativeWinDrop: 30.7,
        expected: 'great',
      },
      {
        name: '9... Qb6',
        color: 'b',
        cpBefore: -557,
        cpAfter: -52,
        expected: 'miss',
      },
      { name: '11. Bf4', color: 'w', cpBefore: -66, cpAfter: -596, expected: 'blunder' },
      {
        name: '11... Nf6',
        color: 'b',
        cpBefore: -596,
        cpAfter: -145,
        expected: 'miss',
      },
      { name: '18. Qb3', color: 'w', cpBefore: -175, cpAfter: -430, expected: 'mistake' },
      {
        name: '19... a4',
        color: 'b',
        cpBefore: -521,
        cpAfter: -506,
        playedBest: true,
        alternativeWinDrop: 7.2,
        expected: 'great',
      },
    ];

    for (const { name, expected, ...input } of cases) {
      it(`agrees that ${name} is ${expected}`, () => {
        expect(classify(input)).toBe(expected);
      });
    }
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

describe('winDrop', () => {
  it('measures the loss from the mover perspective and never goes negative', () => {
    expect(winDrop(0, -200, 'w')).toBeCloseTo(winDrop(0, 200, 'b'), 10);
    expect(winDrop(0, 200, 'w')).toBe(0);
  });
});

describe('gameAccuracy', () => {
  /** Lances alternados a partir das avaliacoes de cada posicao. */
  function moves(cps: readonly number[]): readonly AccuracyMove[] {
    return cps.slice(1).map((cpAfter, index) => {
      const cpBefore = cps[index] ?? 0;
      const color = index % 2 === 0 ? 'w' : 'b';
      return {
        color,
        cpBefore,
        cpAfter,
        accuracy: moveAccuracy(cpBefore, cpAfter, color),
      };
    });
  }

  it('is zero for a side with no moves', () => {
    expect(gameAccuracy([], 'w')).toBe(0);
    expect(gameAccuracy(moves([0, 0]), 'b')).toBe(0);
  });

  it('is full when nobody loses anything', () => {
    expect(gameAccuracy(moves([20, 20, 20, 20]), 'w')).toBeCloseTo(100, 3);
  });

  it('does not let easy moves in a decided game hide the losing blunder', () => {
    // Um erro grave das brancas e 40 lances sem perda depois dele.
    const game = moves([0, -600, ...Array.from({ length: 80 }, () => -600)]);
    const white = game.filter((move) => move.color === 'w');
    const plainMean = white.reduce((sum, move) => sum + move.accuracy, 0) / white.length;

    expect(gameAccuracy(game, 'w')).toBeLessThan(plainMean - 10);
    expect(gameAccuracy(game, 'b')).toBeCloseTo(100, 3);
  });

  it('survives a move of zero accuracy', () => {
    const game: readonly AccuracyMove[] = [
      { color: 'w', cpBefore: 1_000, cpAfter: -1_000, accuracy: 0 },
    ];
    expect(gameAccuracy(game, 'w')).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(gameAccuracy(game, 'w'))).toBe(true);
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
