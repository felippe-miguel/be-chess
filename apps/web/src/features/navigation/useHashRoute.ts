/**
 * Adapta `route.ts` (puro) ao React: le `location.hash`, observa o evento
 * `hashchange` e expoe `navigate`. `navigate` tambem atualiza o estado na hora:
 * `hashchange` chega depois, e nesse intervalo a rota contradiria o estado que
 * mudou junto com ela, como a partida aberta (ver ADR-015).
 */
import { useCallback, useEffect, useState } from 'react';

import { parseRoute, routeToHash, type Route } from './route.js';

function readCurrentRoute(): Route {
  return parseRoute(window.location.hash);
}

export interface UseHashRoute {
  route: Route;
  /** `replace` e para redirecionamento: o "voltar" nao cai de novo nele. */
  navigate(route: Route, options?: { replace?: boolean }): void;
}

export function useHashRoute(): UseHashRoute {
  const [route, setRoute] = useState<Route>(() => readCurrentRoute());

  useEffect(() => {
    function handleHashChange(): void {
      const next = readCurrentRoute();
      setRoute((current) =>
        routeToHash(current) === routeToHash(next) ? current : next,
      );
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const navigate = useCallback((next: Route, options?: { replace?: boolean }) => {
    if (options?.replace === true) {
      window.location.replace(routeToHash(next));
    } else {
      window.location.hash = routeToHash(next);
    }
    setRoute(next);
  }, []);

  return { route, navigate };
}
