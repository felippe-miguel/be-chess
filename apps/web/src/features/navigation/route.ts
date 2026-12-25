/**
 * Modelo puro de rota (ADR-015): interpreta e produz `location.hash`, sem
 * nenhuma dependencia de router. Nenhum import de React ou DOM — testavel
 * em Node puro (ver ADR-008).
 */

export type Route =
  | { name: 'home' }
  /** `null` retoma a partida ativa; sem conta, a partida nunca tem id. */
  | { name: 'game'; id: string | null }
  /** Tela de jogo aberta na aba "Novo jogo". */
  | { name: 'newGame'; invite: boolean }
  | { name: 'history' }
  | { name: 'profile' }
  | { name: 'online'; id: string }
  | { name: 'invite'; code: string }
  /** Partida encerrada de outros; `from` e o perfil de onde se veio. */
  | { name: 'watch'; id: string; from: string | null }
  | { name: 'players' }
  /** `item` e o estudo aberto; `null` e o indice. */
  | { name: 'study'; item: string | null }
  /** Link de convite de cadastro. */
  | { name: 'signup'; code: string }
  | { name: 'player'; id: string }
  | { name: 'compare'; a: string; b: string };

/**
 * Interpreta `location.hash`. Aceita com ou sem `#` inicial, com ou sem `/`
 * final, e hash vazia. Qualquer hash desconhecida cai no inicio, em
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
    return { name: 'home' };
  }
  if (segments[0] === 'partida' && segments[1] === 'nova') {
    return { name: 'newGame', invite: segments[2] === 'convite' };
  }
  if (segments.length === 1 && segments[0] === 'partida') {
    return { name: 'game', id: null };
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
  // `partidas/<id>` e o endereco antigo.
  if (segments.length === 2 && ['partida', 'partidas'].includes(segments[0] ?? '')) {
    return { name: 'game', id: decodeURIComponent(segments[1] ?? '') };
  }
  if (segments.length === 2 && segments[0] === 'jogo') {
    return { name: 'online', id: decodeURIComponent(segments[1] ?? '') };
  }
  if (segments.length === 2 && segments[0] === 'convite') {
    return { name: 'invite', code: decodeURIComponent(segments[1] ?? '') };
  }
  if ((segments.length === 1 || segments.length === 2) && segments[0] === 'estudos') {
    const item = segments[1];
    return { name: 'study', item: item === undefined ? null : decodeURIComponent(item) };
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
  return { name: 'home' };
}

/** Hash canonica de uma rota, incluindo o `#`. */
export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'game':
      return route.id === null
        ? '#/partida'
        : `#/partida/${encodeURIComponent(route.id)}`;
    case 'newGame':
      return route.invite ? '#/partida/nova/convite' : '#/partida/nova';
    case 'history':
      return '#/partidas';
    case 'profile':
      return '#/perfil';
    case 'online':
      return `#/jogo/${encodeURIComponent(route.id)}`;
    case 'invite':
      return `#/convite/${encodeURIComponent(route.code)}`;
    case 'watch': {
      const from = route.from === null ? '' : `/${encodeURIComponent(route.from)}`;
      return `#/ver/${encodeURIComponent(route.id)}${from}`;
    }
    case 'study':
      return route.item === null
        ? '#/estudos'
        : `#/estudos/${encodeURIComponent(route.item)}`;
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
