/** Resumo de uma partida salva, usado no historico e no perfil. */
import type { GameDto } from '../../services/api.js';
import { gameOrigin, playedAt } from './gameOrigin.js';
import { describeOpponent, describeResult, formatPlayedAt } from './historyRows.js';

export function GameSummary({ game }: { game: GameDto }) {
  const origin = gameOrigin(game);
  return (
    <>
      <span className="history-row-date">{formatPlayedAt(playedAt(game))}</span>
      <span className="history-row-opponent">{describeOpponent(game)}</span>
      <span className="history-row-result">{describeResult(game)}</span>
      {origin !== null ? (
        <span className={`origin-badge origin-${origin.toLowerCase().replace('.', '')}`}>
          {origin}
        </span>
      ) : null}
      {game.accuracy ? (
        <span
          className="analysis-badge"
          title="Analisada: precisão das brancas e das pretas"
        >
          ★ {Math.round(game.accuracy.white)}% × {Math.round(game.accuracy.black)}%
        </span>
      ) : null}
    </>
  );
}
