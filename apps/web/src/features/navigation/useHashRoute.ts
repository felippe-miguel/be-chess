/**
 * Adapta `route.ts` (puro) ao React: le `location.hash`, observa o evento
 * `hashchange` e expoe `navigate`. `navigate` so escreve o hash — e o
 * proprio `hashchange` que atualiza o estado, entao nao duplicamos a
 * atualizacao aqui (ver ADR-015).
 */
import { useCallback, useEffect, useState } from 'react';

import { parseRoute, routeToHash, type Route } from './route.js';

function readCurrentRoute(): Route {
  return parseRoute(window.location.hash);
}

export interface UseHashRoute {
  route: Route;
  navigate(route: Route): void;
}

export function useHashRoute(): UseHashRoute {
  const [route, setRoute] = useState<Route>(() => readCurrentRoute());

  useEffect(() => {
    function handleHashChange(): void {
      setRoute(readCurrentRoute());
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const navigate = useCallback((next: Route) => {
    window.location.hash = routeToHash(next);
  }, []);

  return { route, navigate };
}
