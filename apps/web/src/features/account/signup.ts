/** Mensagens de entrar, criar conta e trocar senha. Puro (ADR-008). */
import { ApiError } from '../../services/api.js';

const MESSAGES: Readonly<Record<string, string>> = {
  INVITE_REQUIRED:
    'É preciso um convite válido para criar conta. O código pode ter vencido ou já ter sido usado: peça outro.',
  TOO_MANY_REQUESTS: 'Muitos pedidos em pouco tempo. Espere um pouco e tente de novo.',
  TOO_MANY_ATTEMPTS: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
};

export function authErrorMessage(failure: unknown): string {
  if (failure instanceof ApiError) {
    return MESSAGES[failure.code] ?? failure.message;
  }
  return 'Não foi possível falar com o servidor.';
}

export function passwordChangeError(failure: unknown): string {
  return failure instanceof ApiError && failure.code === 'INVALID_CREDENTIALS'
    ? 'A senha atual não confere.'
    : authErrorMessage(failure);
}

/** `null` quando a nova senha pode ser enviada. */
export function newPasswordProblem(
  password: string,
  confirmation: string,
): string | null {
  if (password.length < 8) {
    return 'A senha precisa de pelo menos 8 caracteres.';
  }
  return password === confirmation ? null : 'As duas senhas novas são diferentes.';
}
