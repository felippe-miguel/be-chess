import { readFileSync, statSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { chessRules, parseUci } from '@bechess/chess-core';

import type { GameDto, TrainingGameDto } from '../../services/api.js';
import type { PositionAnalysis } from '../review/reviewModel.js';
import { isPlayable, judgeMove, solverColor, type Exercise } from './exercise.js';
import { LESSONS } from './lessons.js';
import { buildMistakeExercises, listMistakes, moveNumberLabel } from './mistakes.js';
import { percentSolved, resumeIndex, withAttempt } from './progress.js';
import { fetchPuzzles, parsePuzzles } from './puzzles.js';
import { recommendLessons } from './recommend.js';

const file = new URL('../../../public/puzzles.json', import.meta.url);
const puzzles = parsePuzzles(JSON.parse(readFileSync(file, 'utf8')));

function play(fen: string, moves: readonly string[]) {
  const game = chessRules.createGame({ fen });
  for (const uci of moves) {
    expect(game.move(parseUci(uci)!), `${uci} em ${fen}`).not.toBeNull();
  }
  return game.snapshot();
}

describe('puzzles.json', () => {
  it('é pequeno e cobre todas as lições', () => {
    expect(statSync(file).size).toBeLessThan(300 * 1024);
    expect([...puzzles!.keys()].sort()).toEqual(LESSONS.map((l) => l.id).sort());
  });

  it('tem de 30 a 50 exercícios por lição, todos com lances legais', () => {
    const ids = new Set<string>();
    for (const lesson of LESSONS) {
      const exercises = puzzles!.get(lesson.id)!;
      expect(exercises.length).toBeGreaterThanOrEqual(30);
      expect(exercises.length).toBeLessThanOrEqual(50);
      for (const exercise of exercises) {
        ids.add(exercise.itemId);
        // A linha termina num lance de quem resolve.
        expect(exercise.solution.length % 2).toBe(1);
        const end = play(exercise.fen, [...exercise.setup, ...exercise.solution]);
        if (lesson.track === 'mates') {
          expect(end.reason).toBe('checkmate');
        }
      }
    }
    expect(ids.size).toBe([...puzzles!.values()].flat().length);
  });

  it('rejeita o index.html que o nginx devolve para arquivo ausente', async () => {
    const html = () => Promise.resolve(new Response('<!doctype html>'));
    expect(await fetchPuzzles(html)).toBeNull();
    expect(parsePuzzles({ lessons: { a: [{ id: 'x' }] } })).toBeNull();
  });
});

describe('exemplos das lições', () => {
  it('são posições válidas com solução legal, e os de mate terminam em mate', () => {
    for (const lesson of LESSONS) {
      expect(lesson.examples.length).toBeGreaterThanOrEqual(1);
      for (const example of lesson.examples) {
        expect(isPlayable(example.fen, example.moves), example.fen).toBe(true);
        if (lesson.track === 'mates') {
          expect(play(example.fen, example.moves).reason).toBe('checkmate');
        }
      }
    }
  });
});

describe('judgeMove', () => {
  const ladder: Exercise = {
    itemId: 'puzzle:x',
    fen: '7k/8/8/8/8/8/R7/1R5K w - - 0 1',
    setup: [],
    solution: ['a2a7', 'h8g8', 'b1b8'],
    alternatives: ['b1b7'],
  };

  it('segue a sequência, aceita alternativa só no primeiro e recusa o resto', () => {
    expect(judgeMove(ladder, 0, ladder.fen, 'a2a7')).toBe('continue');
    expect(judgeMove(ladder, 0, ladder.fen, 'b1b7')).toBe('continue');
    expect(judgeMove(ladder, 0, ladder.fen, 'a2a3')).toBe('wrong');
    expect(judgeMove(ladder, 0, ladder.fen, 'a2b3')).toBe('wrong');
  });

  it('mate diferente do da solução também vale', () => {
    const fen = '7k/R7/8/8/8/8/8/1R2R2K w - - 0 1';
    expect(judgeMove({ ...ladder, solution: ['b1b8'] }, 0, fen, 'e1e8')).toBe('solved');
  });

  it('quem resolve é a vez depois do preparo', () => {
    expect(solverColor(ladder)).toBe('w');
    expect(solverColor({ ...ladder, setup: ['h1g1'] })).toBe('b');
  });
});

describe('progresso', () => {
  it('mantém o primeiro acerto e calcula o percentual', () => {
    let progress = withAttempt(new Map(), 'a', true, '2026-01-01');
    progress = withAttempt(progress, 'a', false, '2026-01-02');
    expect(progress.get('a')).toMatchObject({ attempts: 2, solvedAt: '2026-01-01' });
    expect(percentSolved(progress, ['a', 'b', 'c'])).toBe(33);
  });

  it('retoma no primeiro não tentado, depois no primeiro sem acerto', () => {
    let progress = withAttempt(new Map(), 'a', true, '2026-01-01');
    progress = withAttempt(progress, 'b', false, '2026-01-01');
    expect(resumeIndex(['a', 'b', 'c'], progress)).toBe(2);
    expect(resumeIndex(['a', 'b'], progress)).toBe(1);
    expect(resumeIndex(['a'], progress)).toBe(0);
  });
});

function game(overrides: Partial<GameDto>): GameDto {
  return {
    id: 'g1',
    playerId: 'p1',
    opponentType: 'engine',
    playerColor: 'w',
    engine: null,
    whiteName: null,
    blackName: null,
    whiteElo: null,
    blackElo: null,
    sourcePgn: null,
    initialFen: chessRules.createGame().snapshot().fen,
    currentFen: '',
    status: 'finished',
    result: '0-1',
    resultReason: 'checkmate',
    timeControl: null,
    clock: null,
    whitePlayer: null,
    blackPlayer: null,
    viewerRole: 'participant',
    inviteCode: null,
    drawOfferedBy: null,
    rematchGameId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Mate do pastor invertido: 2. g4?? permite Dh4#. */
function training(overrides: Partial<GameDto> = {}): TrainingGameDto {
  const chess = chessRules.createGame();
  const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'].map((uci, index) => {
    const move = chess.move(parseUci(uci)!)!;
    return {
      ply: index + 1,
      uci,
      san: move.san,
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      clockRemainingMs: null,
    };
  });
  const fens = [moves[0]!.fenBefore, ...moves.map((m) => m.fenAfter)];
  const cps = [0, -50, -50, -100_000, -100_000];
  const positions: PositionAnalysis[] = fens.map((fen, ply) => ({
    ply,
    fen,
    cpWhitePov: cps[ply]!,
    bestMove: ply === 2 ? 'e2e4' : null,
    candidates:
      ply === 2
        ? [
            ['e2e4', -50],
            ['d2d4', -55],
            ['b1c3', -400],
          ].map(([uci, cp], index) => ({
            rank: index + 1,
            uci: uci as string,
            san: uci as string,
            cpWhitePov: cp as number,
            continuationSan: [],
          }))
        : [],
    depth: 12,
  }));
  return { game: game(overrides), moves, positions };
}

describe('buildMistakeExercises', () => {
  it('monta só os meus erros, aceitando candidato quase tão bom', () => {
    const found = buildMistakeExercises([training()], []);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      itemId: 'mistake:g1:3',
      setup: ['e7e5'],
      solution: ['e2e4'],
      alternatives: ['d2d4'],
    });
    expect(solverColor(found[0]!)).toBe('w');
    expect(isPlayable(found[0]!.fen, [...found[0]!.setup, 'e2e4'])).toBe(true);
  });

  it('do outro lado não há erro; hot-seat fica fora', () => {
    expect(buildMistakeExercises([training({ playerColor: 'b' })], [])).toEqual([]);
    expect(
      buildMistakeExercises(
        [training({ playerColor: null, opponentType: 'human' })],
        ['Ana'],
      ),
    ).toEqual([]);
  });

  it('na importada usa o meu nome', () => {
    const imported = training({ playerColor: null, whiteName: 'Ana' });
    expect(buildMistakeExercises([imported], ['Ana'])).toHaveLength(1);
  });
});

