import { describe, expect, it } from 'vitest';

import { watchOrientation } from './watch.js';

const player = (id: string) => ({ id, name: id, avatarUrl: null });

describe('watchOrientation', () => {
  it('abre do lado do jogador de quem se veio', () => {
    const online = { blackPlayer: player('b'), playerId: 'a', playerColor: null };
    expect(watchOrientation(online, 'b')).toBe('black');
    expect(watchOrientation(online, 'a')).toBe('white');
    expect(watchOrientation(online, null)).toBe('white');
  });

  it('usa a cor do dono nas partidas contra o computador', () => {
    const engine = { blackPlayer: null, playerId: 'a', playerColor: 'b' as const };
    expect(watchOrientation(engine, 'a')).toBe('black');
  });
});
