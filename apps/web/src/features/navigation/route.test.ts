import { describe, expect, it } from 'vitest';

import { parseRoute, routeToHash, type Route } from './route.js';

describe('parseRoute', () => {
  it('parses the empty hash as the game route', () => {
    expect(parseRoute('')).toEqual({ name: 'game' });
  });

  it('parses "#/" as the game route', () => {
    expect(parseRoute('#/')).toEqual({ name: 'game' });
  });

  it('parses "#" (no trailing slash) as the game route', () => {
    expect(parseRoute('#')).toEqual({ name: 'game' });
  });

  it('parses "#/partidas" as the history route', () => {
    expect(parseRoute('#/partidas')).toEqual({ name: 'history' });
  });

  it('parses "#/partidas/" (trailing slash) as the history route', () => {
    expect(parseRoute('#/partidas/')).toEqual({ name: 'history' });
  });

  it('parses "#/partidas/<id>" as a saved game route', () => {
    expect(parseRoute('#/partidas/abc-123')).toEqual({
      name: 'savedGame',
      id: 'abc-123',
    });
  });

  it('parses "#/partidas/<id>/" (trailing slash) as a saved game route', () => {
    expect(parseRoute('#/partidas/abc-123/')).toEqual({
      name: 'savedGame',
      id: 'abc-123',
    });
  });

  it('accepts a hash without the leading "#"', () => {
    expect(parseRoute('/partidas')).toEqual({ name: 'history' });
  });

  it('decodes a percent-encoded id', () => {
    expect(parseRoute('#/partidas/id%20com%20espaco')).toEqual({
      name: 'savedGame',
      id: 'id com espaco',
    });
  });

  it('falls back to the game route for an unknown hash', () => {
    expect(parseRoute('#/alguma-rota-desconhecida')).toEqual({ name: 'game' });
  });

  it('falls back to the game route for too many segments', () => {
    expect(parseRoute('#/partidas/abc/extra')).toEqual({ name: 'game' });
  });
});

describe('rotas antigas', () => {
  it.each(['#/conta', '#/estatisticas'])('%s cai no perfil', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'profile' });
  });
});

describe('routeToHash', () => {
  it('produces "#/" for the game route', () => {
    expect(routeToHash({ name: 'game' })).toBe('#/');
  });

  it('produces "#/partidas" for the history route', () => {
    expect(routeToHash({ name: 'history' })).toBe('#/partidas');
  });

  it('percent-encodes the id of a saved game route', () => {
    expect(routeToHash({ name: 'savedGame', id: 'id com espaco' })).toBe(
      '#/partidas/id%20com%20espaco',
    );
  });
});

describe('round-trip parseRoute(routeToHash(route))', () => {
  const routes: Route[] = [
    { name: 'game' },
    { name: 'history' },
    { name: 'profile' },
    { name: 'savedGame', id: 'abc-123' },
    { name: 'online', id: 'abc-123' },
    { name: 'invite', code: 'XyZ_9-a' },
    { name: 'players' },
    { name: 'player', id: 'p-1' },
    { name: 'watch', id: 'g-1', from: null },
    { name: 'watch', id: 'g-1', from: 'p-1' },
    { name: 'compare', a: 'p-1', b: 'p-2' },
    { name: 'savedGame', id: 'id com espaco & caracteres/estranhos' },
  ];

  it.each(routes)('round-trips %o', (route) => {
    expect(parseRoute(routeToHash(route))).toEqual(route);
  });
});
