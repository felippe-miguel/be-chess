/**
 * Base de aberturas: diz se uma posicao pertence a teoria conhecida e que
 * linha e essa.
 *
 * Puro e testavel em Node (ADR-008). **Recebe os dados como parametro**, nunca
 * importa o JSON gerado: assim o teste alimenta um punhado de posicoes em vez
 * de carregar 7982, e quem decide quando pagar o download e a camada de
 * efeito (`useGameReview.ts`).
 *
 * Indexado por **posicao**, nao por sequencia de lances. Isso resolve
 * transposicao de graca — quem chega na Siciliana por outra ordem de lances
 * continua na teoria. Casar sequencia erraria exatamente esses casos; a
 * propria geracao mede o efeito, com 8801 sequencias distintas colapsando em
 * 7982 posicoes.
 *
 * A base vem de `lichess-org/chess-openings` (CC0), convertida para
 * `public/openings.json` por `scripts/generate-openings.mjs` — ver ADR-024 e o
 * cabecalho do script para o porque dela e nao de um livro Polyglot.
 */
import { STARTING_FEN } from '@chesslab/chess-core';
import type { AppliedMove, Fen } from '@chesslab/chess-core';

/** Uma linha de abertura nomeada. */
export interface OpeningEntry {
  /** Codigo ECO, ex.: `B90`. */
  readonly eco: string;
  /** Nome em ingles, como o dataset o publica: `Sicilian Defense: Najdorf`. */
  readonly name: string;
}

/**
 * O formato de `public/openings.json`. Os nomes ficam num indice separado
 * porque a mesma linha nomeia varias posicoes — repetir a string em cada
 * chave dobraria o arquivo a troco de nada.
 */
export interface OpeningBookData {
  readonly names: readonly (readonly string[])[];
  readonly positions: Readonly<Record<string, number>>;
}

export interface OpeningBook {
  /** A linha a que a posicao pertence, ou `null` se ela nao esta na teoria. */
  lookup(fen: Fen): OpeningEntry | null;
  /** Quantas posicoes a base conhece. */
  readonly size: number;
}

/**
 * Os quatro primeiros campos da FEN — tudo que identifica a posicao.
 *
 * Os dois campos descartados sao o relogio de semi-movimentos e o numero do
 * lance, que contam *como se chegou aqui*, nao *onde se esta*. Mante-los faria
 * a mesma posicao alcancada por caminhos de tamanhos diferentes virar duas
 * chaves distintas, que e precisamente a transposicao que queremos reconhecer.
 */
export function toEpd(fen: Fen): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/** Monta a consulta sobre os dados gerados. */
export function createOpeningBook(data: OpeningBookData): OpeningBook {
  return {
    size: Object.keys(data.positions).length,
    lookup(fen: Fen): OpeningEntry | null {
      const index = data.positions[toEpd(fen)];
      if (index === undefined) {
        return null;
      }
      const entry = data.names[index];
      const eco = entry?.[0];
      const name = entry?.[1];
      // Indice apontando para fora da tabela so acontece com JSON corrompido;
      // tratar como "fora do livro" e melhor que derrubar o review inteiro.
      if (eco === undefined || name === undefined) {
        return null;
      }
      return { eco, name };
    },
  };
}

/**
 * Valida o JSON baixado antes de confiar nele. Devolve `null` em vez de lancar
 * porque a base de aberturas e enfeite do review, nao requisito: arquivo
 * ausente ou corrompido tira os rotulos `book` e nao deve derrubar a analise.
 */
export function parseOpeningBookData(value: unknown): OpeningBookData | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { names, positions } = value as { names?: unknown; positions?: unknown };
  if (!Array.isArray(names) || typeof positions !== 'object' || positions === null) {
    return null;
  }
  const isNameRow = (row: unknown): row is readonly string[] =>
    Array.isArray(row) &&
    row.length >= 2 &&
    row.every((cell) => typeof cell === 'string');
  if (!names.every(isNameRow)) {
    return null;
  }
  const entries = Object.entries(positions);
  if (!entries.every(([, index]) => typeof index === 'number')) {
    return null;
  }
  return {
    names,
    positions: Object.fromEntries(entries) as Record<string, number>,
  };
}

/**
 * Para cada ply, a linha de abertura em que o lance caiu — e so enquanto a
 * partida nao saiu da teoria.
 *
 * **A teoria e sequencial, e sai-se dela uma vez so.** No primeiro lance fora
 * da base a partida deixou a abertura, e os plies seguintes nao voltam a ser
 * `book` ainda que caiam numa posicao catalogada. Sem essa regra, um erro
 * grave que por acaso recai numa posicao conhecida apareceria como "teoria",
 * que e o oposto do que aconteceu.
 *
 * Partida que comeca de uma FEN arbitraria nunca esta na teoria: a base so
 * cataloga linhas jogadas desde a posicao inicial padrao.
 *
 * Fica separado de `buildMoveReviews` pelo mesmo motivo que
 * `onlyLegalMovePlies`: depende so do historico, enquanto as avaliacoes chegam
 * uma a uma durante a analise.
 */
export function openingsByPly(
  initialFen: Fen,
  history: readonly AppliedMove[],
  book: OpeningBook,
): ReadonlyMap<number, OpeningEntry> {
  const byPly = new Map<number, OpeningEntry>();
  if (toEpd(initialFen) !== toEpd(STARTING_FEN)) {
    return byPly;
  }
  for (const move of history) {
    const entry = book.lookup(move.fenAfter);
    if (entry === null) {
      break;
    }
    byPly.set(move.ply, entry);
  }
  return byPly;
}

/**
 * A abertura que vale na posicao exibida: a do proprio ply, ou a do ultimo
 * ply de teoria antes dele.
 *
 * Carregar para tras importa porque a teoria para no primeiro desvio, mas o
 * nome continua descrevendo a partida: no lance 20 de uma Siciliana ainda faz
 * sentido dizer que a partida foi uma Siciliana.
 */
export function openingAtPly(
  openings: ReadonlyMap<number, OpeningEntry>,
  ply: number,
): OpeningEntry | null {
  for (let candidate = ply; candidate >= 1; candidate -= 1) {
    const entry = openings.get(candidate);
    if (entry !== undefined) {
      return entry;
    }
  }
  return null;
}
