import { describe, expect, it } from 'vitest';

import {
  AVATAR_MAX_BYTES,
  decodedBytes,
  encodeWithinLimit,
  squareCrop,
} from './avatarImage.js';

const big = 'A'.repeat(AVATAR_MAX_BYTES * 2);

describe('foto de perfil', () => {
  it('corta o quadrado central', () => {
    expect(squareCrop(400, 200)).toEqual({ x: 100, y: 0, size: 200 });
    expect(squareCrop(200, 500)).toEqual({ x: 0, y: 150, size: 200 });
  });

  it('conta os bytes decodificados', () => {
    expect(decodedBytes('TWE=')).toBe(2);
    expect(decodedBytes('TQ==')).toBe(1);
  });

  it('baixa a qualidade ate caber', () => {
    const encoded = encodeWithinLimit(
      (mime, quality) => `data:${mime};base64,${quality > 0.7 ? big : 'AAAA'}`,
    );
    expect(encoded).toEqual({ mime: 'image/webp', dataBase64: 'AAAA' });
  });

  it('cai no JPEG quando o navegador nao gera WebP', () => {
    const encoded = encodeWithinLimit((mime) =>
      mime === 'image/webp' ? 'data:image/png;base64,AAAA' : `data:${mime};base64,BBBB`,
    );
    expect(encoded).toEqual({ mime: 'image/jpeg', dataBase64: 'BBBB' });
  });

  it('desiste quando nada cabe', () => {
    expect(encodeWithinLimit((mime) => `data:${mime};base64,${big}`)).toBeNull();
  });
});
