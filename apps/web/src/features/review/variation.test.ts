import { STARTING_FEN, type Square } from '@bechess/chess-core';
import { describe, expect, it } from 'vitest';

import {
  playInVariation,
  variationFen,
  variationFromLine,
  type Variation,
} from './variation.js';

function play(variation: Variation | null, from: Square, to: Square): Variation {
  const next = playInVariation(STARTING_FEN, variation, { from, to });
  if (next === null) {
    throw new Error(`lance ilegal: ${from}${to}`);
  }
  return next;
}

const sans = (variation: Variation) => variation.moves.map((move) => move.san);

describe('playInVariation', () => {
  it('cria o ramo no primeiro lance e encadeia os seguintes', () => {
    const line = play(play(null, 'e2', 'e4'), 'e7', 'e5');

    expect(sans(line)).toEqual(['e4', 'e5']);
    expect(line.cursor).toBe(2);
    expect(variationFen(STARTING_FEN, line)).toBe(line.moves[1]?.fenAfter);
  });

  it('recusa lance ilegal', () => {
    expect(playInVariation(STARTING_FEN, null, { from: 'e2', to: 'e5' })).toBeNull();
  });

  it('repetir o proximo lance so avanca, sem cortar a linha', () => {
    const line = play(play(null, 'e2', 'e4'), 'e7', 'e5');

    const replayed = play({ ...line, cursor: 0 }, 'e2', 'e4');

    expect(sans(replayed)).toEqual(['e4', 'e5']);
    expect(replayed.cursor).toBe(1);
  });

  it('um lance diferente no meio descarta o que vinha depois', () => {
    const line = play(play(null, 'e2', 'e4'), 'e7', 'e5');

    const changed = play({ ...line, cursor: 1 }, 'c7', 'c5');

    expect(sans(changed)).toEqual(['e4', 'c5']);
    expect(changed.cursor).toBe(2);
  });
});

describe('variationFen', () => {
  it('e a posicao de origem sem ramo e com o cursor no inicio', () => {
    const line = play(null, 'e2', 'e4');

    expect(variationFen(STARTING_FEN, null)).toBe(STARTING_FEN);
    expect(variationFen(STARTING_FEN, { ...line, cursor: 0 })).toBe(STARTING_FEN);
  });
});

describe('variationFromLine', () => {
  it('cria o ramo com a linha toda e o cursor no primeiro lance', () => {
    const line = variationFromLine(STARTING_FEN, ['e4', 'e5', 'Nf3']);

    expect(line === null ? null : sans(line)).toEqual(['e4', 'e5', 'Nf3']);
    expect(line?.cursor).toBe(1);
  });

  it('para no primeiro lance ilegal', () => {
    const line = variationFromLine(STARTING_FEN, ['e4', 'e4', 'Nf3']);

    expect(line === null ? null : sans(line)).toEqual(['e4']);
  });

  it('e null quando nenhum lance vale', () => {
    expect(variationFromLine(STARTING_FEN, ['Ke2'])).toBeNull();
    expect(variationFromLine(STARTING_FEN, [])).toBeNull();
  });
});
