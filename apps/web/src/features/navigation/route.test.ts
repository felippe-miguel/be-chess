import { describe, expect, it } from 'vitest';

import { parseRoute, routeToHash, type Route } from './route.js';

describe('parseRoute', () => {
  it('parses the empty hash as the home route', () => {
    expect(parseRoute('')).toEqual({ name: 'home' });
  });

  it('parses "#/" as the home route', () => {
    expect(parseRoute('#/')).toEqual({ name: 'home' });
  });

  it('parses "#" (no trailing slash) as the home route', () => {
    expect(parseRoute('#')).toEqual({ name: 'home' });
  });

  it('parses "#/partidas" as the history route', () => {
    expect(parseRoute('#/partidas')).toEqual({ name: 'history' });
  });

  it('parses "#/partidas/" (trailing slash) as the history route', () => {
    expect(parseRoute('#/partidas/')).toEqual({ name: 'history' });
  });

  it('parses "#/partidas/<id>" as the old address of a game', () => {
    expect(parseRoute('#/partidas/abc-123')).toEqual({
      name: 'game',
      id: 'abc-123',
    });
  });

  it('parses "#/partidas/<id>/" (trailing slash) as the old address of a game', () => {
    expect(parseRoute('#/partidas/abc-123/')).toEqual({
      name: 'game',
      id: 'abc-123',
    });
  });

  it('accepts a hash without the leading "#"', () => {
    expect(parseRoute('/partidas')).toEqual({ name: 'history' });
  });

  it('decodes a percent-encoded id', () => {
    expect(parseRoute('#/partidas/id%20com%20espaco')).toEqual({
      name: 'game',
      id: 'id com espaco',
    });
  });

  it('falls back to the home route for an unknown hash', () => {
    expect(parseRoute('#/alguma-rota-desconhecida')).toEqual({ name: 'home' });
  });

  it('falls back to the home route for too many segments', () => {
    expect(parseRoute('#/partidas/abc/extra')).toEqual({ name: 'home' });
  });
});

describe('rotas antigas', () => {
  it.each(['#/conta', '#/estatisticas'])('%s cai no perfil', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'profile' });
  });
});

describe('routeToHash', () => {
  it('produces "#/" for the home route', () => {
    expect(routeToHash({ name: 'home' })).toBe('#/');
  });

  it('produces "#/partidas" for the history route', () => {
    expect(routeToHash({ name: 'history' })).toBe('#/partidas');
  });

  it('percent-encodes the id of a game route', () => {
    expect(routeToHash({ name: 'game', id: 'id com espaco' })).toBe(
      '#/partida/id%20com%20espaco',
    );
  });
});

describe('round-trip parseRoute(routeToHash(route))', () => {
  const routes: Route[] = [
    { name: 'home' },
    { name: 'game', id: null },
    { name: 'newGame', invite: false },
    { name: 'newGame', invite: true },
    { name: 'study', item: null },
    { name: 'study', item: 'mate-em-1' },
    { name: 'history' },
    { name: 'profile' },
    { name: 'game', id: 'abc-123' },
    { name: 'online', id: 'abc-123' },
    { name: 'invite', code: 'XyZ_9-a' },
    { name: 'players' },
    { name: 'player', id: 'p-1' },
    { name: 'watch', id: 'g-1', from: null },
    { name: 'watch', id: 'g-1', from: 'p-1' },
    { name: 'compare', a: 'p-1', b: 'p-2' },
    { name: 'game', id: 'id com espaco & caracteres/estranhos' },
  ];

  it.each(routes)('round-trips %o', (route) => {
    expect(parseRoute(routeToHash(route))).toEqual(route);
  });
});
