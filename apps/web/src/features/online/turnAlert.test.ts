import { describe, expect, it } from 'vitest';

import type { GameDto, MoveDto } from '../../services/api.js';
import {
  isMyTurn,
  NOTIFICATION_TITLE,
  notificationBody,
  notificationTag,
  shouldNotify,
  tabTitle,
  TAB_TITLE_DEFAULT,
  TAB_TITLE_MY_TURN,
} from './turnAlert.js';
import type { OnlineState } from './onlineSync.js';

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
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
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

function state(
  moves: MoveDto[],
  overrides: Partial<GameDto> = {},
  pending: OnlineState['pending'] = null,
): OnlineState {
  return {
    game: game(overrides),
    moves,
    serverNow: '2026-01-01T00:00:10.000Z',
    pending,
  };
}

describe('isMyTurn', () => {
  it('vez das brancas: numero par de lances e eu jogo de branco', () => {
    expect(isMyTurn(state([], { playerColor: 'w' }))).toBe(true);
    expect(
      isMyTurn(state([move(1, 'e2e4'), move(2, 'e7e5')], { playerColor: 'w' })),
    ).toBe(true);
  });

  it('vez das pretas: numero impar de lances e eu jogo de preto', () => {
    expect(isMyTurn(state([move(1, 'e2e4')], { playerColor: 'b' }))).toBe(true);
    expect(isMyTurn(state([], { playerColor: 'b' }))).toBe(false);
  });

  it('nao e minha vez com lance pendente, mesmo na paridade certa', () => {
    expect(isMyTurn(state([], { playerColor: 'w' }, { uci: 'e2e4', ply: 1 }))).toBe(
      false,
    );
  });

  it('nao e minha vez fora de in_progress, nem sem cor definida', () => {
    expect(isMyTurn(state([], { status: 'waiting' }))).toBe(false);
    expect(isMyTurn(state([], { status: 'finished' }))).toBe(false);
    expect(isMyTurn(state([], { playerColor: null }))).toBe(false);
  });

  it('estado nulo nunca e minha vez', () => {
    expect(isMyTurn(null)).toBe(false);
  });
});

describe('shouldNotify', () => {
  it('nao notifica na primeira carga do estado', () => {
    expect(shouldNotify(null, state([], { playerColor: 'w' }))).toBe(false);
  });

  it('notifica na transicao normal: o adversario jogou e agora e minha vez', () => {
    const previous = state([move(1, 'e2e4')], { playerColor: 'w' }); // vez do adversario (preto)
    const current = state([move(1, 'e2e4'), move(2, 'e7e5')], { playerColor: 'w' });
    expect(shouldNotify(previous, current)).toBe(true);
  });

  it('nao notifica em snapshot repetido, sem transicao', () => {
    const previous = state([move(1, 'e2e4')], { playerColor: 'b' });
    const current = state([move(1, 'e2e4')], { playerColor: 'b', drawOfferedBy: 'w' });
    expect(shouldNotify(previous, current)).toBe(false);
  });

  it('nao notifica a reversao de um lance meu que falhou', () => {
    // Pending fica e volta a null sem mudar a quantidade de lances confirmados.
    const previous = state([], { playerColor: 'w' }, { uci: 'e2e4', ply: 1 });
    const current = state([], { playerColor: 'w' });
    expect(shouldNotify(previous, current)).toBe(false);
  });

  it('notifica o convite aceito, com a vez ja sendo minha', () => {
    const previous = state([], { playerColor: 'w', status: 'waiting' });
    const current = state([], { playerColor: 'w', status: 'in_progress' });
    expect(shouldNotify(previous, current)).toBe(true);
  });

  it('nao notifica quando a partida encerra', () => {
    const previous = state([move(1, 'e2e4')], { playerColor: 'b' });
    const current = state([move(1, 'e2e4')], { playerColor: 'b', status: 'finished' });
    expect(shouldNotify(previous, current)).toBe(false);
  });

  it('nao notifica se a partida mudou', () => {
    const previous = state([], { playerColor: 'w', id: 'g1' });
    const current = state([move(1, 'e2e4'), move(2, 'e7e5')], {
      playerColor: 'w',
      id: 'g2',
    });
    expect(shouldNotify(previous, current)).toBe(false);
  });
});

describe('notificationBody', () => {
  it('sem lances ainda: o adversario entrou na partida', () => {
    expect(notificationBody(state([], { playerColor: 'w' }))).toBe(
      'Bia entrou na partida.',
    );
  });

  it('com lances: o adversario jogou', () => {
    expect(notificationBody(state([move(1, 'e2e4')], { playerColor: 'b' }))).toBe(
      'Ana jogou.',
    );
  });
});

describe('titulo', () => {
  it('titulo e constante da notificacao', () => {
    expect(NOTIFICATION_TITLE).toBe('Sua vez');
  });

  it('tag por partida', () => {
    expect(notificationTag('g1')).toBe(notificationTag('g1'));
    expect(notificationTag('g1')).not.toBe(notificationTag('g2'));
  });

  it('titulo da aba muda com a vez', () => {
    expect(tabTitle(state([], { playerColor: 'w' }))).toBe(TAB_TITLE_MY_TURN);
    expect(tabTitle(state([], { playerColor: 'b' }))).toBe(TAB_TITLE_DEFAULT);
    expect(tabTitle(null)).toBe(TAB_TITLE_DEFAULT);
  });
});
