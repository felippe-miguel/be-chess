/** Tela de conta: entrar, criar conta e sair (ADR-039). */
import { useState, type FormEvent } from 'react';

import { ApiError, type AccountDto, type ApiClient } from '../../services/api.js';

interface AccountViewProps {
  client: ApiClient;
  account: AccountDto | null;
  onSignedIn(account: AccountDto): void;
  onSignedOut(): void;
  onBack(): void;
}

export function AccountView({
  client,
  account,
  onSignedIn,
  onSignedOut,
  onBack,
}: AccountViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
          : 'Nao foi possivel falar com o servidor.',
      );
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    void run(async () => {
      const credentials = { email, password };
      onSignedIn(
        mode === 'login'
          ? await client.login(credentials)
          : await client.register(credentials),
      );
    });
  }

  function handleLogout(): void {
    void run(async () => {
      await client.logout();
      onSignedOut();
    });
  }

  return (
    <div className="history-view account-view">
      <header className="history-header">
        <h2>Conta</h2>
        <button type="button" onClick={onBack}>
          Voltar ao jogo
        </button>
      </header>

      {account !== null ? (
        <div className="account-card">
          <p>
            Conectado como <strong>{account.email}</strong>.
          </p>
          <button type="button" disabled={busy} onClick={handleLogout}>
            Sair
          </button>
        </div>
      ) : (
        <form className="account-card" onSubmit={handleSubmit}>
          <p>Sem conta da para jogar, mas as partidas nao sao salvas.</p>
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
            {mode === 'login' ? 'Nao tenho conta' : 'Ja tenho conta'}
          </button>
        </form>
      )}

      {error !== null ? <p className="history-row-error">{error}</p> : null}
    </div>
  );
}
