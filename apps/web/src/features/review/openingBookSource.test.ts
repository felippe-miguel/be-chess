import { describe, expect, it, vi } from 'vitest';

import { fetchOpeningBook, OPENINGS_URL } from './openingBookSource.js';

const VALID = { names: [['B20', 'Sicilian Defense']], positions: { 'some epd': 0 } };

/** Resposta de `fetch` com o minimo que o carregador consome. */
function respond(body: string, init: { status?: number } = {}): Response {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(body) as unknown,
  } as Response;
}

function loaderWith(response: Response | Error) {
  const failures: string[] = [];
  const fetchImpl = vi.fn(async () => {
    if (response instanceof Error) {
      throw response;
    }
    return response;
  });
  return {
    failures,
    fetchImpl,
    run: () =>
      fetchOpeningBook(OPENINGS_URL, fetchImpl as unknown as typeof fetch, (reason) => {
        failures.push(reason);
      }),
  };
}

describe('fetchOpeningBook', () => {
  it('builds a usable book from a valid payload', async () => {
    const loader = loaderWith(respond(JSON.stringify(VALID)));
    const book = await loader.run();
    expect(book?.size).toBe(1);
    expect(loader.failures).toEqual([]);
  });

  it('survives the SPA fallback serving index.html with status 200', async () => {
    // O caso real: nginx com `try_files $uri $uri/ /index.html` devolve a
    // pagina, e nao um 404, quando o arquivo nao foi para o dist. `ok` e
    // `true`, entao so o conteudo denuncia o problema.
    const loader = loaderWith(respond('<!doctype html><html></html>'));
    expect(await loader.run()).toBeNull();
    expect(loader.failures[0]).toContain('nao devolveu JSON');
  });

  it('reports a real 404 with its status', async () => {
    const loader = loaderWith(respond('{}', { status: 404 }));
    expect(await loader.run()).toBeNull();
    expect(loader.failures[0]).toContain('404');
  });

  it('rejects JSON whose shape is not the generated one', async () => {
    const loader = loaderWith(respond(JSON.stringify({ hello: 'world' })));
    expect(await loader.run()).toBeNull();
    expect(loader.failures[0]).toContain('formato inesperado');
  });

  it('survives a network failure', async () => {
    const loader = loaderWith(new TypeError('Failed to fetch'));
    expect(await loader.run()).toBeNull();
    expect(loader.failures[0]).toContain('Failed to fetch');
  });

  it('never throws, because the review runs without the book', async () => {
    const loader = loaderWith(new TypeError('Failed to fetch'));
    await expect(loader.run()).resolves.toBeNull();
  });
});
