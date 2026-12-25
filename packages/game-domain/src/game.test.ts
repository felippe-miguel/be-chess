import { describe, expect, it } from 'vitest';

import { chessRules, parseUci, STARTING_FEN } from '@chesslab/chess-core';

import { initialClock, TIME_CONTROL_PRESETS, type TimeControl } from './clock.js';
import {
  appendMove,
  claimTimeout,
  resignGame,
  deriveState,
  exportPgn,
  importPgn,
  prepareGame,
  rebuildGame,
  truncateMoves,
  ABANDONMENT_MS,
  abortGame,
  claimAbandonment,
  drawAction,
  participantColor,
  prepareRematch,
  publicName,
} from './game.js';
import type { GameRecord, MoveRecord } from './types.js';

/**
 * Uma posicao de afogamento classica: rei preto em h8 sem nenhum lance legal
 * e sem estar em xeque (rei branco em g6, dama branca em f7 cobrindo g7, g8
 * e h7).
 */
const STALEMATE_FEN = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';

/** Joga uma sequencia de lances UCI a partir da posicao inicial padrao e devolve os `MoveRecord` resultantes, usando a propria `chessRules` para gerar FEN e SAN corretos. */
function playMoves(ucis: readonly string[]): MoveRecord[] {
  const game = chessRules.createGame();
  return ucis.map((uci) => {
    const input = parseUci(uci);
    if (input === null) {
      throw new Error(`uci invalido na preparacao do teste: ${uci}`);
    }
    const applied = game.move(input);
    if (applied === null) {
      throw new Error(`lance ilegal na preparacao do teste: ${uci}`);
    }
    return {
      ply: applied.ply,
      uci: applied.uci,
      san: applied.san,
      fenBefore: applied.fenBefore,
      fenAfter: applied.fenAfter,
      clockRemainingMs: null,
    };
  });
}

/** Lance mais rapido do xadrez: 1. f3 e5 2. g4 Qh4#. */
const FOOLS_MATE_UCIS = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];

