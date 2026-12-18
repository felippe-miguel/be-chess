import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { chessRules, STARTING_FEN } from '@chesslab/chess-core';
import type { AppliedMove, Fen } from '@chesslab/chess-core';

import {
  createOpeningBook,
  openingAtPly,
  openingsByPly,
  parseOpeningBookData,
  toEpd,
  type OpeningBookData,
} from './openingBook.js';

/**
 * Joga SAN de verdade para obter FENs coerentes. Os testes precisam de
 * posicoes reais, nao de strings inventadas: o ponto da base e justamente
 * casar posicao.
 */
function play(sans: readonly string[]): readonly AppliedMove[] {
  const game = chessRules.createGame();
  return sans.map((san) => {
    const applied = game.move(san);
    if (applied === null) {
      throw new Error(`SAN invalido no teste: ${san}`);
    }
    return applied;
  });
}

/** A EPD da posicao alcancada por estes lances. */
function epdAfter(sans: readonly string[]): string {
  const history = play(sans);
  const last = history.at(-1);
  if (last === undefined) {
    throw new Error('nenhum lance');
  }
  return toEpd(last.fenAfter);
}

/**
 * Base minima: a Siciliana por dois caminhos de lances diferentes que levam a
 * mesma posicao, mais a Defesa Francesa.
 */
const DATA: OpeningBookData = {
  names: [
    ['B00', "King's Pawn Game"],
    ['B20', 'Sicilian Defense'],
    ['B27', 'Sicilian Defense: Nf3 line'],
    ['C00', 'French Defense'],
  ],
  positions: {
    [epdAfter(['e4'])]: 0,
    [epdAfter(['e4', 'c5'])]: 1,
    [epdAfter(['e4', 'c5', 'Nf3'])]: 2,
    [epdAfter(['e4', 'e6'])]: 3,
  },
};

const book = createOpeningBook(DATA);

describe('toEpd', () => {
  it('keeps the four fields that identify the position', () => {
    expect(toEpd(STARTING_FEN)).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -',
    );
  });

  it('collapses positions that differ only by the move counters', () => {
    const early =
      'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3' as Fen;
    const late =
      'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 9 21' as Fen;
    expect(toEpd(early)).toBe(toEpd(late));
  });
});

describe('createOpeningBook', () => {
  it('finds a known position', () => {
    const history = play(['e4', 'c5']);
    expect(book.lookup(history[1]!.fenAfter)).toEqual({
      eco: 'B20',
      name: 'Sicilian Defense',
    });
  });

  it('returns null outside the book', () => {
    const history = play(['a4', 'h5']);
    expect(book.lookup(history[1]!.fenAfter)).toBeNull();
  });

  it('matches by position, so a transposition stays in the book', () => {
    // 1. Nf3 c5 2. e4 chega na mesma posicao que 1. e4 c5 2. Nf3, por outra
    // ordem de lances. Indexar sequencia erraria este caso.
    const transposed = play(['Nf3', 'c5', 'e4']);
    expect(book.lookup(transposed[2]!.fenAfter)).toEqual({
      eco: 'B27',
      name: 'Sicilian Defense: Nf3 line',
    });
  });

  it('reports how many positions it knows', () => {
    expect(book.size).toBe(4);
  });

  it('treats an index pointing past the name table as outside the book', () => {
    const broken = createOpeningBook({
      names: [],
      positions: { [epdAfter(['e4'])]: 7 },
    });
    const history = play(['e4']);
    expect(broken.lookup(history[0]!.fenAfter)).toBeNull();
  });
});

describe('parseOpeningBookData', () => {
  it('accepts the generated shape', () => {
    expect(parseOpeningBookData({ names: [['A00', 'x']], positions: { a: 0 } })).toEqual({
      names: [['A00', 'x']],
      positions: { a: 0 },
    });
  });

  it.each([
    ['null', null],
    ['a string', 'openings'],
    ['names missing', { positions: {} }],
    ['positions missing', { names: [] }],
    ['a name row that is not a pair of strings', { names: [['A00']], positions: {} }],
    ['a position index that is not a number', { names: [], positions: { a: 'nope' } }],
  ])('rejects %s', (_label, value) => {
    expect(parseOpeningBookData(value)).toBeNull();
  });
});

describe('openingsByPly', () => {
  it('labels every ply while the game follows theory', () => {
    const openings = openingsByPly(STARTING_FEN, play(['e4', 'c5', 'Nf3']), book);
    expect([...openings.keys()]).toEqual([1, 2, 3]);
    expect(openings.get(3)?.name).toBe('Sicilian Defense: Nf3 line');
  });

  it('stops at the first move outside the book', () => {
    const openings = openingsByPly(STARTING_FEN, play(['e4', 'a6', 'Nf3']), book);
    expect([...openings.keys()]).toEqual([1]);
  });

  it('does not re-enter the book after the game left it', () => {
    // 1. e4 Na6 sai da base; 2. Nf3 ... nao volta a ser teoria so porque uma
    // posicao posterior esta catalogada.
    const openings = openingsByPly(STARTING_FEN, play(['e4', 'Na6', 'Nf3', 'c5']), book);
    expect([...openings.keys()]).toEqual([1]);
  });

  it('never labels a game that started from an arbitrary position', () => {
    const fen = '8/8/4k3/8/8/4K3/8/8 w - - 0 1' as Fen;
    const openings = openingsByPly(fen, play(['e4', 'c5']), book);
    expect(openings.size).toBe(0);
  });

  it('is empty for a game with no moves', () => {
    expect(openingsByPly(STARTING_FEN, [], book).size).toBe(0);
  });
});

describe('openingAtPly', () => {
  const openings = openingsByPly(STARTING_FEN, play(['e4', 'c5', 'Nf3']), book);

  it('returns the opening of the viewed ply', () => {
    expect(openingAtPly(openings, 2)?.name).toBe('Sicilian Defense');
  });

  it('carries the name forward past the end of theory', () => {
    expect(openingAtPly(openings, 20)?.name).toBe('Sicilian Defense: Nf3 line');
  });

  it('returns null before the first move', () => {
    expect(openingAtPly(openings, 0)).toBeNull();
  });
});

/**
 * Contra o arquivo **real**, e nao contra uma base de brinquedo: o que falhou
 * em producao nao foi a logica, e sim a base nao chegar ate ela. Este teste
 * amarra as duas pontas — se `generate-openings.mjs` mudar o formato das
 * chaves, ou se o `chess-core` passar a emitir FEN diferente, aqui quebra.
 */
describe('a base gerada de verdade', () => {
  const file = join(
    dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
    '..',
    'public',
    'openings.json',
  );
  const data = parseOpeningBookData(JSON.parse(readFileSync(file, 'utf8')));

  it('tem o formato que o carregador espera', () => {
    expect(data).not.toBeNull();
  });

  it('reconhece uma abertura comum jogada pelo chess-core', () => {
    const real = createOpeningBook(data!);
    const game = chessRules.createGame();
    const history = ['e4', 'c5', 'Nf3', 'd6'].map((san) => {
      const applied = game.move(san);
      if (applied === null) {
        throw new Error(`SAN invalido no teste: ${san}`);
      }
      return applied;
    });

    const openings = openingsByPly(STARTING_FEN, history, real);

    expect([...openings.keys()]).toEqual([1, 2, 3, 4]);
    expect(openings.get(4)?.name).toContain('Sicilian');
  });
});
