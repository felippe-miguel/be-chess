import { describe, expect, it } from 'vitest';

import type { GameDto, GameWithMoves, MoveDto } from '../../services/api.js';
import {
  boardUcis,
  canClaimAbandonment,
  confirmMove,
  inviteUrl,
  opensInOnlineView,
  opponentName,
  reconcile,
  rematchState,
  type OnlineState,
} from './onlineSync.js';

const at = (second: number) => `2026-01-01T00:00:${String(second).padStart(2, '0')}.000Z`;

function game(overrides: Partial<GameDto> = {}): GameDto {
  return {
    id: 'g1',
    playerId: 'me',
    opponentType: 'online',
    playerColor: 'w',
    engine: null,
    whiteName: null,
    blackName: null,
    whiteElo: null,
    blackElo: null,
    sourcePgn: null,
    initialFen: 'startpos',
    currentFen: 'startpos',
    status: 'in_progress',
    result: null,
    resultReason: null,
    timeControl: null,
    clock: null,
    whitePlayer: { id: 'me', name: 'Ana', avatarUrl: null },
    blackPlayer: { id: 'them', name: 'Bia', avatarUrl: null },
    inviteCode: null,
    drawOfferedBy: null,
    rematchGameId: null,
    viewerRole: 'participant',
    createdAt: at(0),
    updatedAt: at(0),
    ...overrides,
  };
}

const move = (ply: number, uci: string): MoveDto => ({
  ply,
  uci,
  san: uci,
  fenBefore: '',
  fenAfter: '',
  clockRemainingMs: null,
});

const E4 = move(1, 'e2e4');
const E5 = move(2, 'e7e5');

function snapshot(
  moves: MoveDto[],
  second: number,
  overrides: Partial<GameDto> = {},
): GameWithMoves {
  return { game: game(overrides), moves, serverNow: at(second) };
}

/** e2e4 no tabuleiro, ainda sem resposta. */
const inFlight: OnlineState = {
  ...snapshot([], 5),
  pending: { uci: 'e2e4', ply: 1 },
};

describe('reconcile', () => {
  it('aceita o primeiro snapshot e um igual ao local', () => {
    const state = reconcile(null, snapshot([E4], 5));
    const same = reconcile(state, snapshot([E4], 6, { drawOfferedBy: 'b' }));
    expect(boardUcis(same)).toEqual(['e2e4']);
    expect(same.game.drawOfferedBy).toBe('b');
  });

  it('adota lances a mais', () => {
    const state = reconcile(null, snapshot([E4], 5));
    expect(boardUcis(reconcile(state, snapshot([E4, E5], 6)))).toEqual(['e2e4', 'e7e5']);
  });

  it('em divergencia vale o servidor', () => {
    const next = reconcile(inFlight, snapshot([move(1, 'd2d4')], 6));
    expect(boardUcis(next)).toEqual(['d2d4']);
  });

  it('nao apaga o lance em voo com um snapshot atrasado', () => {
    const next = reconcile(inFlight, snapshot([], 6, { drawOfferedBy: 'b' }));
    expect(boardUcis(next)).toEqual(['e2e4']);
    expect(next.game.drawOfferedBy).toBe('b');
  });

  it('encerra o lance em voo quando o snapshot ja o traz ou a partida acabou', () => {
    expect(reconcile(inFlight, snapshot([E4], 6)).pending).toBeNull();
    const over = reconcile(inFlight, snapshot([], 6, { status: 'finished' }));
    expect(boardUcis(over)).toEqual([]);
  });

  it('descarta snapshot velho que chega depois de um novo', () => {
    const state = reconcile(null, snapshot([E4, E5], 9));
    expect(reconcile(state, snapshot([E4], 8))).toBe(state);
    expect(reconcile(state, snapshot([E4], 10))).toBe(state);
  });

  it('nao volta de um fim', () => {
    const state = reconcile(null, snapshot([E4], 5, { status: 'finished' }));
    expect(reconcile(state, snapshot([E4], 6))).toBe(state);
  });

  it('troca de partida sem comparar', () => {
    const state = reconcile(null, snapshot([E4], 9));
    expect(reconcile(state, snapshot([], 1, { id: 'g2' })).game.id).toBe('g2');
  });
});

describe('confirmMove', () => {
  it('confirma o lance em voo', () => {
    const next = confirmMove(inFlight, { move: E4, game: game(), serverNow: at(6) });
    expect(next.moves).toEqual([E4]);
    expect(next.pending).toBeNull();
  });

  it('nao duplica o que o evento ja trouxe', () => {
    const state = reconcile(inFlight, snapshot([E4], 7));
    expect(confirmMove(state, { move: E4, game: game(), serverNow: at(6) })).toBe(state);
  });
});

describe('canClaimAbandonment', () => {
  const later = '2026-01-04T00:00:00.000Z';
  it('so na vez do outro, sem relogio, depois de 3 dias', () => {
    expect(canClaimAbandonment(game(), 'b', later)).toBe(true);
    expect(canClaimAbandonment(game(), 'w', later)).toBe(false);
    expect(canClaimAbandonment(game(), 'b', '2026-01-03T23:59:59.000Z')).toBe(false);
    expect(
      canClaimAbandonment(
        game({ timeControl: { initialMs: 60_000, incrementMs: 0 } }),
        'b',
        later,
      ),
    ).toBe(false);
    expect(canClaimAbandonment(game({ status: 'finished' }), 'b', later)).toBe(false);
  });
});

describe('rematchState', () => {
  it('distingue quem pediu', () => {
    expect(rematchState(null, 'me')).toBe('requested-by-them');
    expect(rematchState({ status: 'waiting', playerId: 'me' }, 'me')).toBe(
      'requested-by-me',
    );
    expect(rematchState({ status: 'waiting', playerId: 'them' }, 'me')).toBe(
      'requested-by-them',
    );
    expect(rematchState({ status: 'in_progress', playerId: 'me' }, 'me')).toBe('started');
    expect(rematchState({ status: 'finished', playerId: 'me' }, 'me')).toBe('over');
  });
});

describe('partida online', () => {
  it('abre na tela propria enquanto nao terminou', () => {
    expect(opensInOnlineView(game({ status: 'waiting' }))).toBe(true);
    expect(opensInOnlineView(game())).toBe(true);
    expect(opensInOnlineView(game({ status: 'finished' }))).toBe(false);
    expect(opensInOnlineView(game({ opponentType: 'human' }))).toBe(false);
  });

  it('nomeia o adversario pela minha cor', () => {
    expect(opponentName(game())).toBe('Bia');
    expect(opponentName(game({ playerColor: 'b' }))).toBe('Ana');
    expect(opponentName(game({ blackPlayer: null }))).toBeNull();
  });

  it('monta o link de convite', () => {
    expect(inviteUrl('https://x.test', 'ab c')).toBe('https://x.test/#/convite/ab%20c');
  });
});