function buildGameRecord(overrides: Partial<GameRecord> = {}): GameRecord {
  return {
    id: 'game-1',
    playerId: 'player-1',
    opponentType: 'human',
    playerColor: null,
    opponentId: null,
    inviteCode: null,
    drawOfferedBy: null,
    rematchGameId: null,
    engine: null,
    whiteName: null,
    blackName: null,
    whiteElo: null,
    blackElo: null,
    sourcePgn: null,
    initialFen: STARTING_FEN,
    currentFen: STARTING_FEN,
    status: 'in_progress',
    result: null,
    resultReason: null,
    timeControl: null,
    clock: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

describe('prepareGame', () => {
  it('usa a posicao inicial padrao quando nenhuma FEN e informada', () => {
    const result = prepareGame({ opponentType: 'human' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.initialFen).toBe(STARTING_FEN);
      expect(result.value.currentFen).toBe(STARTING_FEN);
      expect(result.value.status).toBe('in_progress');
      expect(result.value.result).toBeNull();
      expect(result.value.resultReason).toBeNull();
      expect(result.value.playerColor).toBeNull();
      expect(result.value.engine).toBeNull();
    }
  });

  it('rejeita FEN invalida com INVALID_FEN', () => {
    const result = prepareGame({
      opponentType: 'human',
      initialFen: 'isso-nao-e-uma-fen',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_FEN');
    }
  });

  it('deriva o estado direto de uma FEN inicial que ja esta em afogamento', () => {
    const result = prepareGame({ opponentType: 'human', initialFen: STALEMATE_FEN });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe('finished');
      expect(result.value.result).toBe('1/2-1/2');
      expect(result.value.resultReason).toBe('stalemate');
    }
  });

  describe('invariante do ADR-013 (opponentType x engine x playerColor)', () => {
    it('aceita partida contra engine com engine e playerColor preenchidos', () => {
      const result = prepareGame({
        opponentType: 'engine',
        playerColor: 'w',
        engine: { name: 'Stockfish', elo: 1800, level: 'intermediate' },
      });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.engine).toEqual({
          name: 'Stockfish',
          elo: 1800,
          level: 'intermediate',
        });
        expect(result.value.playerColor).toBe('w');
      }
    });

    it('aceita partida hot-seat com engine e playerColor ausentes', () => {
      const result = prepareGame({ opponentType: 'human' });
      expect(result.ok).toBe(true);
    });

    it('rejeita partida contra engine sem metadado de engine', () => {
      const result = prepareGame({
        opponentType: 'engine',
        playerColor: 'w',
        engine: null,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_ENGINE_METADATA');
      }
    });

    it('rejeita partida contra engine sem playerColor', () => {
      const result = prepareGame({
        opponentType: 'engine',
        engine: { name: 'Stockfish', elo: null, level: 'unlimited' },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_ENGINE_METADATA');
      }
    });

    it('rejeita partida hot-seat com metadado de engine preenchido', () => {
      const result = prepareGame({
        opponentType: 'human',
        engine: { name: 'Stockfish', elo: 1800, level: 'intermediate' },
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_ENGINE_METADATA');
      }
    });

    it('rejeita partida hot-seat com playerColor preenchido', () => {
      const result = prepareGame({ opponentType: 'human', playerColor: 'b' });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_ENGINE_METADATA');
      }
    });
  });
});

describe('rebuildGame', () => {
  it('reconstroi uma partida completa a partir dos lances persistidos', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const result = rebuildGame(STARTING_FEN, moves);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.history()).toHaveLength(4);
    }
  });

  it('rejeita um ply faltando com MOVE_SEQUENCE_CORRUPTED', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const withGap = [moves[0]!, moves[2]!, moves[3]!];
    const result = rebuildGame(STARTING_FEN, withGap);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('MOVE_SEQUENCE_CORRUPTED');
    }
  });

  it('rejeita um ply duplicado com MOVE_SEQUENCE_CORRUPTED', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const duplicated = [moves[0]!, { ...moves[1]!, ply: 1 }, moves[2]!];
    const result = rebuildGame(STARTING_FEN, duplicated);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('MOVE_SEQUENCE_CORRUPTED');
    }
  });

  it('rejeita plies fora de ordem com MOVE_SEQUENCE_CORRUPTED', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const outOfOrder = [moves[1]!, moves[0]!, moves[2]!, moves[3]!];
    const result = rebuildGame(STARTING_FEN, outOfOrder);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('MOVE_SEQUENCE_CORRUPTED');
    }
  });

  it('rejeita um lance ilegal com ILLEGAL_MOVE mencionando o ply', () => {
    const moves: MoveRecord[] = [
      {
        ply: 1,
        uci: 'e2e5',
        san: 'e4',
        fenBefore: STARTING_FEN,
        fenAfter: STARTING_FEN,
        clockRemainingMs: null,
      },
    ];
    const result = rebuildGame(STARTING_FEN, moves);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('ILLEGAL_MOVE');
      expect(result.error.message).toContain('1');
    }
  });
});

describe('deriveState + xeque-mate / afogamento', () => {
  it('deriva status finished, result 0-1 e reason checkmate no mate do tolo', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const rebuilt = rebuildGame(STARTING_FEN, moves);
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      const state = deriveState(rebuilt.value, null);
      expect(state.status).toBe('finished');
      expect(state.result).toBe('0-1');
      expect(state.resultReason).toBe('checkmate');
    }
  });

  it('deriva status finished, result 1/2-1/2 e reason stalemate em afogamento', () => {
    const game = chessRules.createGame({ fen: STALEMATE_FEN });
    const state = deriveState(game, null);
    expect(state.status).toBe('finished');
    expect(state.result).toBe('1/2-1/2');
    expect(state.resultReason).toBe('stalemate');
  });
});

