import { randomBytes } from 'node:crypto';

/** 72 bits: quem nao recebeu o link nao adivinha. */
export function newInviteCode(): string {
  return randomBytes(9).toString('base64url');
}
