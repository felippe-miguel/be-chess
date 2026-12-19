/**
 * Dispara o som do lance — tanto do lance recem-jogado quanto do lance que o
 * review coloca na tela ao navegar a partida.
 *
 * Os dois casos vivem no MESMO efeito porque so um deles pode soar por
 * passagem: aplicar um lance tambem move o `viewPly` (ver `sync` em
 * `useChessGame`), e sem a decisao centralizada o lance soaria duas vezes.
 *
 * O que distingue os casos e a IDENTIDADE de `history`:
 *
 * - referencia nova e um ply a mais — alguem acabou de jogar;
 * - MESMA referencia e `viewPly` diferente — navegacao no review, porque
 *   `goToPly` nao toca no historico;
 * - referencia nova em qualquer outra forma — desfazer, importar PGN,
 *   retomar uma partida salva, comecar outra: nada soa, nenhuma dessas coisas
 *   e um lance.
 *
 * Por isso o historico anterior mora numa `useRef` por referencia, e nao so
 * pelo comprimento: importar um PGN com o mesmo numero de plies da partida
 * atual nao pode passar por navegacao.
 */
import { useEffect, useRef } from 'react';

import type { AppliedMove } from '@chesslab/chess-core';

import { soundForMove, soundForPly } from './moveSound.js';
import { playSound } from './soundPlayer.js';

export interface UseMoveSoundsOptions {
  history: readonly AppliedMove[];
  /** Ply exibido no tabuleiro: navegar entre eles e o que soa no review. */
  viewPly: number;
  /** `snapshot.isGameOver` DEPOIS do lance — ver `soundForMove`. */
  isGameOver: boolean;
  enabled: boolean;
}

export function useMoveSounds({
  history,
  viewPly,
  isGameOver,
  enabled,
}: UseMoveSoundsOptions): void {
  const previousHistoryRef = useRef(history);
  const previousViewPlyRef = useRef(viewPly);
  // `enabled` e `isGameOver` entram por referencia, e nao como dependencia do
  // efeito: desligar/ligar o som no meio da partida nao pode re-tocar o
  // ultimo lance.
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const gameOverRef = useRef(isGameOver);
  gameOverRef.current = isGameOver;

  useEffect(() => {
    const previousHistory = previousHistoryRef.current;
    const previousViewPly = previousViewPlyRef.current;
    // Atualizados em TODA passagem, inclusive nas que nao tocam nada.
    previousHistoryRef.current = history;
    previousViewPlyRef.current = viewPly;

    if (!enabledRef.current) {
      return;
    }

    if (history !== previousHistory) {
      if (history.length !== previousHistory.length + 1) {
        return;
      }
      const move = history[history.length - 1];
      if (move === undefined) {
        return;
      }
      playSound(soundForMove(move, gameOverRef.current));
      return;
    }

    if (viewPly === previousViewPly) {
      return;
    }
    const id = soundForPly(history, viewPly, gameOverRef.current);
    if (id !== null) {
      playSound(id);
    }
  }, [history, viewPly]);
}
