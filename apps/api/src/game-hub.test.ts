import { describe, expect, it, vi } from 'vitest';

import { GameHub, MAX_CONNECTIONS_PER_PLAYER, type GameListener } from './game-hub.js';

function listener(playerId: string) {
  return {
    playerId,
    changed: vi.fn(),
    presence: vi.fn<GameListener['presence']>(),
    close: vi.fn(),
  };
}

describe('GameHub', () => {
  it('avisa so os assinantes da partida, ate o cancelamento', () => {
    const hub = new GameHub();
    const mine = listener('ana');
    const other = listener('bia');
    const unsubscribe = hub.subscribe('g1', mine);
    hub.subscribe('g2', other);

    hub.publish('g1');
    unsubscribe();
    unsubscribe();
    hub.publish('g1');

    expect(mine.changed).toHaveBeenCalledTimes(1);
    expect(other.changed).not.toHaveBeenCalled();
  });

  it('a presenca muda na primeira entrada e na ultima saida do jogador', () => {
    const hub = new GameHub();
    const ana = listener('ana');
    hub.subscribe('g1', ana);
    const leaveFirst = hub.subscribe('g1', listener('bia'));
    const leaveSecond = hub.subscribe('g1', listener('bia'));

    expect(ana.presence).toHaveBeenCalledTimes(2);
    leaveFirst();
    expect(ana.presence).toHaveBeenCalledTimes(2);
    leaveSecond();
    expect(ana.presence).toHaveBeenLastCalledWith(new Set(['ana']));
  });

  it('passando do limite, fecha a conexao mais antiga do jogador', () => {
    const hub = new GameHub();
    const connections = Array.from({ length: MAX_CONNECTIONS_PER_PLAYER + 1 }, () =>
      listener('ana'),
    );
    for (const connection of connections) {
      hub.subscribe('g1', connection);
    }

    expect(connections.map((c) => c.close.mock.calls.length)).toEqual([1, 0, 0, 0, 0, 0]);
    hub.publish('g1');
    expect(connections[0]!.changed).not.toHaveBeenCalled();
  });

  it('closeAll encerra tudo e recusa assinatura nova', () => {
    const hub = new GameHub();
    const before = listener('ana');
    const after = listener('bia');
    hub.subscribe('g1', before);
    hub.closeAll();
    hub.subscribe('g1', after);

    expect(before.close).toHaveBeenCalled();
    expect(after.close).toHaveBeenCalled();
    hub.publish('g1');
    expect(after.changed).not.toHaveBeenCalled();
  });
});
