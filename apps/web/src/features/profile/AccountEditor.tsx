/** O que so o dono ve: nome, bio, foto e os nomes dos PGN importados. */
import { useState, type FormEvent } from 'react';

import { ApiError, type AccountDto, type ApiClient } from '../../services/api.js';
import { Icon } from '../ui/Icon.js';
import { prepareAvatar } from './avatarImage.js';
import { PasswordForm } from './PasswordForm.js';

const MAX_NAMES = 5;

interface AccountEditorProps {
  client: ApiClient;
  account: AccountDto;
  /** Nomes vistos nas partidas importadas. */
  suggestions: readonly string[];
  onChange(account: AccountDto): void;
}

export function AccountEditor({
  client,
  account,
  suggestions,
  onChange,
}: AccountEditorProps) {
  const [displayName, setDisplayName] = useState(account.displayName ?? '');
  const [bio, setBio] = useState(account.bio ?? '');
  const [importName, setImportName] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  function save(action: () => Promise<AccountDto>): void {
    setBusy(true);
    setFeedback(null);
    action()
      .then(
        (next) => {
          onChange(next);
          setFeedback({ error: false, text: 'Salvo.' });
        },
        (failure: unknown) => {
          setFeedback({
            error: true,
            text:
              failure instanceof ApiError || failure instanceof RangeError
                ? failure.message
                : 'Não foi possível salvar.',
          });
        },
      )
      .finally(() => {
        setBusy(false);
      });
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    const name = displayName.trim();
    save(() =>
      client.updateProfile({ bio, ...(name === '' ? {} : { displayName: name }) }),
    );
  }

  function saveNames(importNames: string[]): void {
    save(() => client.updateProfile({ importNames }));
  }

  function addName(name: string): void {
    const trimmed = name.trim();
    if (trimmed === '' || account.importNames.includes(trimmed)) {
      return;
    }
    saveNames([...account.importNames, trimmed]);
    setImportName('');
  }

  function handleFile(file: File | undefined): void {
    if (file === undefined) {
      return;
    }
    save(async () => {
      const image = await prepareAvatar(file).catch(() => null);
      if (image === null) {
        throw new RangeError('Não foi possível usar essa imagem.');
      }
      return client.setAvatar(image.mime, image.dataBase64);
    });
  }

  const full = account.importNames.length >= MAX_NAMES;

  return (
    <details className="profile-edit" open={account.displayName === null}>
      <summary>
        <Icon name="pencil" />
        Editar perfil
        <Icon name="chevron" />
      </summary>
      <p className="panel-section-note">{account.email}</p>

      {account.displayName === null ? (
        <p className="engine-banner">
          Outros jogadores veem você como “{account.name}”. Escolha um nome.
        </p>
      ) : null}

      <form className="profile-form" onSubmit={handleSubmit}>
        <label>
          Nome
          <input
            value={displayName}
            minLength={2}
            maxLength={30}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </label>
        <label>
          Sobre você
          <textarea
            value={bio}
            maxLength={300}
            onChange={(event) => setBio(event.target.value)}
          />
        </label>
        <button type="submit" disabled={busy}>
          Salvar
        </button>
      </form>

      <div className="profile-form">
        <label>
          Foto
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={(event) => {
              handleFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </label>
        {account.avatarUrl === null ? null : (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              save(() => client.removeAvatar());
            }}
          >
            Remover foto
          </button>
        )}
      </div>

      <div className="profile-form">
        <p className="panel-section-note">
          Meus nomes em partidas importadas (até {MAX_NAMES}): é por eles que se sabe de
          que lado você jogou.
        </p>
        <div className="choice-row">
          {account.importNames.map((name) => (
            <button
              key={name}
              type="button"
              disabled={busy}
              aria-label={`Remover ${name}`}
              onClick={() => {
                saveNames(account.importNames.filter((other) => other !== name));
              }}
            >
              {name} ×
            </button>
          ))}
        </div>
        {full ? null : (
          <form
            className="choice-row"
            onSubmit={(event) => {
              event.preventDefault();
              addName(importName);
            }}
          >
            <input
              list="import-name-suggestions"
              placeholder="Nome no PGN"
              aria-label="Nome no PGN"
              maxLength={60}
              value={importName}
              onChange={(event) => setImportName(event.target.value)}
            />
            <datalist id="import-name-suggestions">
              {suggestions
                .filter((name) => !account.importNames.includes(name))
                .map((name) => (
                  <option key={name} value={name} />
                ))}
            </datalist>
            <button type="submit" disabled={busy || importName.trim() === ''}>
              Adicionar
            </button>
          </form>
        )}
        {full
          ? null
          : suggestions
              .filter((name) => !account.importNames.includes(name))
              .slice(0, 3)
              .map((name) => (
                <button
                  key={name}
                  type="button"
                  className="history-link"
                  disabled={busy}
                  onClick={() => {
                    addName(name);
                  }}
                >
                  Sou “{name}”
                </button>
              ))}
      </div>

      <PasswordForm client={client} />

      {feedback !== null ? (
        <p className={feedback.error ? 'history-row-error' : 'pgn-feedback'}>
          {feedback.text}
        </p>
      ) : null}
    </details>
  );
}
