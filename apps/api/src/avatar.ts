/** Validacao do avatar enviado: tamanho e assinatura dos bytes. */
export const MAX_AVATAR_BYTES = 100 * 1024;

export const AVATAR_MIMES = ['image/webp', 'image/jpeg', 'image/png'] as const;

type AvatarMime = (typeof AVATAR_MIMES)[number];

const startsWith = (data: Buffer, bytes: readonly number[], offset = 0): boolean =>
  data.subarray(offset, offset + bytes.length).equals(Buffer.from(bytes));

const SIGNATURES: Record<AvatarMime, (data: Buffer) => boolean> = {
  'image/png': (data) =>
    startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/jpeg': (data) => startsWith(data, [0xff, 0xd8, 0xff]),
  'image/webp': (data) =>
    startsWith(data, [...Buffer.from('RIFF')]) &&
    startsWith(data, [...Buffer.from('WEBP')], 8),
};

/** Os bytes da imagem, ou null se o conteudo nao serve. */
export function decodeAvatar(mime: AvatarMime, dataBase64: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(dataBase64)) {
    return null;
  }
  const data = Buffer.from(dataBase64, 'base64');
  return data.length <= MAX_AVATAR_BYTES && SIGNATURES[mime](data) ? data : null;
}
