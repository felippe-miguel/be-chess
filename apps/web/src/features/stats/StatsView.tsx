/** Tela de estatisticas: vitorias, empates e derrotas das partidas salvas. */
import { useEffect, useState } from 'react';

import type { ApiClient, GameDto } from '../../services/api.js';
import { defaultStorage } from '../../services/storage.js';
import { computeStats, playerNames, type Tally } from './stats.js';

const MY_NAME_KEY = 'chesslab.statsName';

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

export function StatsView({ client, onBack }: { client: ApiClient; onBack(): void }) {
  const [games, setGames] = useState<GameDto[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosenName, setChosenName] = useState(() =>
    defaultStorage().getItem(MY_NAME_KEY),
  );

  useEffect(() => {
    listAllGames(client)
      .then(setGames)
      .catch(() => {
        setFailed(true);
      });
  }, [client]);

  const names = playerNames(games ?? []);
  const myName =
    chosenName !== null && names.includes(chosenName) ? chosenName : (names[0] ?? null);
  const stats = games === null ? null : computeStats(games, myName);
  const count =
    stats === null ? 0 : stats.total.wins + stats.total.draws + stats.total.losses;

  return (
    <div className="history-view">
      <header className="history-header">
        <h2>Estatísticas</h2>
        <button type="button" onClick={onBack}>
          Voltar às partidas
        </button>
      </header>

      {failed ? (
        <p className="history-error">Não foi possível carregar as partidas.</p>
      ) : null}
      {!failed && games === null ? <p className="history-empty">Carregando...</p> : null}

      {names.length > 0 ? (
        <label className="stats-name">
          Nas partidas importadas, você é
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

      {stats !== null && count === 0 ? (
        <p className="history-empty">
          Nenhuma partida terminada contra o computador ou importada ainda.
        </p>
      ) : null}

      {stats !== null && count > 0 ? (
        <>
          <TallyTable title="Resultado" rows={[stats.total]} />
          <TallyTable title="Por cor" rows={stats.byColor} />
          <TallyTable title="Por controle de tempo" rows={stats.byTimeControl} />
        </>
      ) : null}
    </div>
  );
}

function TallyTable({ title, rows }: { title: string; rows: readonly Tally[] }) {
  return (
    <table className="stats-table">
      <caption>{title}</caption>
      <thead>
        <tr>
          <th scope="col" />
          <th scope="col">Partidas</th>
          <th scope="col">Vitórias</th>
          <th scope="col">Empates</th>
          <th scope="col">Derrotas</th>
          <th scope="col">Aproveitamento</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, wins, draws, losses }) => {
          const total = wins + draws + losses;
          return (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{total}</td>
              <td>{wins}</td>
              <td>{draws}</td>
              <td>{losses}</td>
              <td>
                {total === 0
                  ? '—'
                  : `${String(Math.round((100 * (wins + draws / 2)) / total))}%`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
