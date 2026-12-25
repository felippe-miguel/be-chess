import { describe, expect, it } from 'vitest';

import type { PlayerAnalysisDto } from '../../services/api.js';
import { analysisOf, defaultSource, splitAnalyses } from './analysisChoice.js';

const of = (id: string): PlayerAnalysisDto => ({
  player: { id, name: id },
  positions: [],
  accuracy: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('escolha da analise', () => {
  it('prefere a minha', () => {
    const choice = splitAnalyses([of('me'), of('them')], 'me');
    expect(choice.others.map((other) => other.player.id)).toEqual(['them']);
    expect(defaultSource(choice)).toBe('mine');
  });

  it('sem a minha usa a do adversario, sem toma-la como minha', () => {
    const choice = splitAnalyses([of('them')], 'me');
    expect(choice.mine).toBeNull();
    expect(defaultSource(choice)).toBe('them');
    expect(analysisOf(choice, 'them')?.player.id).toBe('them');
  });

  it('quem assiste ve as dos dois', () => {
    const choice = splitAnalyses([of('a'), of('b')], 'spectator');
    expect(choice.mine).toBeNull();
    expect(choice.others).toHaveLength(2);
    expect(analysisOf(choice, 'b')?.player.id).toBe('b');
  });

  it('sem nenhuma, a proxima gravada e a minha', () => {
    expect(defaultSource(splitAnalyses([], 'me'))).toBe('mine');
  });
});