describe('listMistakes', () => {
  // Fora de ordem, como a importada, que chega pela data de importacao.
  const mistakes = buildMistakeExercises(
    [
      training({ id: 'old', createdAt: '2026-01-01T00:00:00.000Z' }),
      training({ id: 'new', createdAt: '2026-03-01T00:00:00.000Z' }),
      training({ id: 'mid', createdAt: '2026-02-01T00:00:00.000Z' }),
    ],
    [],
  );
  let progress = withAttempt(new Map(), 'mistake:new:3', true, '2026-04-01');
  progress = withAttempt(progress, 'mistake:old:3', false, '2026-04-01');
  const ids = (filter: 'unresolved' | 'all') =>
    listMistakes(mistakes, progress, filter).map((mistake) => mistake.gameId);

  it('esconde os resolvidos ou traz todos, sempre do mais recente', () => {
    expect(ids('unresolved')).toEqual(['mid', 'old']);
    expect(ids('all')).toEqual(['new', 'mid', 'old']);
  });

  it('filtra por categoria', () => {
    const category = mistakes[0]!.review.classification as 'blunder' | 'mistake' | 'miss';
    expect(listMistakes(mistakes, progress, 'all', category)).toHaveLength(3);
    const other = category === 'miss' ? 'blunder' : 'miss';
    expect(listMistakes(mistakes, progress, 'all', other)).toEqual([]);
  });

  it('numera o lance de cada lado', () => {
    const { review } = mistakes[0]!;
    expect(moveNumberLabel(review)).toBe('2.');
    expect(moveNumberLabel({ ...review, ply: 4, color: 'b' })).toBe('2...');
  });
});

describe('recommendLessons', () => {
  const analyzed = game({
    accuracy: {
      white: 50,
      black: 90,
      mistakes: { white: { fork: 7, pin: 1 }, black: { skewer: 20 } },
    },
  });

  it('põe primeiro o erro mais frequente do meu lado e diz o porquê', () => {
    const { personalized, lessons } = recommendLessons([analyzed], [], LESSONS);
    expect(personalized).toBe(true);
    expect(lessons.slice(0, 2).map((r) => r.lesson.id)).toEqual(['garfo', 'cravada']);
    expect(lessons[0]!.reason).toBe('Garfo: 7 vezes na última partida analisada');
    expect(lessons.find((r) => r.lesson.id === 'raio-x')!.reason).toBeNull();
  });

  it('sem dados começa pelos mates básicos', () => {
    const { personalized, lessons } = recommendLessons([], [], LESSONS);
    expect(personalized).toBe(false);
    expect(lessons[0]!.lesson.track).toBe('mates');
  });
});
