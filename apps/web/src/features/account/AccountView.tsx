/** Entrar e criar conta (ADR-039). Sair fica no perfil. */
import { useState, type FormEvent } from 'react';

import { ApiError, type AccountDto, type ApiClient } from '../../services/api.js';
import { AppearancePicker } from '../theme/AppearancePicker.js';

interface AccountViewProps {
  client: ApiClient;
  onSignedIn(account: AccountDto): void;
}

export function AccountView({ client, onSignedIn }: AccountViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(
        failure instanceof ApiError
          ? failure.message
          : 'Não foi possível falar com o servidor.',
      );
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    void run(async () => {
      const credentials = { email, password };
      const name = displayName.trim();
      onSignedIn(
        mode === 'login'
          ? await client.login(credentials)
          : await client.register({
              ...credentials,
              ...(name === '' ? {} : { displayName: name }),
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
        <p>Sem conta dá para jogar, mas não salvar partidas nem jogar online.</p>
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
