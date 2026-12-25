/**
 * Estado de uma partida online: o que o servidor mandou mais o meu lance em
 * voo. A conciliacao mora em `onlineSync.ts`; aqui so requisicoes e eventos.
 */
import { useEffect, useRef, useState } from 'react';

import { ApiError, type ApiClient, type GameWithMoves } from '../../services/api.js';
import { confirmMove, reconcile, type OnlineState } from './onlineSync.js';
import { useGameEvents, type ConnectionStatus, type Presence } from './useGameEvents.js';

export interface UseOnlineGame {
  state: OnlineState | null;
  /** Sempre o mais recente, antes mesmo de renderizar. */
  stateRef: { readonly current: OnlineState | null };
  presence: Presence | null;
  connection: ConnectionStatus;
  notFound: boolean;
  error: string | null;
  busy: boolean;
  sendMove(uci: string): void;
  /** Executa uma acao que devolve o snapshot novo. */
  run(action: () => Promise<GameWithMoves>): void;
  claimTimeout(): Promise<boolean>;
}

const TIMEOUT_ATTEMPTS = 3;

function messageOf(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Nao foi possivel falar com o servidor.';
}

export function useOnlineGame(client: ApiClient, gameId: string): UseOnlineGame {
  const [state, setState] = useState<OnlineState | null>(null);
  const [presence, setPresence] = useState<Presence | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stateRef = useRef<OnlineState | null>(null);
  const mountedRef = useRef(true);

  function commit(next: OnlineState): void {
    stateRef.current = next;
    setState(next);
  }

  function apply(snapshot: GameWithMoves): void {
    commit(reconcile(stateRef.current, snapshot));
  }

  function refresh(): void {
    client.findGame(gameId).then(
      (found) => {
        if (found === null) {
          setNotFound(true);
        } else {
          apply(found);
        }
      },
      (failure: unknown) => {
        setError(messageOf(failure));
      },
    );
  }

  useEffect(() => {
    mountedRef.current = true;
    refresh();
    return () => {
      mountedRef.current = false;
    };
  }, [gameId]);

  const connection = useGameEvents(notFound ? null : gameId, {
    onSnapshot: (snapshot) => {
      apply(snapshot);
      setError(null);
    },
    onPresence: setPresence,
    onClosed: refresh,
  });

  function sendMove(uci: string): void {
    const current = stateRef.current;
    if (current === null) {
      return;
    }
    const ply = current.moves.length + 1;
    commit({ ...current, pending: { uci, ply } });
    setError(null);
    client.appendMove(gameId, { uci, expectedPly: ply }).then(
      (response) => {
        if (stateRef.current !== null) {
          commit(confirmMove(stateRef.current, response));
        }
      },
      (failure: unknown) => {
        // Volta ao que o servidor tem; a releitura cobre o lance que chegou.
        if (stateRef.current?.pending?.ply === ply) {
          commit({ ...stateRef.current, pending: null });
        }
        setError(messageOf(failure));
        refresh();
      },
    );
  }

  function run(action: () => Promise<GameWithMoves>): void {
    setBusy(true);
    setError(null);
    action()
      .then(apply, (failure: unknown) => {
        setError(messageOf(failure));
        refresh();
      })
      .finally(() => {
        setBusy(false);
      });
  }

  async function claimTimeout(): Promise<boolean> {
    // O servidor pode discordar por alguns milissegundos: tenta de novo.
    for (let attempt = 0; attempt < TIMEOUT_ATTEMPTS; attempt += 1) {
      if (!mountedRef.current || stateRef.current?.game.status !== 'in_progress') {
        break;
      }
      try {
        const result = await client.claimTimeout(gameId);
        if (result !== null) {
          apply(result);
          return true;
        }
      } catch {
        // O outro lado reivindicou antes: o evento ao vivo traz o fim.
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    return false;
  }

  return {
    state,
    stateRef,
    presence,
    connection,
    notFound,
    error,
    busy,
    sendMove,
    run,
    claimTimeout,
  };
}
