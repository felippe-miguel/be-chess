/**
 * Abstracao minima sobre `localStorage`, para que os modulos de persistencia
 * recebam o storage por injecao (ADR-008): assim eles continuam testaveis em
 * Node puro, sem tocar `window` nem `localStorage` global.
 */

/** Subconjunto de `Storage` que a aplicacao usa — permite injetar um duble nos testes. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Duble em memoria: mesma interface de `localStorage`, sem depender do DOM. */
export function createMemoryStorage(): KeyValueStorage {
  const store = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

/**
 * `localStorage` quando disponivel; um duble em memoria quando nao (SSR,
 * modo privado, storage bloqueado). Nunca lanca: um navegador com o storage
 * bloqueado so perde a persistencia entre recarregamentos, nao trava a
 * aplicacao (ver ADR-004 — o jogo precisa continuar jogavel).
 */
export function defaultStorage(): KeyValueStorage {
  try {
    if (typeof window === 'undefined' || window.localStorage === undefined) {
      return createMemoryStorage();
    }
    // Sonda de escrita: em alguns navegadores (ex.: modo privado do Safari)
    // `window.localStorage` existe mas lanca ao usar.
    const probeKey = '__chesslab_storage_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return window.localStorage;
  } catch {
    return createMemoryStorage();
  }
}