describe('appendMove', () => {
  it('encadeia lances, numerando o ply e atualizando o estado', () => {
    const game = buildGameRecord();
    let moves: MoveRecord[] = [];

    const first = appendMove(game, moves, 'e2e4');
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.value.move.ply).toBe(1);
      expect(first.value.state.status).toBe('in_progress');
      moves = [...moves, first.value.move];
    }

    const second = appendMove(game, moves, { from: 'e7', to: 'e5' });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.value.move.ply).toBe(2);
      moves = [...moves, second.value.move];
    }

    expect(moves).toHaveLength(2);
  });

  it('rejeita lance ilegal com ILLEGAL_MOVE e nao altera o estado', () => {
    const game = buildGameRecord();
    const result = appendMove(game, [], 'e2e5');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('ILLEGAL_MOVE');
    }
  });

  it('rejeita lance em partida que ja terminou com GAME_NOT_IN_PROGRESS', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const finishedGame = buildGameRecord({
      status: 'finished',
      result: '0-1',
      resultReason: 'checkmate',
    });
    const result = appendMove(finishedGame, moves, 'a2a3');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('GAME_NOT_IN_PROGRESS');
    }
  });
});

describe('truncateMoves', () => {
  it('desfaz o mate ao remover o ultimo lance, voltando a in_progress', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const finishedGame = buildGameRecord({
      status: 'finished',
      result: '0-1',
      resultReason: 'checkmate',
    });

    const result = truncateMoves(finishedGame, moves, 4);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.keptMoves).toHaveLength(3);
      expect(result.value.state.status).toBe('in_progress');
      expect(result.value.state.result).toBeNull();
      expect(result.value.state.resultReason).toBeNull();
    }
  });

  it('remove todos os lances a partir do meio da partida', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const game = buildGameRecord();
    const result = truncateMoves(game, moves, 2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.keptMoves).toHaveLength(1);
      expect(result.value.keptMoves[0]?.ply).toBe(1);
    }
  });

  it('rejeita fromPly menor que 1 com INVALID_PLY', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const game = buildGameRecord();
    const result = truncateMoves(game, moves, 0);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_PLY');
    }
  });

  it('rejeita fromPly maior que a quantidade de lances com INVALID_PLY', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const game = buildGameRecord();
    const result = truncateMoves(game, moves, moves.length + 1);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_PLY');
    }
  });
});

