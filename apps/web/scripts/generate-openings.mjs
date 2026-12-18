#!/usr/bin/env node
/**
 * Gera `public/openings.json` a partir do dataset de aberturas do Lichess
 * (`lichess-org/chess-openings`, CC0 / dominio publico).
 *
 * **Este script nao roda no build.** Ele e manual, executado so quando a base
 * precisa ser atualizada:
 *
 *     node apps/web/scripts/generate-openings.mjs
 *
 * O JSON gerado e versionado no repositorio. O motivo e direto: um `prebuild`
 * que baixa TSV da internet transformaria uma falha de rede (ou um rename no
 * repositorio do Lichess) em build quebrado, e o dado muda algumas vezes por
 * ano. Baixar uma vez e commitar o resultado troca uma dependencia de rede
 * permanente por uma revisao de diff ocasional.
 *
 * **Por que o dataset do Lichess e nao um livro Polyglot:** o Polyglot diz se
 * um lance esta no livro mas nao diz o nome da linha, e exige Zobrist hashing,
 * que o `chess-core` nao tem. O TSV da nome + codigo ECO, que e o que a
 * classificacao `Book` precisa mostrar na tela, e custa zero codigo novo de
 * hashing.
 *
 * **Por que `public/` e nao um `import` de JSON:** o arquivo tem ~730 KB (97 KB
 * comprimido) e 7982 chaves. Importado como modulo, o TypeScript inferiria um
 * tipo com uma propriedade por posicao so para o `resolveJsonModule` dizer o
 * obvio, e o dado entraria no grafo do bundle. Servido de `public/` e buscado
 * com `fetch` ele chega so quando o review abre, sem transformacao e identico
 * em `vite dev` e `vite build` — o mesmo arranjo que `copy-engine-assets.mjs`
 * usa para o `.wasm` do Stockfish.
 *
 * **Por que indexar por posicao e nao por sequencia de lances:** o review tem
 * a FEN de cada lance em maos, e casar posicao resolve transposicao de graca —
 * quem chega na Siciliana por outra ordem de lances continua na teoria. Casar
 * sequencia erraria exatamente esses casos.
 *
 * Usa `chess.js` direto, e nao o `chess-core`, porque isto e ferramenta de
 * build em `.mjs` e o pacote interno e consumido como fonte TS sem build step
 * (ADR-001) — importar TS aqui exigiria um runner so para gerar um arquivo de
 * dados. O `chess-core` e uma casca fina sobre o mesmo `chess.js`
 * (`chess-js-rules.ts`), entao as posicoes sao as mesmas.
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const scriptDir = dirname(fileURLToPath(import.meta.url));

// Sob o layout estrito do pnpm, `chess.js` e dependencia transitiva deste app:
// so existe dentro de `packages/chess-core/node_modules`. Resolvemos a partir
// do diretorio do pacote (e nao do seu `package.json`, que o campo `exports`
// nao publica) — mesmo motivo que leva `copy-engine-assets.mjs` a resolver o
// `stockfish` via `@chesslab/chess-engine`.
const chessCoreDir = join(scriptDir, '..', '..', '..', 'packages', 'chess-core');
// `pathToFileURL` porque `import()` dinamico no Windows recusa caminho
// absoluto cru ("C:\..." vira protocolo `c:`).
const { Chess } = await import(
  pathToFileURL(require.resolve('chess.js', { paths: [chessCoreDir] })).href
);

const SOURCE_REPO = 'lichess-org/chess-openings';
const SOURCE_REF = 'master';
const VOLUMES = ['a', 'b', 'c', 'd', 'e'];

/** Os quatro primeiros campos da FEN: tudo que identifica a posicao. */
function toEpd(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

/** Os lances SAN de uma celula PGN, sem os numeros de lance. */
function sanMoves(pgn) {
  return pgn
    .split(/\s+/)
    .filter((token) => token !== '' && !/^\d+\.(\.\.)?$/.test(token));
}

async function fetchVolume(volume) {
  const url = `https://raw.githubusercontent.com/${SOURCE_REPO}/${SOURCE_REF}/${volume}.tsv`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} respondeu ${response.status}`);
  }
  return response.text();
}

/** Linhas `{ eco, name, moves }` dos cinco volumes, em ordem estavel. */
async function loadRows() {
  const texts = await Promise.all(VOLUMES.map(fetchVolume));
  const rows = [];
  for (const text of texts) {
    for (const line of text.split('\n')) {
      const [eco, name, pgn] = line.split('\t');
      // Cabecalho e linha vazia do fim do arquivo.
      if (eco === undefined || eco === 'eco' || name === undefined || pgn === undefined) {
        continue;
      }
      rows.push({ eco: eco.trim(), name: name.trim(), moves: sanMoves(pgn) });
    }
  }
  // Ordenado para o JSON gerado nao depender da ordem de chegada das
  // requisicoes: o diff de uma atualizacao tem de mostrar so o que mudou.
  rows.sort((a, b) =>
    a.moves.length === b.moves.length
      ? a.moves.join(' ').localeCompare(b.moves.join(' '))
      : a.moves.length - b.moves.length,
  );
  return rows;
}

/** As EPDs de uma linha, uma por lance jogado. Lanca se o SAN nao for legal. */
function epdsOf(row) {
  const game = new Chess();
  return row.moves.map((san) => {
    game.move(san);
    return toEpd(game.fen());
  });
}

const rows = await loadRows();

// Passo 1: a posicao final de cada linha recebe o nome daquela linha. E a
// atribuicao autoritativa — o dataset diz "esta posicao e a Najdorf".
const named = new Map();
const epdsByRow = new Map();
for (const row of rows) {
  let epds;
  try {
    epds = epdsOf(row);
  } catch (error) {
    throw new Error(`SAN invalido em "${row.eco} ${row.name}"`, { cause: error });
  }
  epdsByRow.set(row, epds);
  const last = epds.at(-1);
  if (last !== undefined && !named.has(last)) {
    named.set(last, row);
  }
}

// Passo 2: as posicoes intermediarias herdam o nome da ultima posicao nomeada
// da propria linha — "ainda na Siciliana" e a leitura certa para um ply que o
// dataset nao batizou. ~4.9k das posicoes sao desse tipo.
const positions = new Map();
for (const row of rows) {
  let inherited = row;
  for (const epd of epdsByRow.get(row)) {
    const exact = named.get(epd);
    if (exact !== undefined) {
      inherited = exact;
    }
    if (!positions.has(epd)) {
      positions.set(epd, inherited);
    }
  }
}

// Nomes deduplicados num indice: a mesma linha nomeia varias posicoes, e
// repetir a string em cada chave dobraria o arquivo a troco de nada.
const nameIndex = new Map();
const names = [];
for (const row of positions.values()) {
  const key = `${row.eco}\t${row.name}`;
  if (!nameIndex.has(key)) {
    nameIndex.set(key, names.length);
    names.push([row.eco, row.name]);
  }
}

const sortedEpds = [...positions.keys()].sort();
const output = {
  source: `https://github.com/${SOURCE_REPO} (CC0), ref ${SOURCE_REF}`,
  generatedAt: new Date().toISOString().slice(0, 10),
  names,
  positions: Object.fromEntries(
    sortedEpds.map((epd) => [
      epd,
      nameIndex.get(`${positions.get(epd).eco}\t${positions.get(epd).name}`),
    ]),
  ),
};

const target = join(scriptDir, '..', 'public', 'openings.json');
writeFileSync(target, `${JSON.stringify(output)}\n`, 'utf8');

console.log(
  `Wrote ${sortedEpds.length} positions / ${names.length} named lines ` +
    `from ${rows.length} rows to ${target}`,
);
