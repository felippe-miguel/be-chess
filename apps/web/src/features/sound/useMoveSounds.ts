/**
 * Dispara o som do ultimo lance aplicado.
 *
 * O gatilho e o CRESCIMENTO do historico em exatamente um ply, nunca o
 * `viewPly`: navegar a partida com as setas, desfazer, importar PGN, retomar
 * uma partida salva ou comecar outra mudam o historico sem ser "alguem acabou
 * de jogar", e nenhum desses casos pode soar. Por isso o comprimento anterior
 * mora numa `useRef`, atualizada em toda passagem — inclusive nas que nao
 * tocam nada.
 */
import { useEffect, useRef } from 'react';

import type { AppliedMove } from '@chesslab/chess-core';

import { soundForMove } from './moveSound.js';
import { playSound } from './soundPlayer.js';

export interface UseMoveSoundsOptions {
  history: readonly AppliedMove[];
  /** `snapshot.isGameOver` DEPOIS do lance — ver `soundForMove`. */
  isGameOver: boolean;
  enabled: boolean;
}

export function useMoveSounds({
  history,
  isGameOver,
  enabled,
}: UseMoveSoundsOptions): void {
  const previousLengthRef = useRef(history.length);
  // `enabled` e `isGameOver` entram por referencia, e nao como dependencia do
  // efeito: desligar/ligar o som no meio da partida nao pode re-tocar o
  // ultimo lance.
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const gameOverRef = useRef(isGameOver);
  gameOverRef.current = isGameOver;

  useEffect(() => {
    const previousLength = previousLengthRef.current;
    previousLengthRef.current = history.length;
    if (history.length !== previousLength + 1) {
      return;
    }
    const move = history[history.length - 1];
    if (move === undefined || !enabledRef.current) {
      return;
    }
    playSound(soundForMove(move, gameOverRef.current));
  }, [history]);
}
