import { describe, expect, it, vi } from 'vitest';

import { ApiError, createApiClient } from '../../services/api.js';
import { parseRoute, routeToHash } from '../navigation/route.js';
import { authErrorMessage, newPasswordProblem, passwordChangeError } from './signup.js';

function client(response: () => Response) {
  const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(response()));
  return { api: createApiClient({ fetchImpl, legacyPlayerId: null }), fetchImpl };
}

describe('cadastro por convite', () => {
  it('lê o modo de cadastro e trata qualquer falha como aberto', async () => {
    const invite = client(() => Response.json({ registration: 'invite' }));
    expect(await invite.api.registrationMode()).toBe('invite');
    const missing = client(() => new Response('<!doctype html>'));
    expect(await missing.api.registrationMode()).toBe('open');
    const down = client(() => new Response(null, { status: 500 }));
    expect(await down.api.registrationMode()).toBe('open');
  });

  it('manda o código no registro e troca a senha', async () => {
    const { api, fetchImpl } = client(() => Response.json({ account: {} }));
    await api.register({ email: 'a@b.c', password: '12345678', inviteCode: 'xyz' });
    expect(JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string)).toMatchObject({
      inviteCode: 'xyz',
    });

    const password = client(() => new Response(null, { status: 204 }));
    await password.api.changePassword('antiga', 'nova-senha');
    expect(password.fetchImpl).toHaveBeenCalledWith(
      '/api/v1/auth/password',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('traduz os erros do acesso', () => {
    const error = (code: string) => new ApiError(403, code, 'original');
    for (const code of ['INVITE_REQUIRED', 'TOO_MANY_REQUESTS', 'TOO_MANY_ATTEMPTS']) {
      expect(authErrorMessage(error(code))).not.toBe('original');
    }
    expect(authErrorMessage(error('OUTRO'))).toBe('original');
    expect(passwordChangeError(error('INVALID_CREDENTIALS'))).toContain('atual');
  });

  it('exige a confirmação da senha nova', () => {
    expect(newPasswordProblem('curta', 'curta')).not.toBeNull();
    expect(newPasswordProblem('12345678', '12345679')).not.toBeNull();
    expect(newPasswordProblem('12345678', '12345678')).toBeNull();
  });

  it('tem as rotas de cadastro e de estudos', () => {
    expect(parseRoute('#/cadastro/abc')).toEqual({ name: 'signup', code: 'abc' });
    expect(routeToHash({ name: 'signup', code: 'abc' })).toBe('#/cadastro/abc');
    expect(parseRoute('#/estudos')).toEqual({ name: 'study', item: null });
  });
});
