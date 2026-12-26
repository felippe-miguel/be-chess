/** Prepara a foto no navegador: quadrada, 256x256 e dentro do limite do servidor. */
import type { AvatarMime } from '../../services/api.js';

export const AVATAR_SIZE = 256;
export const AVATAR_MAX_BYTES = 100 * 1024;

const QUALITIES = [0.9, 0.75, 0.6, 0.45, 0.3];

export interface EncodedImage {
  mime: AvatarMime;
  dataBase64: string;
}

/** O maior quadrado central da imagem. */
export function squareCrop(
  width: number,
  height: number,
): { x: number; y: number; size: number } {
  const size = Math.min(width, height);
  return { x: (width - size) / 2, y: (height - size) / 2, size };
}

export function decodedBytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return (base64.length * 3) / 4 - padding;
}

/**
 * WebP, com JPEG de reserva: navegador que nao codifica o tipo pedido devolve
 * PNG no `toDataURL`, e ai o prefixo nao bate.
 */
export function encodeWithinLimit(
  encode: (mime: AvatarMime, quality: number) => string,
): EncodedImage | null {
  for (const mime of ['image/webp', 'image/jpeg'] as const) {
    const prefix = `data:${mime};base64,`;
    for (const quality of QUALITIES) {
      const url = encode(mime, quality);
      if (!url.startsWith(prefix)) {
        break;
      }
      const dataBase64 = url.slice(prefix.length);
      if (decodedBytes(dataBase64) <= AVATAR_MAX_BYTES) {
        return { mime, dataBase64 };
      }
    }
  }
  return null;
}

export async function prepareAvatar(file: Blob): Promise<EncodedImage | null> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const context = canvas.getContext('2d');
  if (context === null) {
    return null;
  }
  const { x, y, size } = squareCrop(image.width, image.height);
  context.drawImage(image, x, y, size, size, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  image.close();
  return encodeWithinLimit((mime, quality) => {
    // So o JPEG nao tem transparencia: sem um fundo por tras, ela viraria preto.
    if (mime === 'image/jpeg') {
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#fff';
      context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    }
    return canvas.toDataURL(mime, quality);
  });
}
