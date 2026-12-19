/**
 * Som ligado ou desligado, persistido no storage do navegador. Mora numa
 * chave propria, separada de `chesslab.preferences`: aquela guarda a
 * configuracao da PARTIDA (modo, lado, nivel) e e reescrita inteira a cada
 * partida nova, enquanto o som e preferencia do usuario e atravessa partidas.
 *
 * Default `true` — quem nunca mexeu ouve o tabuleiro, como no resto dos
 * sites de xadrez. Conteudo invalido tambem cai no default: nunca lanca.
 */
import { defaultStorage, type KeyValueStorage } from './storage.js';

export const SOUND_KEY = 'chesslab.sound';

export function readSoundEnabled(storage: KeyValueStorage = defaultStorage()): boolean {
  return storage.getItem(SOUND_KEY) !== 'off';
}

export function writeSoundEnabled(
  enabled: boolean,
  storage: KeyValueStorage = defaultStorage(),
): void {
  storage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
}
