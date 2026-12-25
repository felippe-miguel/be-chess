/** Entrar e criar conta (ADR-039). Sair fica no perfil. */
import { useEffect, useState, type FormEvent } from 'react';

import type { AccountDto, ApiClient, RegistrationMode } from '../../services/api.js';
import { routeToHash } from '../navigation/route.js';
import { AppearancePicker } from '../theme/AppearancePicker.js';
import { authErrorMessage } from './signup.js';

interface AccountViewProps {
  client: ApiClient;
  onSignedIn(account: AccountDto): void;
  /** Codigo de `#/cadastro/<codigo>`. */
  signupCode?: string;
  /** Codigo do convite de partida que trouxe a pessoa ate aqui. */
  gameInviteCode?: string;
}

export function AccountView({
  client,
  onSignedIn,
  signupCode,
  gameInviteCode,
}: AccountViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>(
    signupCode === undefined ? 'login' : 'register',
  );
  const [registration, setRegistration] = useState<RegistrationMode>('open');
  const [code, setCode] = useState(signupCode ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void client.registrationMode().then(setRegistration);
  }, [client]);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(authErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    void run(async () => {
      const credentials = { email, password };
      const name = displayName.trim();
      const inviteCode = gameInviteCode ?? code.trim();
      onSignedIn(
        mode === 'login'
          ? await client.login(credentials)
          : await client.register({
              ...credentials,
              ...(name === '' ? {} : { displayName: name }),
              ...(inviteCode === '' ? {} : { inviteCode }),
            }),
      );
    });
  }

  return (
    <div className="history-view account-view">
      <header className="history-header">
        <h2>Conta</h2>
      </header>

      <form className="account-card" onSubmit={handleSubmit}>
        <p>
          Sem conta dá para{' '}
          <a href={routeToHash({ name: 'game', id: null })}>jogar neste navegador</a>, mas
          não salvar partidas nem jogar online.
        </p>
        <label>
          E-mail
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Senha
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={mode === 'register' ? 8 : undefined}
            maxLength={200}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {mode === 'register' ? (
          <label>
            Nome que os outros veem (opcional)
            <input
              autoComplete="nickname"
              minLength={2}
              maxLength={30}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </label>
        ) : null}
        {mode === 'register' && registration === 'invite' ? (
          gameInviteCode === undefined ? (
            <label>
              Código de convite
              <input
                autoComplete="off"
                required
                maxLength={100}
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
              <small>
                O cadastro aqui é só por convite: peça o link a quem cuida do site.
              </small>
            </label>
          ) : (
            <p>Seu convite de partida também vale para criar a conta.</p>
          )
        ) : null}
        <button type="submit" disabled={busy}>
          {mode === 'login' ? 'Entrar' : 'Criar conta'}
        </button>
        <button
          type="button"
          className="history-link"
          disabled={busy}
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setError(null);
          }}
        >
          {mode === 'login' ? 'Não tenho conta' : 'Já tenho conta'}
        </button>
      </form>

      {error !== null ? <p className="history-row-error">{error}</p> : null}

      <AppearancePicker />
    </div>
  );
}
