/** Trocar a senha, na edicao do perfil. */
import { useState, type FormEvent } from 'react';

import type { ApiClient } from '../../services/api.js';
import { newPasswordProblem, passwordChangeError } from '../account/signup.js';

export function PasswordForm({ client }: { client: ApiClient }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    const problem = newPasswordProblem(password, confirmation);
    if (problem !== null) {
      setFeedback({ error: true, text: problem });
      return;
    }
    setBusy(true);
    setFeedback(null);
    client
      .changePassword(current, password)
      .then(
        () => {
          setCurrent('');
          setPassword('');
          setConfirmation('');
          setFeedback({
            error: false,
            text: 'Senha trocada. Os outros aparelhos foram desconectados.',
          });
        },
        (failure: unknown) => {
          setFeedback({ error: true, text: passwordChangeError(failure) });
        },
      )
      .finally(() => {
        setBusy(false);
      });
  }

  const fields = [
    ['Senha atual', 'current-password', current, setCurrent],
    ['Nova senha', 'new-password', password, setPassword],
    ['Repita a nova senha', 'new-password', confirmation, setConfirmation],
  ] as const;

  return (
    <form className="profile-form" onSubmit={handleSubmit}>
      {fields.map(([label, autoComplete, value, setValue]) => (
        <label key={label}>
          {label}
          <input
            type="password"
            autoComplete={autoComplete}
            required
            maxLength={200}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
      ))}
      <button type="submit" disabled={busy}>
        Trocar senha
      </button>
      {feedback !== null ? (
        <p className={feedback.error ? 'history-row-error' : 'pgn-feedback'}>
          {feedback.text}
        </p>
      ) : null}
    </form>
  );
}
