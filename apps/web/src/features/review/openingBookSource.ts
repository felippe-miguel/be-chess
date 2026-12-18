/**
 * Busca a base de aberturas servida como asset estatico (ADR-024).
 *
 * Mora fora de `openingBook.ts` para aquele continuar puro, e fora do hook
 * para poder ser testado em Node (ADR-008) — `fetch` entra por parametro.
 *
 * **Por que isto nao e so `await (await fetch(url)).json()`:** o `index.html`
 * e servido por nginx com `try_files $uri $uri/ /index.html`, entao um arquivo
 * **ausente** nao devolve 404 — devolve o proprio `index.html` com **status
 * 200**. `response.ok` e inutil nesse arranjo: foi exatamente assim que a base
 * sumiu sem ninguem notar num container cujo build nao a continha. Por isso o
 * conteudo e validado, e nao o status, e a falha e registrada no console em
 * vez de desaparecer.
 */
import {
  createOpeningBook,
  parseOpeningBookData,
  type OpeningBook,
} from './openingBook.js';

/** Caminho publico onde `scripts/generate-openings.mjs` deixa a base. */
export const OPENINGS_URL = '/openings.json';

/**
 * A base, ou `null` se ela nao veio.
 *
 * Nunca lanca: sem a base o review roda igual, so sem os rotulos `book`, e
 * derrubar a analise por causa de um arquivo de dados seria desproporcional.
 * Mas tambem nao se cala — `onFailure` recebe o motivo, para o console mostrar
 * por que a teoria sumiu.
 */
export async function fetchOpeningBook(
  url: string = OPENINGS_URL,
  fetchImpl: typeof fetch = fetch,
  onFailure: (reason: string) => void = defaultOnFailure,
): Promise<OpeningBook | null> {
  let payload: unknown;
  try {
    const response = await fetchImpl(url);
    // Checado mesmo sendo insuficiente: um 404 de verdade merece mensagem
    // propria, mais util que "nao e JSON".
    if (!response.ok) {
      onFailure(`${url} respondeu ${response.status}`);
      return null;
    }
    payload = await response.json();
  } catch (error) {
    // Cai aqui tanto na falha de rede quanto no `index.html` devolvido com
    // status 200 pelo fallback de SPA, que quebra no `.json()`.
    onFailure(`${url} nao devolveu JSON (${describe(error)})`);
    return null;
  }

  const data = parseOpeningBookData(payload);
  if (data === null) {
    onFailure(`${url} devolveu JSON com formato inesperado`);
    return null;
  }
  return createOpeningBook(data);
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function defaultOnFailure(reason: string): void {
  // `warn` e nao `error`: a partida e a analise seguem funcionando, so sem os
  // rotulos de teoria. Quem abrir o console descobre o motivo em vez de
  // concluir que a classificacao esta quebrada.
  console.warn(
    `[review] base de aberturas indisponivel, a classificacao "Teoria" fica ` +
      `desligada: ${reason}. Se isto for um build de producao, confira se ` +
      `"openings.json" foi para o dist (ADR-024).`,
  );
}
