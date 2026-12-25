/** Limite em memoria por chave (o IP): janela fixa, mapa com teto. */
import { HttpError } from './http-error.js';

const MAX_KEYS = 10_000;

export function createRateLimiter(
  max: number,
  windowMs: number,
  maxKeys = MAX_KEYS,
): (key: string) => void {
  const entries = new Map<string, { count: number; resetAt: number }>();
  let sweepAt = 0;

  return (key) => {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [other, entry] of entries) {
        if (entry.resetAt <= now) {
          entries.delete(other);
        }
      }
      sweepAt = now + windowMs;
    }
    let entry = entries.get(key);
    if (entry === undefined || entry.resetAt <= now) {
      entries.delete(key);
      if (entries.size >= maxKeys) {
        // O mais antigo sai: perde a contagem, mas o mapa nao cresce.
        entries.delete(entries.keys().next().value!);
      }
      entry = { count: 0, resetAt: now + windowMs };
      entries.set(key, entry);
    }
    if (entry.count >= max) {
      throw new HttpError(
        429,
        'TOO_MANY_REQUESTS',
        'Muitos pedidos seguidos. Espere um pouco e tente de novo.',
      );
    }
    entry.count += 1;
  };
}
