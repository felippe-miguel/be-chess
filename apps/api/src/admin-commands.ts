/** Comandos de administracao (ADR-051), sem processo nem conexao. */
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';

import type { AccountRepository } from '@chesslab/database';

import { hashPassword } from './auth/password.js';
import { hashToken } from './auth/session.js';
import { newInviteCode } from './invite-code.js';

export const USAGE = `uso:
  admin.mjs create-invite [--days 7]
  admin.mjs reset-password <email>`;

/** Executa o comando e devolve o que imprimir; erro de uso vira excecao. */
export async function runAdmin(
  args: string[],
  repository: AccountRepository,
  publicUrl: string,
): Promise<string> {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { days: { type: 'string' } },
  });
  const [command, argument] = positionals;

  if (command === 'create-invite' && argument === undefined) {
    const days = Number(values.days ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      throw new Error('--days precisa ser um inteiro entre 1 e 365.');
    }
    const code = newInviteCode();
    await repository.createSignupInvite(
      hashToken(code),
      new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    );
    return `${publicUrl.replace(/\/+$/, '')}/#/cadastro/${code}`;
  }

  if (command === 'reset-password' && argument !== undefined) {
    const email = argument.trim().toLowerCase();
    const account = await repository.findAccountByEmail(email);
    if (account === null) {
      throw new Error(`Nenhuma conta com o e-mail ${email}.`);
    }
    const password = randomBytes(12).toString('base64url');
    await repository.updatePassword(account.id, await hashPassword(password), null);
    return `Senha temporaria de ${email}: ${password}`;
  }

  throw new Error(USAGE);
}
