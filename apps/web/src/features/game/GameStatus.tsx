/**
 * Mostra de quem e a vez, indicador de xeque, o desfecho da partida quando
 * terminada, e um aviso claro quando o usuario esta navegando pelo historico
 * em modo somente-leitura.
 */
import type { GameStateSnapshot } from '@chesslab/chess-core';

import { describeOutcome } from './moveResolution.js';

interface GameStatusProps {
  snapshot: GameStateSnapshot;
  viewPly: number;
  historyLength: number;
  isLive: boolean;
  goToLive: () => void;
  /**
   * Fim de partida que o tabuleiro local nao enxerga: queda de bandeira ou
   * resultado declarado no PGN importado. Tem prioridade sobre o desfecho local
   * (`describeOutcome`). `null`/`undefined` = nenhum dos dois.
   */
  remoteOutcome?: string | null;
  /** "alice × bob" numa partida importada com nomes. */
  players?: string | null;
  /** Um lance no tabuleiro comeca uma linha alternativa. */
  canExplore?: boolean;
  /** Presente enquanto o tabuleiro mostra uma linha alternativa. */
  onExitVariation?: (() => void) | null;
}

export function GameStatus({
  snapshot,
  viewPly,
  historyLength,
  isLive,
  goToLive,
  remoteOutcome,
  players,
  canExplore = false,
  onExitVariation = null,
}: GameStatusProps) {
  const outcome = remoteOutcome ?? describeOutcome(snapshot);
  const turnText = snapshot.turn === 'w' ? 'Vez das brancas' : 'Vez das pretas';

  return (
    <div className="game-status">
      {players ? <p className="game-status-players">{players}</p> : null}
      {outcome !== null ? (
        <p className="game-status-outcome">{outcome}</p>
      ) : (
        <p className="game-status-turn">
          {turnText}
          {snapshot.isCheck ? <span className="check-badge">Xeque!</span> : null}
        </p>
      )}
      {onExitVariation !== null ? (
        <div className="history-banner">
          <span>Linha alternativa — a partida nao muda</span>
          <button type="button" onClick={onExitVariation}>
            Voltar a partida
          </button>
        </div>
      ) : !isLive ? (
        <div className="history-banner">
          <span>
            Visualizando o lance {viewPly} de {historyLength} —{' '}
            {canExplore ? 'jogue um lance para explorar' : 'somente leitura'}
          </span>
          <button type="button" onClick={goToLive}>
            Voltar ao lance atual
          </button>
        </div>
      ) : null}
    </div>
  );
}
