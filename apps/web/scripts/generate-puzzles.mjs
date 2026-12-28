#!/usr/bin/env node
/**
 * Gera `public/puzzles.json` a partir da base de puzzles do Lichess (CC0).
 *
 * **Manual, nao roda no build** (como o `generate-openings.mjs`):
 *
 *     node apps/web/scripts/generate-puzzles.mjs
 *
 * O CSV compactado tem centenas de MB: e lido em streaming e a conexao e
 * cortada assim que todas as licoes estao cheias. A base vem ordenada pelo id
 * (aleatorio), entao pegar os primeiros que servem e deterministico e variado.
 * Os ids das licoes sao os de `src/features/study/lessons.ts`.
 */
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { zstdDecompressSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const scriptDir = dirname(fileURLToPath(import.meta.url));
const chessCoreDir = join(scriptDir, '..', '..', '..', 'packages', 'chess-core');
const { Chess } = await import(
  pathToFileURL(require.resolve('chess.js', { paths: [chessCoreDir] })).href
);

const SOURCE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const PER_LESSON = 50;
const MIN_POPULARITY = 90;
const MIN_PLAYS = 1000;
const MAX_DEVIATION = 90;

/** `all`: temas obrigatorios; `plies`: tamanho maximo da linha. */
const LESSONS = [
  { id: 'mate-na-ultima-fileira', all: ['backRankMate'], rating: [700, 1500], plies: 4 },
  { id: 'mate-em-1', all: ['mateIn1'], rating: [400, 1100], plies: 2 },
  { id: 'mate-em-2', all: ['mateIn2'], rating: [700, 1400], plies: 4 },
  { id: 'garfo', all: ['fork'], rating: [600, 1400], plies: 4 },
  { id: 'cravada', all: ['pin'], rating: [700, 1600], plies: 4 },
  { id: 'raio-x', all: ['skewer'], rating: [700, 1600], plies: 4 },
  { id: 'ataque-descoberto', all: ['discoveredAttack'], rating: [800, 1700], plies: 4 },
  { id: 'peca-presa', all: ['trappedPiece'], rating: [800, 1800], plies: 6 },
  { id: 'peca-sem-defesa', all: ['hangingPiece'], rating: [500, 1200], plies: 4 },
  { id: 'promocao', all: ['promotion', 'endgame'], rating: [700, 1600], plies: 6 },
  { id: 'finais-de-peoes', all: ['pawnEndgame'], rating: [700, 1600], plies: 8 },
  { id: 'finais-de-torres', all: ['rookEndgame'], rating: [800, 1700], plies: 6 },
];

/** A sequencia inteira precisa ser legal. */
function isPlayable(fen, moves) {
  try {
    const game = new Chess(fen);
    for (const uci of moves) {
      game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    }
    return true;
  } catch {
    return false;
  }
}

const chosen = new Map(LESSONS.map((lesson) => [lesson.id, []]));
// Um id so pode ir para uma licao: global, nao por licao, senao um id
// preservado (ja reservado numa licao) pode casar com outra na releitura.
const usedIds = new Set();

// Preserva os exercicios ja versionados (progresso gravado por `puzzle:<id>`).
const target = join(scriptDir, '..', 'public', 'puzzles.json');
if (existsSync(target)) {
  const previous = JSON.parse(readFileSync(target, 'utf8'));
  for (const lesson of LESSONS) {
    for (const entry of previous.lessons?.[lesson.id] ?? []) {
      chosen.get(lesson.id).push(entry);
      usedIds.add(entry.id);
    }
  }
}

const isFull = () => LESSONS.every((l) => chosen.get(l.id).length >= PER_LESSON);

/**
 * A base e compactada com `pzstd`: blocos independentes, cada um precedido de
 * um quadro "skippable" com o tamanho dele. O stream do `node:zlib` para no
 * primeiro, entao os blocos sao separados aqui.
 */
async function* linesOf(body) {
  const SKIPPABLE = 0x184d2a50;
  let pending = Buffer.alloc(0);
  let rest = '';
  for await (const chunk of body) {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 12) {
      if (pending.readUInt32LE(0) !== SKIPPABLE) {
        throw new Error('Formato inesperado: esperava um arquivo pzstd.');
      }
      const size = pending.readUInt32LE(8);
      if (pending.length < 12 + size) {
        break;
      }
      const block = zstdDecompressSync(pending.subarray(12, 12 + size));
      const lines = (rest + block).split('\n');
      pending = pending.subarray(12 + size);
      rest = lines.pop();
      yield* lines;
    }
  }
}

const response = await fetch(SOURCE_URL);
if (!response.ok) {
  throw new Error(`${SOURCE_URL} respondeu ${response.status}`);
}
let read = 0;
// Sair do laco cancela o download.
for await (const line of linesOf(response.body)) {
  const [id, fen, movesText, rating, deviation, popularity, plays, themesText] = line
    .trimEnd()
    .split(',');
  if (id === 'PuzzleId' || themesText === undefined) {
    continue;
  }
  read += 1;
  if (
    Number(popularity) < MIN_POPULARITY ||
    Number(plays) < MIN_PLAYS ||
    Number(deviation) > MAX_DEVIATION
  ) {
    continue;
  }
  if (usedIds.has(id)) {
    continue;
  }
  const themes = new Set(themesText.split(' '));
  const moves = movesText.split(' ');
  const lesson = LESSONS.find(
    (l) =>
      chosen.get(l.id).length < PER_LESSON &&
      l.all.every((theme) => themes.has(theme)) &&
      Number(rating) >= l.rating[0] &&
      Number(rating) <= l.rating[1] &&
      moves.length <= l.plies,
  );
  if (lesson !== undefined && isPlayable(fen, moves)) {
    chosen.get(lesson.id).push({ id, fen, moves: movesText, rating: Number(rating) });
    usedIds.add(id);
    if (isFull()) {
      break;
    }
  }
}
// A base pode acabar sem encher uma licao: aceita menos nela, sem afrouxar filtro.

const output = {
  source: 'https://database.lichess.org/ (puzzles, CC0)',
  generatedAt: new Date().toISOString().slice(0, 10),
  lessons: Object.fromEntries(
    LESSONS.map(({ id }) => [
      id,
      // Do mais facil ao mais dificil.
      chosen.get(id).sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id)),
    ]),
  ),
};

writeFileSync(target, `${JSON.stringify(output)}\n`, 'utf8');

for (const { id } of LESSONS) {
  const count = chosen.get(id).length;
  console.log(`${id}: ${count}${count < PER_LESSON ? ' (nao encheu)' : ''}`);
}
console.log(`Read ${read} puzzles; wrote ${target}`);
