/**
 * Titulo da aba e notificacao do navegador quando a vez passa a ser minha.
 * A decisao pura mora em `turnAlert.ts`; aqui so efeitos (titulo, `Notification`,
 * preferencia persistida).
 */
import { useEffect, useRef, useState } from 'react';

import {
  readTurnAlertEnabled,
  writeTurnAlertEnabled,
} from '../../services/turnAlertPreference.js';
import type { OnlineState } from './onlineSync.js';
import {
  NOTIFICATION_TITLE,
  notificationBody,
  notificationTag,
  shouldNotify,
  tabTitle,
  TAB_TITLE_DEFAULT,
} from './turnAlert.js';

export type TurnAlertStatus = 'on' | 'off' | 'blocked' | 'unsupported';

export interface UseTurnAlert {
  status: TurnAlertStatus;
  toggle(): void;
}

function supportsNotification(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof Notification !== 'undefined'
  );
}

export function useTurnAlert(state: OnlineState | null): UseTurnAlert {
  const [supported] = useState(supportsNotification);
  const [enabled, setEnabled] = useState<boolean>(
    () => supported && readTurnAlertEnabled(),
  );
  const [permission, setPermission] = useState<NotificationPermission>(() =>
    supported ? Notification.permission : 'default',
  );

  const status: TurnAlertStatus = !supported
    ? 'unsupported'
    : permission === 'denied'
      ? 'blocked'
      : enabled && permission === 'granted'
        ? 'on'
        : 'off';

  function toggle(): void {
    if (!supported) {
      return;
    }
    if (status === 'on') {
      writeTurnAlertEnabled(false);
      setEnabled(false);
      return;
    }
    // Pede a permissao no clique: fora de um gesto do usuario o navegador recusa direto.
    Notification.requestPermission().then((result) => {
      setPermission(result);
      const granted = result === 'granted';
      writeTurnAlertEnabled(granted);
      setEnabled(granted);
    });
  }

  // Titulo da aba: acompanha a vez, e volta ao padrao ao desmontar.
  useEffect(() => {
    document.title = tabTitle(state);
    return () => {
      document.title = TAB_TITLE_DEFAULT;
    };
  }, [state]);

  // Notificacao na transicao para a minha vez, so com a aba escondida.
  const previousRef = useRef<OnlineState | null>(null);
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = state;
    if (status !== 'on' || !document.hidden || state === null) {
      return;
    }
    if (!shouldNotify(previous, state)) {
      return;
    }
    try {
      const notification = new Notification(NOTIFICATION_TITLE, {
        body: notificationBody(state),
        tag: notificationTag(state.game.id),
        icon: '/favicon.png',
      });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch {
      // O Chrome do Android so notifica por service worker: la fica o titulo da aba.
    }
  }, [state, status]);

  return { status, toggle };
}
