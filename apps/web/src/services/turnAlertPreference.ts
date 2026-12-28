/**
 * Aviso de "sua vez" (notificacao do navegador) ligado ou desligado,
 * persistido numa chave propria, separada de `bechess.preferences`: atravessa
 * partidas, como o som.
 *
 * Default desligado: pedir permissao de notificacao e intrusivo demais para
 * ser o padrao — so liga quem clicar no botao.
 */
import { defaultStorage, type KeyValueStorage } from './storage.js';

export const TURN_ALERT_KEY = 'bechess.turnAlert';

export function readTurnAlertEnabled(
  storage: KeyValueStorage = defaultStorage(),
): boolean {
  return storage.getItem(TURN_ALERT_KEY) === 'on';
}

export function writeTurnAlertEnabled(
  enabled: boolean,
  storage: KeyValueStorage = defaultStorage(),
): void {
  storage.setItem(TURN_ALERT_KEY, enabled ? 'on' : 'off');
}
