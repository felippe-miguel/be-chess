import { describe, expect, it } from 'vitest';

import { resolveSync } from './movesToSync.js';

describe('resolveSync', () => {
  it('returns "nothing" when local history matches the synced ply', () => {
    expect(resolveSync(['e2e4', 'e7e5'], 2)).toEqual({ kind: 'nothing' });
  });

  it('returns "nothing" for an empty history that matches a synced ply of 0', () => {
    expect(resolveSync([], 0)).toEqual({ kind: 'nothing' });
  });

  it('returns "append" with a single move when one ply ahead', () => {
    expect(resolveSync(['e2e4'], 0)).toEqual({
      kind: 'append',
      moves: [{ uci: 'e2e4', expectedPly: 1 }],
    });
  });

  it('returns "append" with multiple moves in order when several plies ahead at once', () => {
    // Caso real: o lance do humano e a resposta da engine chegam juntos.
    expect(resolveSync(['e2e4', 'e7e5', 'g1f3'], 1)).toEqual({
      kind: 'append',
      moves: [
        { uci: 'e7e5', expectedPly: 2 },
        { uci: 'g1f3', expectedPly: 3 },
      ],
    });
  });

  it('returns "truncate" with fromPly = localLength + 1 when behind the server', () => {
    // Caso de desfazer: o servidor tinha mais plies do que o historico local.
    expect(resolveSync(['e2e4'], 3)).toEqual({ kind: 'truncate', fromPly: 2 });
  });

  it('returns "truncate" with fromPly = 1 when the local history is emptied entirely', () => {
    expect(resolveSync([], 2)).toEqual({ kind: 'truncate', fromPly: 1 });
  });
});
