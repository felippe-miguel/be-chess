import { describe, expect, it } from 'vitest';

import type { GameDto } from '../../services/api.js';
import { compareSides } from './comparison.js';

const game = (color: 'w' | 'b', mistakes: Record<string, number>): GameDto =>
  ({
    status: 'finished',
    initialFen: 'x w - - 0 1',
    currentFen: 'x w - - 0 3',
    result: '1-0',
    playerColor: color,
    whiteName: null,
    blackName: null,
    timeControl: null,
    sourcePgn: null,
    createdAt: '2026-01-01',
    accuracy: {
      white: 90,
      black: 60,
      mistakes: { white: mistakes, black: mistakes },
    },
  }) as GameDto;

describe('compareSides', () => {
  it('poe os dois lado a lado, com os tipos de erro de ambos', () => {
    const sections = compareSides(
      { games: [game('w', { fork: 2 })], names: [] },
      { games: [game('b', { pin: 1 })], names: [] },
    );
    const rows = (title: string) =>
      sections.find((section) => section.title === title)?.rows;

    expect(rows('Comparativo geral')?.[1]).toEqual({
      label: 'Vitórias',
      a: '1 (100%)',
      b: '0 (0%)',
      best: 'a',
    });
    expect(rows('Comparativo geral')?.[3]?.best).toBe('a');
    expect(rows('Desempenho médio')).toEqual([
      { label: 'Precisão média', a: '90%', b: '60%', best: 'a' },
      { label: 'Lances por partida', a: '2', b: '2' },
      { label: 'Aberturas diferentes', a: '0', b: '0' },
    ]);
    expect(rows('Erros por partida, por tipo')).toEqual([
      { label: 'Garfo', a: '2', b: '0' },
      { label: 'Cravada', a: '0', b: '1' },
    ]);
    expect(rows('Aberturas mais jogadas')).toBeUndefined();
  });
});
