/** Importa partidas do chess.com pelo mesmo caminho do PGN colado (ADR-037). */
import { useState, type FormEvent } from 'react';

import {
  ApiError,
  type AccountDto,
  type ApiClient,
  type GameDto,
} from '../../services/api.js';
import { Icon } from '../ui/Icon.js';
import {
  canonicalName,
  importedLinks,
  listMonthGames,
  listMonths,
  type ChessComGame,
} from './chessCom.js';

interface ChessComImportProps {
  client: ApiClient;
  account: AccountDto;
  /** O historico inteiro, para nao importar a mesma partida duas vezes. */
  games: readonly GameDto[];
  onAccountChange(account: AccountDto): void;
  onImported(): void;
}

interface Found {
  username: string;
  months: string[];
  month: string;
  games: ChessComGame[];
}

export function ChessComImport({
  client,
  account,
  games,
  onAccountChange,
  onImported,
}: ChessComImportProps) {
  const [username, setUsername] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [mine, setMine] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  const known = importedLinks(games);
  const available = found?.games.filter((game) => !known.has(game.link)) ?? [];
  const chosen = available.filter((game) => selected.has(game.link));
  const name = found === null ? null : canonicalName(found.games, found.username);
  const undeclared = name !== null && !account.importNames.includes(name);

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setFeedback(null);
    try {
      await action();
    } catch (failure) {
      setFeedback({
        error: true,
        text:
          failure instanceof ApiError || failure instanceof RangeError
            ? failure.message
            : 'Não foi possível falar com o chess.com.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function open(user: string, months: string[], month: string): Promise<void> {
    const monthGames = await listMonthGames(user, month);
    setFound({ username: user, months, month, games: monthGames });
    setSelected(new Set());
  }

  function handleSearch(event: FormEvent): void {
    event.preventDefault();
    const user = username.trim();
    void run(async () => {
      setFound(null);
      const months = await listMonths(user);
      if (months[0] === undefined) {
        throw new RangeError('Essa conta não tem partidas.');
      }
      await open(user, months, months[0]);
    });
  }

  function toggle(link: string): void {
    const next = new Set(selected);
    if (!next.delete(link)) {
      next.add(link);
    }
    setSelected(next);
  }

  function handleImport(): void {
    void run(async () => {
      // Antes das partidas: e o nome declarado que diz de que lado se jogou.
      if (mine && undeclared) {
        onAccountChange(
          await client.updateProfile({ importNames: [...account.importNames, name] }),
        );
      }
      let done = 0;
      try {
        // Da mais antiga para a mais nova.
        for (const game of [...chosen].reverse()) {
          await client.importPgn({ pgn: game.pgn });
          done += 1;
          setFeedback({
            error: false,
            text: `Importando ${done} de ${chosen.length}...`,
          });
        }
        setFeedback({ error: false, text: `Partidas importadas: ${done}.` });
      } catch (failure) {
        const reason = failure instanceof ApiError ? ` ${failure.message}` : '';
        throw new RangeError(`Importadas ${done} de ${chosen.length}.${reason}`, {
          cause: failure,
        });
      } finally {
        if (done > 0) {
          onImported();
        }
      }
    });
  }

  return (
    <details className="profile-edit">
      <summary>
        <Icon name="open" />
        Importar do chess.com
        <Icon name="chevron" />
      </summary>

      <form className="choice-row" onSubmit={handleSearch}>
        <input
          placeholder="Usuário do chess.com"
          aria-label="Usuário do chess.com"
          maxLength={50}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
        <button type="submit" disabled={busy || username.trim() === ''}>
          Buscar
        </button>
      </form>

      {found === null ? null : (
        <>
          <div className="choice-row">
            <select
              className="text-input"
              aria-label="Mês"
              disabled={busy}
              value={found.month}
              onChange={(event) => {
                const month = event.target.value;
                void run(() => open(found.username, found.months, month));
              }}
            >
              {found.months.map((month) => (
                <option key={month} value={month}>
                  {`${month.slice(5)}/${month.slice(0, 4)}`}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || available.length === 0}
              onClick={() => setSelected(new Set(available.map((game) => game.link)))}
            >
              Marcar todas
            </button>
          </div>

          {available.length === 0 ? (
            <p className="panel-section-note">Nada de novo neste mês.</p>
          ) : (
            <ul className="chesscom-games">
              {available.map((game) => (
                <li key={game.link}>
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={selected.has(game.link)}
                      onChange={() => toggle(game.link)}
                    />
                    <span>
                      {game.white} × {game.black}
                    </span>
                    <span>{game.result}</span>
                    <span className="history-row-date">
                      {new Date(game.endedAt).toLocaleDateString('pt-BR')}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}

          {undeclared ? (
            <label className="choice-row">
              <input
                type="checkbox"
                checked={mine}
                onChange={(event) => setMine(event.target.checked)}
              />
              “{name}” sou eu (entra nos meus nomes do perfil)
            </label>
          ) : null}

          <button
            type="button"
            disabled={busy || chosen.length === 0}
            onClick={handleImport}
          >
            Importar {chosen.length === 0 ? '' : chosen.length}
          </button>
        </>
      )}

      {feedback !== null ? (
        <p className={feedback.error ? 'history-row-error' : 'pgn-feedback'}>
          {feedback.text}
        </p>
      ) : null}
    </details>
  );
}
