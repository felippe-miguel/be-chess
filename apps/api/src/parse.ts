import { z } from 'zod';

import { HttpError } from './http-error.js';

/** Valida `data` contra `schema`; em falha, lanca 400 `VALIDATION_ERROR` com mensagem legivel. */
export function parseOrThrow<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', z.prettifyError(result.error));
  }
  return result.data;
}
