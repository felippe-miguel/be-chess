/** Perfil: dados da conta, numeros, graficos e as ultimas partidas. */
import { useEffect, useState } from 'react';

import type { AccountDto, ApiClient, GameDto } from '../../services/api.js';
import { defaultStorage } from '../../services/storage.js';
import { GameSummary } from '../history/GameSummary.js';
import {
  accuracyHistory,
  classificationTotals,
  computeStats,
  playerNames,
} from '../stats/stats.js';
import { AccuracyChart } from './AccuracyChart.js';
import { MoveQuality } from './MoveQuality.js';
import { OutcomeBars } from './OutcomeBars.js';

const MY_NAME_KEY = 'chesslab.statsName';
const RECENT = 5;

/** O maximo que a API devolve por pagina. */
const PAGE_SIZE = 100;

async function listAllGames(client: ApiClient): Promise<GameDto[]> {
  const games: GameDto[] = [];
  for (;;) {
    const page = await client.listGames({ limit: PAGE_SIZE, offset: games.length });
    games.push(...page);
    if (page.length < PAGE_SIZE) {
      return games;
    }
  }
}

interface ProfileViewProps {
  client: ApiClient;
  account: AccountDto;
  onSignedOut(): void;
  onOpenGame(id: string): void;
  onOpenHistory(): void;
  onBack(): void;
}

export function ProfileView({
  client,
  account,
  onSignedOut,
  onOpenGame,
  onOpenHistory,
  onBack,
}: ProfileViewProps) {
  const [games, setGames] = useState<GameDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosenName, setChosenName] = useState(() =>
    defaultStorage().getItem(MY_NAME_KEY),
  );

  useEffect(() => {
    listAllGames(client)
      .then(setGames)
      .catch(() => {
        setError('Não foi possível carregar as partidas.');
      });
  }, [client]);

  function logout(): void {
    client.logout().then(onSignedOut, () => {
      setError('Não foi possível sair.');
    });
  }

  const names = playerNames(games ?? []);
  const myName =
    chosenName !== null && names.includes(chosenName) ? chosenName : (names[0] ?? null);
  const stats = computeStats(games ?? [], myName);
  const history = accuracyHistory(games ?? [], myName);
  const moveTotals = classificationTotals(games ?? [], myName);
  const { wins, draws, losses } = stats.total;
  const decided = wins + draws + losses;
  const average =
    history.reduce((sum, point) => sum + point.accuracy, 0) / history.length;
  const analyzed = games?.filter((game) => game.accuracy).length ?? 0;

  const tiles = [
    { label: 'Partidas salvas', value: String(games?.length ?? 0), tone: 'blue' },
    {
      label: 'Aproveitamento',
      value:
        decided === 0
          ? '—'
          : `${String(Math.round((100 * (wins + draws / 2)) / decided))}%`,
      tone: 'green',
    },
    {
      label: 'Precisão média',
      value: history.length === 0 ? '—' : `${String(Math.round(average))}%`,
      tone: 'yellow',
    },
    { label: 'Analisadas', value: String(analyzed), tone: 'purple' },
  ];

  return (
    <div className="history-view">
      <header className="history-header">
        <h2>Perfil</h2>
        <button type="button" onClick={onBack}>
          Voltar ao jogo
        </button>
      </header>

      <section className="profile-card profile-user">
        <span className="profile-avatar" aria-hidden="true">
          {account.email.charAt(0).toUpperCase()}
        </span>
        <strong>{account.email}</strong>
        {names.length > 0 ? (
          <label>
            Nas partidas importadas, você é{' '}
            <select
              value={myName ?? ''}
              onChange={(event) => {
                defaultStorage().setItem(MY_NAME_KEY, event.target.value);
                setChosenName(event.target.value);
              }}
            >
              {names.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button type="button" onClick={logout}>
          Sair
        </button>
      </section>

      {error !== null ? <p className="history-row-error">{error}</p> : null}
      {error === null && games === null ? (
        <p className="history-empty">Carregando...</p>
      ) : null}

      {games !== null ? (
        <>
          <dl className="stat-tiles">
            {tiles.map((tile) => (
              <div key={tile.label} className={`stat-tile stat-tile-${tile.tone}`}>
                <dt>{tile.label}</dt>
                <dd>{tile.value}</dd>
              </div>
            ))}
          </dl>

          {decided > 0 ? (
            <section className="profile-card">
              <h3>Resultados</h3>
              <OutcomeBars groups={[[stats.total], stats.byColor, stats.byTimeControl]} />
            </section>
          ) : (
            <p className="history-empty">
              Nenhuma partida terminada online, contra o computador ou importada ainda.
            </p>
          )}

          {history.length > 1 ? (
            <section className="profile-card">
              <h3>Evolução da precisão</h3>
              <AccuracyChart points={history} onOpenGame={onOpenGame} />
            </section>
          ) : null}

          {moveTotals.games > 0 ? (
            <section className="profile-card">
              <h3>Seus lances</h3>
              <MoveQuality totals={moveTotals} />
            </section>
          ) : null}

          <section className="profile-card">
            <h3>Últimas partidas</h3>
            <ul className="history-list">
              {games.slice(0, RECENT).map((game) => (
                <li key={game.id} className="history-row">
                  <div className="history-row-info">
                    <GameSummary game={game} />
                  </div>
                  <button type="button" onClick={() => onOpenGame(game.id)}>
                    Abrir
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={onOpenHistory}>
              Ver histórico completo
            </button>
          </section>
        </>
      ) : null}
    </div>
  );
}
