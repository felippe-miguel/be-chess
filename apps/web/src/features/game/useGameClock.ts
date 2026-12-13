/**
 * Mantem o tique da exibicao do relogio: um `setInterval` de 100ms, ativo
 * apenas enquanto o relogio esta correndo, recalculando os milissegundos
 * exibidos a partir do snapshot vindo da API (ver `clockDisplay.ts` e
 * ADR-008 - calculo puro fora deste hook, hook so executa o tique).
 *
 * O servidor e a autoridade sobre o tempo (decisao arquitetural da
 * milestone): este hook nunca decide que a bandeira caiu de verdade, so
 * percebe localmente e reivindica uma unica vez por queda via
 * `onClaimTimeout`. `onClaimTimeout` deve devolver `true` quando o servidor
 * confirmar a queda, `false` quando devolver 409 NO_FLAG_FALL (nesse caso
 * nao e erro, so drift entre os relogios).
 */
import { useEffect, useRef, useState } from 'react';

import type { ClockDto, PlayerColor } from '../../services/api.js';
import { flaggedColorAt, remainingAt, serverClockOffset } from './clockDisplay.js';

export interface UseGameClockOptions {
  /** Snapshot do relogio vindo da ultima resposta da API; null = sem relogio. */
  clock: ClockDto | null;
  /** `serverNow` da mesma resposta que trouxe `clock` - calibra o offset. */
  serverNow: string | null;
  /**
   * Chamado uma unica vez por queda de bandeira percebida localmente.
   * Devolve `true` se o servidor confirmou o fim da partida, `false` se
   * discordou (409 NO_FLAG_FALL) - quem chama so deve reconciliar com a
   * proxima leitura da API, nunca tratar como erro de usuario.
   */
  onClaimTimeout: (flaggedColor: PlayerColor) => Promise<boolean>;
}

export interface UseGameClockResult {
  /** Milissegundos exibidos no momento, interpolados localmente; null = sem relogio. */
  displayed: { whiteMs: number; blackMs: number } | null;
  /** Cor que a exibicao local acha que caiu de bandeira, ate a reivindicacao resolver. */
  flaggedColor: PlayerColor | null;
}

const TICK_MS = 100;

export function useGameClock({
  clock,
  serverNow,
  onClaimTimeout,
}: UseGameClockOptions): UseGameClockResult {
  // Offset "ao vivo": recalibrado a cada `serverNow` novo, lido pelo
  // intervalo sem entrar nas deps do efeito do tique (mesmo padrao de
  // `gameRef` em `useEngineOpponent`/`useGamePersistence`).
  //
  // A comparacao com `calibratedForRef` nao e otimizacao: recalcular a cada
  // renderizacao congela o relogio. O offset e ancorado no `Date.now()` do
  // instante em que `serverNow` chegou; refazendo a conta mais tarde contra
  // o mesmo `serverNow`, o offset encolhe exatamente o quanto o relogio
  // local andou, e `Date.now() + offset` devolve sempre o instante da
  // ultima resposta da API. Como o proprio tique renderiza
  // (`setDisplayed`), isso parava a exibicao entre um lance e outro.
  const offsetRef = useRef(0);
  const calibratedForRef = useRef<string | null>(null);
  if (serverNow !== null && serverNow !== calibratedForRef.current) {
    calibratedForRef.current = serverNow;
    offsetRef.current = serverClockOffset(serverNow, Date.now());
  }

  const [displayed, setDisplayed] = useState<{ whiteMs: number; blackMs: number } | null>(
    () => (clock === null ? null : remainingAt(clock, Date.now() + offsetRef.current)),
  );
  const [flaggedColor, setFlaggedColor] = useState<PlayerColor | null>(null);

  // Garante que a reivindicacao de queda de bandeira dispara uma unica vez
  // por snapshot de relogio recebido do servidor. Resetado dentro do efeito
  // abaixo (gatilho: `clock` mudou de referencia - novo lance, ou a propria
  // reivindicacao trazendo um relogio atualizado) - nunca a cada
  // renderizacao, senao o tique seguinte (que tambem causa renderizacao via
  // `setDisplayed`) desfaria a marca e a reivindicacao repetiria sem fim.
  const claimedRef = useRef(false);

  const onClaimTimeoutRef = useRef(onClaimTimeout);
  onClaimTimeoutRef.current = onClaimTimeout;

  useEffect(() => {
    claimedRef.current = false;

    if (clock === null) {
      setDisplayed(null);
      setFlaggedColor(null);
      return;
    }
    // Capturado em um `const` local para o TypeScript manter o
    // estreitamento de "nao-nulo" dentro do closure de `tick` abaixo.
    const activeClock = clock;

    function tick(): void {
      const serverNowMs = Date.now() + offsetRef.current;
      // `clock` nao muda de referencia durante o tique (so quando a propria
      // API manda um snapshot novo), entao esta leitura e sempre a do
      // relogio corrente mesmo sem entrar nas deps do `setInterval`.
      setDisplayed(remainingAt(activeClock, serverNowMs));

      const flagged = flaggedColorAt(activeClock, serverNowMs);
      setFlaggedColor(flagged);
      if (flagged !== null && !claimedRef.current) {
        claimedRef.current = true;
        void onClaimTimeoutRef.current(flagged);
      }
    }

    tick();

    if (clock.running === null) {
      return;
    }
    const intervalId = setInterval(tick, TICK_MS);
    return () => {
      clearInterval(intervalId);
    };
  }, [clock]);

  return { displayed, flaggedColor };
}
