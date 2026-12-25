/**
 * Relogio de xadrez (ADR do M4: relogio). O servidor e a autoridade sobre o
 * tempo: toda funcao aqui e pura e recebe `now` por parametro, nunca chama
 * `Date.now()` internamente. Nao existe timer — a queda de bandeira e
 * avaliada sob demanda, por quem chama `flaggedColor` ou `claimTimeout`.
 *
 * Fim de partida por tempo nao e uma regra de xadrez, entao essa logica fica
 * aqui, fora do `chess-core`.
 */
import type { Color } from '@chesslab/chess-core';

/** Controle de tempo da partida, em milissegundos. */
export interface TimeControl {
  initialMs: number; // > 0
  incrementMs: number; // >= 0
}

/** Presets oferecidos na criacao da partida. "Sem relogio" e `timeControl: null`, nao um preset. */
export type TimeControlPreset = 'bullet' | 'blitz' | 'rapid';

export const TIME_CONTROL_PRESETS = {
  bullet: { initialMs: 60_000, incrementMs: 0 },
  blitz: { initialMs: 180_000, incrementMs: 2_000 },
  rapid: { initialMs: 600_000, incrementMs: 0 },
} as const satisfies Record<TimeControlPreset, TimeControl>;

/** Limites do tempo personalizado: 15 s a 180 min, incremento de ate 180 s. */
export const TIME_CONTROL_LIMITS = {
  minInitialMs: 15_000,
  maxInitialMs: 10_800_000,
  maxIncrementMs: 180_000,
} as const;

/** Ritmo pelo tempo estimado (inicial + 40 incrementos); null sem relogio. */
export function speedOf(timeControl: TimeControl | null): TimeControlPreset | null {
  if (timeControl === null) {
    return null;
  }
  const estimatedMs = timeControl.initialMs + 40 * timeControl.incrementMs;
  if (estimatedMs < 180_000) {
    return 'bullet';
  }
  return estimatedMs < 480_000 ? 'blitz' : 'rapid';
}

/**
 * Estado do relogio. `running` e a cor cujo relogio esta correndo; null
 * significa parado (partida ainda sem lances, ou ja terminada).
 * `runningSince` e o instante em que esse lado comecou a contar.
 */
export interface ClockState {
  whiteMs: number;
  blackMs: number;
  running: Color | null;
  runningSince: Date | null;
}

/**
 * Relogio inicial de uma partida nova: os dois lados com `initialMs`, parado.
 * O relogio nao corre na criacao da partida, so comeca no primeiro lance —
 * assim montar o tabuleiro nao consome o tempo das brancas.
 */
export function initialClock(timeControl: TimeControl): ClockState {
  return {
    whiteMs: timeControl.initialMs,
    blackMs: timeControl.initialMs,
    running: null,
    runningSince: null,
  };
}

/**
 * Projeta os tempos de cada lado em `now`, descontando do lado que corre o
 * tempo decorrido desde `runningSince`, com piso em 0. Com o relogio parado,
 * devolve os valores como estao.
 */
export function clockAt(
  clock: ClockState,
  now: Date,
): { whiteMs: number; blackMs: number } {
  if (clock.running === null || clock.runningSince === null) {
    return { whiteMs: clock.whiteMs, blackMs: clock.blackMs };
  }

  const elapsed = Math.max(0, now.getTime() - clock.runningSince.getTime());

  if (clock.running === 'w') {
    return { whiteMs: Math.max(0, clock.whiteMs - elapsed), blackMs: clock.blackMs };
  }
  return { whiteMs: clock.whiteMs, blackMs: Math.max(0, clock.blackMs - elapsed) };
}

/**
 * Devolve a cor que caiu de bandeira em `now`, ou null se ninguem caiu. So o
 * lado que esta correndo pode cair; com o relogio parado, nunca ha queda.
 */
export function flaggedColor(clock: ClockState, now: Date): Color | null {
  if (clock.running === null) {
    return null;
  }
  const projected = clockAt(clock, now);
  const remaining = clock.running === 'w' ? projected.whiteMs : projected.blackMs;
  return remaining <= 0 ? clock.running : null;
}

/**
 * Aplica ao relogio o lance que `moved` acabou de fazer, passando a vez ao
 * adversario. Pressupoe que nao houve queda de bandeira para `moved` em
 * `now` — quem chama verifica isso antes (ex: via `flaggedColor`).
 *
 * No primeiro lance da partida (`clock.running === null`) ninguem e
 * debitado: so passa o relogio ao adversario. Nos demais lances, desconta de
 * `moved` o tempo corrido (piso 0) e soma o incremento.
 */
export function applyMoveToClock(
  clock: ClockState,
  timeControl: TimeControl,
  moved: Color,
  now: Date,
): ClockState {
  const opponent: Color = moved === 'w' ? 'b' : 'w';

  if (clock.running === null) {
    return {
      whiteMs: clock.whiteMs,
      blackMs: clock.blackMs,
      running: opponent,
      runningSince: now,
    };
  }

  const projected = clockAt(clock, now);
  const movedRemaining =
    (moved === 'w' ? projected.whiteMs : projected.blackMs) + timeControl.incrementMs;

  return {
    whiteMs: moved === 'w' ? movedRemaining : projected.whiteMs,
    blackMs: moved === 'b' ? movedRemaining : projected.blackMs,
    running: opponent,
    runningSince: now,
  };
}

/** Congela o relogio em `now`: aplica `clockAt` e para de contar. */
export function stopClock(clock: ClockState, now: Date): ClockState {
  const projected = clockAt(clock, now);
  return {
    whiteMs: projected.whiteMs,
    blackMs: projected.blackMs,
    running: null,
    runningSince: null,
  };
}
