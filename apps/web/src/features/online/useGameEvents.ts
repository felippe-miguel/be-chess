/** Canal ao vivo de uma partida online (`GET /games/:id/events`, ADR-050). */
import { useEffect, useRef, useState } from 'react';

import type { GameWithMoves } from '../../services/api.js';
import { retryDelayMs } from './onlineSync.js';

export interface Presence {
  white: boolean;
  black: boolean;
}

export interface GameEventHandlers {
  onSnapshot(snapshot: GameWithMoves): void;
  onPresence?(presence: Presence): void;
  /** O navegador desistiu do canal (resposta HTTP de erro). */
  onClosed?(): void;
}

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting';

export function useGameEvents(
  gameId: string | null,
  handlers: GameEventHandlers,
): ConnectionStatus {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (gameId === null) {
      return;
    }
    let source: EventSource;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    setStatus('connecting');

    function connect(): void {
      source = new EventSource(
        `/api/v1/games/${encodeURIComponent(gameId ?? '')}/events`,
      );
      source.onopen = () => {
        attempt = 0;
        setStatus('open');
      };
      source.addEventListener('snapshot', (event: MessageEvent<string>) => {
        handlersRef.current.onSnapshot(JSON.parse(event.data) as GameWithMoves);
      });
      source.addEventListener('presence', (event: MessageEvent<string>) => {
        handlersRef.current.onPresence?.(JSON.parse(event.data) as Presence);
      });
      source.onerror = () => {
        setStatus('reconnecting');
        // Queda de rede o proprio EventSource reabre; depois de erro HTTP, nao.
        if (source.readyState === EventSource.CLOSED) {
          source.close();
          handlersRef.current.onClosed?.();
          timer = setTimeout(connect, retryDelayMs(attempt));
          attempt += 1;
        }
      };
    }

    connect();
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [gameId]);

  return status;
}