describe('exportPgn + importPgn', () => {
  it('faz o round-trip de uma partida em andamento', () => {
    const openingUcis = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    const moves = playMoves(openingUcis);
    const game = buildGameRecord();

    const exported = exportPgn(game, moves);
    expect(exported.ok).toBe(true);
    if (!exported.ok) {
      return;
    }

    const imported = importPgn(exported.value, { opponentType: 'human' });
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.value.seed.initialFen).toBe(STARTING_FEN);
      expect(imported.value.seed.status).toBe('in_progress');
      expect(imported.value.moves.map((m) => m.uci)).toEqual(moves.map((m) => m.uci));
      expect(imported.value.moves.map((m) => m.san)).toEqual(moves.map((m) => m.san));
      expect(imported.value.moves.map((m) => m.fenAfter)).toEqual(
        moves.map((m) => m.fenAfter),
      );
    }
  });

  it('faz o round-trip de uma partida terminada em xeque-mate', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const game = buildGameRecord();

    const exported = exportPgn(game, moves);
    expect(exported.ok).toBe(true);
    if (!exported.ok) {
      return;
    }

    const imported = importPgn(exported.value, { opponentType: 'human' });
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.value.seed.status).toBe('finished');
      expect(imported.value.seed.result).toBe('0-1');
      expect(imported.value.seed.resultReason).toBe('checkmate');
      expect(imported.value.moves).toHaveLength(4);
    }
  });

  it('le nomes e resultado de uma partida abandonada no formato do chess.com', () => {
    const pgn = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.20"]
[White "alice"]
[Black "bob"]
[Result "1-0"]
[TimeControl "600"]
[Termination "alice won by resignation"]

1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:55]} 2. Nf3 {[%clk 0:09:50]} 1-0`;

    const imported = importPgn(pgn, { opponentType: 'human' });
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.value.moves).toHaveLength(3);
      expect(imported.value.seed).toMatchObject({
        whiteName: 'alice',
        blackName: 'bob',
        status: 'finished',
        result: '1-0',
        resultReason: null,
      });
    }
  });

  it('prefere o desfecho do tabuleiro ao do cabecalho', () => {
    const pgn = '[Result "1-0"]\n\n1. f3 e5 2. g4 Qh4# 1-0';

    const imported = importPgn(pgn, { opponentType: 'human' });
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.value.seed.result).toBe('0-1');
      expect(imported.value.seed.resultReason).toBe('checkmate');
    }
  });

  it('rejeita PGN invalido com INVALID_PGN', () => {
    const result = importPgn('isto nao e um pgn valido {{{', { opponentType: 'human' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_PGN');
    }
  });

  it('propaga erro de lance corrompido ao exportar um historico invalido', () => {
    const game = buildGameRecord();
    const brokenMoves: MoveRecord[] = [
      {
        ply: 1,
        uci: 'e2e4',
        san: 'e4',
        fenBefore: STARTING_FEN,
        fenAfter: STARTING_FEN,
        clockRemainingMs: null,
      },
      {
        ply: 3,
        uci: 'e7e5',
        san: 'e5',
        fenBefore: STARTING_FEN,
        fenAfter: STARTING_FEN,
        clockRemainingMs: null,
      },
    ];
    const result = exportPgn(game, brokenMoves);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('MOVE_SEQUENCE_CORRUPTED');
    }
  });
});

const T0 = new Date('2026-01-01T00:00:00Z');
function offset(ms: number): Date {
  return new Date(T0.getTime() + ms);
}

const BULLET: TimeControl = TIME_CONTROL_PRESETS.bullet; // 60_000ms, sem incremento
const BLITZ: TimeControl = TIME_CONTROL_PRESETS.blitz; // 180_000ms, incremento de 2_000ms

describe('appendMove com relogio', () => {
  it('primeiro lance nao debita ninguem, so passa o relogio ao adversario', () => {
    const game = buildGameRecord({ timeControl: BULLET, clock: initialClock(BULLET) });
    const result = appendMove(game, [], 'e2e4', { now: T0 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.move.clockRemainingMs).toBe(BULLET.initialMs);
      expect(result.value.state.clock).toEqual({
        whiteMs: BULLET.initialMs,
        blackMs: BULLET.initialMs,
        running: 'b',
        runningSince: T0,
      });
    }
  });

  it('nos lances seguintes desconta o tempo corrido e soma o incremento a quem moveu', () => {
    const game = buildGameRecord({
      timeControl: BLITZ,
      clock: {
        whiteMs: BLITZ.initialMs,
        blackMs: BLITZ.initialMs,
        running: 'b',
        runningSince: T0,
      },
    });
    const moves = playMoves(['e2e4']);
    const result = appendMove(game, moves, 'e7e5', { now: offset(5_000) });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.move.clockRemainingMs).toBe(
        BLITZ.initialMs - 5_000 + BLITZ.incrementMs,
      );
      expect(result.value.state.clock?.blackMs).toBe(
        BLITZ.initialMs - 5_000 + BLITZ.incrementMs,
      );
      expect(result.value.state.clock?.whiteMs).toBe(BLITZ.initialMs);
      expect(result.value.state.clock?.running).toBe('w');
    }
  });

  it('rejeita o lance com GAME_TIMED_OUT quando a bandeira ja caiu, sem aplicar nada', () => {
    const game = buildGameRecord({
      timeControl: BULLET,
      clock: {
        whiteMs: 1_000,
        blackMs: BULLET.initialMs,
        running: 'w',
        runningSince: T0,
      },
    });
    const result = appendMove(game, [], 'e2e4', { now: offset(2_000) });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('GAME_TIMED_OUT');
    }
  });

  it('um lance de xeque-mate termina a partida com o relogio parado', () => {
    const moves = playMoves(FOOLS_MATE_UCIS.slice(0, 3));
    const game = buildGameRecord({
      timeControl: BULLET,
      clock: {
        whiteMs: BULLET.initialMs,
        blackMs: BULLET.initialMs,
        running: 'b',
        runningSince: T0,
      },
    });

    const result = appendMove(game, moves, 'd8h4', { now: offset(3_000) });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.state.status).toBe('finished');
      expect(result.value.state.result).toBe('0-1');
      expect(result.value.state.resultReason).toBe('checkmate');
      expect(result.value.move.clockRemainingMs).toBe(BULLET.initialMs - 3_000);
      expect(result.value.state.clock?.running).toBeNull();
      expect(result.value.state.clock?.runningSince).toBeNull();
    }
  });

  it('partida sem relogio atravessa o lance com clock null e clockRemainingMs null', () => {
    const game = buildGameRecord();
    const result = appendMove(game, [], 'e2e4', { now: T0 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.move.clockRemainingMs).toBeNull();
      expect(result.value.state.clock).toBeNull();
    }
  });
});

describe('claimTimeout', () => {
  it('rejeita com NO_FLAG_FALL quando ninguem caiu ate o momento informado', () => {
    const game = buildGameRecord({
      timeControl: BULLET,
      clock: {
        whiteMs: 10_000,
        blackMs: BULLET.initialMs,
        running: 'w',
        runningSince: T0,
      },
    });
    const result = claimTimeout(game, offset(5_000));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NO_FLAG_FALL');
    }
  });

  it('rejeita com NO_FLAG_FALL em partida sem relogio', () => {
    const game = buildGameRecord();
    const result = claimTimeout(game, offset(5_000));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('NO_FLAG_FALL');
    }
  });

  it('encerra a partida com 0-1 e reason timeout quando as brancas caem', () => {
    const game = buildGameRecord({
      timeControl: BULLET,
      clock: {
        whiteMs: 5_000,
        blackMs: BULLET.initialMs,
        running: 'w',
        runningSince: T0,
      },
    });
    const result = claimTimeout(game, offset(5_000));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.status).toBe('finished');
      expect(result.value.result).toBe('0-1');
      expect(result.value.resultReason).toBe('timeout');
      expect(result.value.currentFen).toBe(game.currentFen);
      expect(result.value.clock).toEqual({
        whiteMs: 0,
        blackMs: BULLET.initialMs,
        running: null,
        runningSince: null,
      });
    }
  });

  it('rejeita com GAME_NOT_IN_PROGRESS quando a partida ja terminou', () => {
    const game = buildGameRecord({
      status: 'finished',
      result: '1-0',
      resultReason: 'checkmate',
    });
    const result = claimTimeout(game, offset(5_000));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('GAME_NOT_IN_PROGRESS');
    }
  });
});

describe('truncateMoves com relogio', () => {
  it('restaura os dois lados a partir dos clockRemainingMs mantidos, com o relogio parado', () => {
    const clockValues = [55_000, 52_000, 48_000, 44_000];
    const realMoves = playMoves(FOOLS_MATE_UCIS).map((move, index) => ({
      ...move,
      clockRemainingMs: clockValues[index]!,
    }));
    const finishedGame = buildGameRecord({
      timeControl: BULLET,
      status: 'finished',
      result: '0-1',
      resultReason: 'checkmate',
    });

    const result = truncateMoves(finishedGame, realMoves, 4);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.state.clock).toEqual({
        whiteMs: 48_000,
        blackMs: 52_000,
        running: null,
        runningSince: null,
      });
    }
  });

  it('usa timeControl.initialMs no lado sem lance mantido', () => {
    const clockValues = [55_000, 52_000, 48_000, 44_000];
    const realMoves = playMoves(FOOLS_MATE_UCIS).map((move, index) => ({
      ...move,
      clockRemainingMs: clockValues[index]!,
    }));
    const game = buildGameRecord({ timeControl: BULLET });

    const result = truncateMoves(game, realMoves, 2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.state.clock).toEqual({
        whiteMs: 55_000,
        blackMs: BULLET.initialMs,
        running: null,
        runningSince: null,
      });
    }
  });

  it('partida sem relogio continua com clock null apos truncar', () => {
    const moves = playMoves(FOOLS_MATE_UCIS);
    const game = buildGameRecord();
    const result = truncateMoves(game, moves, 4);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.state.clock).toBeNull();
    }
  });
});

describe('importPgn: rating e relogio', () => {
  it('keeps the Elo headers and the %clk of each move', () => {
    const pgn = [
      '[WhiteElo "1074"]',
      '[BlackElo "?"]',
      '',
      '1. e4 {[%clk 0:02:59.9]} 1... e5 {[%clk 0:02:58]} 2. Nf3 *',
    ].join('\n');

    const imported = importPgn(pgn, { opponentType: 'human' });

    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.seed).toMatchObject({ whiteElo: 1074, blackElo: null });
    expect(imported.value.moves.map((move) => move.clockRemainingMs)).toEqual([
      179_900,
      178_000,
      null,
    ]);
  });
});

describe('resignGame', () => {
  const now = new Date('2026-01-01T00:00:00Z');

  it('gives the win to the opponent of the side to move in hot-seat', () => {
    expect(resignGame(buildGameRecord(), now)).toMatchObject({
      ok: true,
      value: { status: 'finished', result: '0-1', resultReason: 'resignation' },
    });
  });

  it('makes the human lose against the engine, whoever is to move', () => {
    const result = resignGame(buildGameRecord({ playerColor: 'b' }), now);
    expect(result).toMatchObject({ ok: true, value: { result: '1-0' } });
  });

  it('refuses a game that already ended', () => {
    const result = resignGame(buildGameRecord({ status: 'finished' }), now);
    expect(result).toMatchObject({ ok: false, error: { code: 'GAME_NOT_IN_PROGRESS' } });
  });
});

describe('partida online', () => {
  const now = new Date('2026-01-10T00:00:00Z');
  const online = (overrides: Partial<GameRecord> = {}) =>
    buildGameRecord({
      opponentType: 'online',
      playerColor: 'b',
      opponentId: 'player-2',
      ...overrides,
    });

  it('nasce esperando adversario, com a cor de quem cria', () => {
    expect(prepareGame({ opponentType: 'online', playerColor: 'w' })).toMatchObject({
      ok: true,
      value: { status: 'waiting', playerColor: 'w' },
    });
    expect(prepareGame({ opponentType: 'online' }).ok).toBe(false);
  });

  it('o adversario tem a outra cor, e terceiro nao tem cor', () => {
    expect(participantColor(online(), 'player-1')).toBe('b');
    expect(participantColor(online(), 'player-2')).toBe('w');
    expect(participantColor(online(), 'player-3')).toBeNull();
  });

  it('recusa lance fora da vez e desfazer', () => {
    expect(appendMove(online(), [], 'e2e4', { by: 'b', now })).toMatchObject({
      ok: false,
      error: { code: 'NOT_YOUR_TURN' },
    });
    expect(truncateMoves(online(), [], 1)).toMatchObject({
      ok: false,
      error: { code: 'UNDO_NOT_ALLOWED' },
    });
  });

  it('empate fora do online nao existe', () => {
    expect(drawAction(buildGameRecord(), 'w', 'offer', now)).toMatchObject({
      ok: false,
      error: { code: 'DRAW_NOT_ALLOWED' },
    });
  });

  it('aborta so antes do segundo lance', () => {
    expect(abortGame(online(), 1, now)).toMatchObject({
      ok: true,
      value: { status: 'abandoned', result: null },
    });
    expect(abortGame(online(), 2, now).ok).toBe(false);
    expect(abortGame(buildGameRecord(), 0, now).ok).toBe(false);
  });

  it('abandono exige 3 dias na vez do outro e nenhum relogio', () => {
    const idle = online({ updatedAt: new Date(now.getTime() - ABANDONMENT_MS) });
    expect(claimAbandonment(idle, 'b', now)).toMatchObject({
      ok: true,
      value: { result: '0-1', resultReason: 'abandonment' },
    });
    expect(claimAbandonment(idle, 'w', now).ok).toBe(false);
    expect(claimAbandonment(online({ updatedAt: now }), 'b', now).ok).toBe(false);
    const timed = { ...idle, timeControl: { initialMs: 60_000, incrementMs: 0 } };
    expect(claimAbandonment(timed, 'b', now).ok).toBe(false);
  });

  it('revanche troca as cores', () => {
    const finished = online({ status: 'finished', result: '1-0' });
    expect(prepareRematch(finished, 'player-2')).toMatchObject({
      ok: true,
      value: { status: 'waiting', playerColor: 'b' },
    });
    expect(prepareRematch(finished, 'player-3').ok).toBe(false);
  });

  it('nome publico nunca depende do e-mail', () => {
    expect(publicName('Ana', 'abcdef')).toBe('Ana');
    expect(publicName(null, 'abcdef')).toBe('Jogador abcd');
  });
});
