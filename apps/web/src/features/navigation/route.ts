/**
 * Modelo puro de rota (ADR-015): interpreta e produz `location.hash`, sem
 * nenhuma dependencia de router. Nenhum import de React ou DOM — testavel
 * em Node puro (ver ADR-008).
 */

export type Route =
  | { name: 'game' }
  | { name: 'history' }
  | { name: 'account' }
  | { name: 'stats' }
  | { name: 'savedGame'; id: string };

/**
 * Interpreta `location.hash`. Aceita com ou sem `#` inicial, com ou sem `/`
 * final, e hash vazia. Qualquer hash desconhecida cai na tela de jogo, em
 * vez de travar a navegacao.
 */
export function parseRoute(hash: string): Route {
  const trimmed = hash.trim();
  const withoutHash = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  const withoutTrailingSlash = withoutHash.replace(/\/+$/, '');
  const segments = withoutTrailingSlash
    .split('/')
    .filter((segment) => segment.length > 0);

  if (segments.length === 0) {
    return { name: 'game' };
  }
  if (segments.length === 1 && segments[0] === 'conta') {
    return { name: 'account' };
  }
  if (segments.length === 1 && segments[0] === 'estatisticas') {
    return { name: 'stats' };
  }
  if (segments.length === 1 && segments[0] === 'partidas') {
    return { name: 'history' };
  }
  if (segments.length === 2 && segments[0] === 'partidas') {
    return { name: 'savedGame', id: decodeURIComponent(segments[1] ?? '') };
  }
  return { name: 'game' };
}

/** Hash canonica de uma rota, incluindo o `#`. */
export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'game':
      return '#/';
    case 'history':
      return '#/partidas';
    case 'account':
      return '#/conta';
    case 'stats':
      return '#/estatisticas';
    case 'savedGame':
      return `#/partidas/${encodeURIComponent(route.id)}`;
    default: {
      const exhaustiveCheck: never = route;
      return exhaustiveCheck;
    }
  }
}
