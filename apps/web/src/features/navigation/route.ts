/**
 * Modelo puro de rota (ADR-015): interpreta e produz `location.hash`, sem
 * nenhuma dependencia de router. Nenhum import de React ou DOM — testavel
 * em Node puro (ver ADR-008).
 */

export type Route =
  | { name: 'game' }
  | { name: 'history' }
  | { name: 'profile' }
  | { name: 'savedGame'; id: string }
  | { name: 'online'; id: string }
  | { name: 'invite'; code: string }
  /** Partida encerrada de outros; `from` e o perfil de onde se veio. */
  | { name: 'watch'; id: string; from: string | null }
  | { name: 'players' }
  | { name: 'study' }
  /** Link de convite de cadastro. */
  | { name: 'signup'; code: string }
  | { name: 'player'; id: string }
  | { name: 'compare'; a: string; b: string };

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
  // `conta` e `estatisticas` eram telas proprias: links antigos caem no perfil.
  if (
    segments.length === 1 &&
    ['perfil', 'conta', 'estatisticas'].includes(segments[0] ?? '')
  ) {
    return { name: 'profile' };
  }
  if (segments.length === 1 && segments[0] === 'partidas') {
    return { name: 'history' };
  }
  if (segments.length === 2 && segments[0] === 'partidas') {
    return { name: 'savedGame', id: decodeURIComponent(segments[1] ?? '') };
  }
  if (segments.length === 2 && segments[0] === 'jogo') {
    return { name: 'online', id: decodeURIComponent(segments[1] ?? '') };
  }
  if (segments.length === 2 && segments[0] === 'convite') {
    return { name: 'invite', code: decodeURIComponent(segments[1] ?? '') };
  }
  if (segments.length === 1 && segments[0] === 'estudos') {
    return { name: 'study' };
  }
  if (segments.length === 2 && segments[0] === 'cadastro') {
    return { name: 'signup', code: decodeURIComponent(segments[1] ?? '') };
  }
  if (segments.length === 1 && segments[0] === 'jogadores') {
    return { name: 'players' };
  }
  if (segments.length === 2 && segments[0] === 'jogador') {
    return { name: 'player', id: decodeURIComponent(segments[1] ?? '') };
  }
  if ((segments.length === 2 || segments.length === 3) && segments[0] === 'ver') {
    const from = segments[2];
    return {
      name: 'watch',
      id: decodeURIComponent(segments[1] ?? ''),
      from: from === undefined ? null : decodeURIComponent(from),
    };
  }
  if (segments.length === 3 && segments[0] === 'comparar') {
    return {
      name: 'compare',
      a: decodeURIComponent(segments[1] ?? ''),
      b: decodeURIComponent(segments[2] ?? ''),
    };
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
    case 'profile':
      return '#/perfil';
    case 'savedGame':
      return `#/partidas/${encodeURIComponent(route.id)}`;
    case 'online':
      return `#/jogo/${encodeURIComponent(route.id)}`;
    case 'invite':
      return `#/convite/${encodeURIComponent(route.code)}`;
    case 'watch': {
      const from = route.from === null ? '' : `/${encodeURIComponent(route.from)}`;
      return `#/ver/${encodeURIComponent(route.id)}${from}`;
    }
    case 'study':
      return '#/estudos';
    case 'signup':
      return `#/cadastro/${encodeURIComponent(route.code)}`;
    case 'players':
      return '#/jogadores';
    case 'player':
      return `#/jogador/${encodeURIComponent(route.id)}`;
    case 'compare':
      return `#/comparar/${encodeURIComponent(route.a)}/${encodeURIComponent(route.b)}`;
    default: {
      const exhaustiveCheck: never = route;
      return exhaustiveCheck;
    }
  }
}
