/**
 * Erro HTTP com `statusCode` e `code` proprios. O `setErrorHandler` global em
 * `app.ts` ja sabe ler essas duas propriedades de qualquer erro lancado numa
 * rota e montar o envelope `{ error: { code, message } }` — lancar uma
 * instancia desta classe (ou deixar o Fastify lancar um erro de validacao
 * nativo) e suficiente, nenhuma rota precisa montar o envelope na mao.
 */
export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
  }
}
