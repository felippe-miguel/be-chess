import { describe, expect, it } from 'vitest';

import { parseRoute } from './route.js';
import { ACCOUNT_ROUTES, NAV_ITEMS, sidebarMode } from './sidebar.js';

describe('sidebarMode', () => {
  it.each([
    '#/partida',
    '#/partida/nova',
    '#/partida/abc',
    '#/jogo/abc',
    '#/ver/abc',
    '#/estudos/meus-erros',
  ])('recolhe onde ha tabuleiro: %s', (hash) => {
    expect(sidebarMode(parseRoute(hash))).toBe('rail');
  });

  it.each(['', '#/partidas', '#/perfil', '#/estudos', '#/jogadores', '#/convite/abc'])(
    'fica aberta nas telas de painel: %s',
    (hash) => {
      expect(sidebarMode(parseRoute(hash))).toBe('full');
    },
  );
});

describe('NAV_ITEMS', () => {
  it('cada rota marca no maximo um lugar do menu', () => {
    const marked = [...NAV_ITEMS.flatMap((item) => item.active), ...ACCOUNT_ROUTES];
    expect(new Set(marked).size).toBe(marked.length);
  });
});
