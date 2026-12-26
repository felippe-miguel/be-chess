/**
 * Mostra de quem e a vez, indicador de xeque, o desfecho da partida quando
 * terminada, e um aviso claro quando o usuario esta navegando pelo historico
 * em modo somente-leitura.
 */
import type { GameStateSnapshot } from '@bechess/chess-core';

import thinkingCat from '../../assets/athena-question.png';
import calmCat from '../../assets/athena.png';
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
  /** Um lance no tabuleiro comeca uma linha alternativa. */
  canExplore?: boolean;
  /** Presente enquanto o tabuleiro mostra uma linha alternativa. */
  onExitVariation?: (() => void) | null;
  /** E a vez de quem esta olhando: `null` quando ninguem aqui pode jogar. */
  move?: { title: string | null; hint: string } | null;
  /** A Athena no canto do bloco, pensativa enquanto o computador pensa. */
  mascot?: 'calm' | 'thinking' | null;
}

export function GameStatus({
  snapshot,
  viewPly,
  historyLength,
  isLive,
  goToLive,
  remoteOutcome,
  canExplore = false,
  onExitVariation = null,
  move = null,
  mascot = null,
}: GameStatusProps) {
  const outcome = remoteOutcome ?? describeOutcome(snapshot);
  const turnText = snapshot.turn === 'w' ? 'Vez das brancas' : 'Vez das pretas';

  return (
    <div className="game-status">
      <div className="game-status-head">
        <span
          className={`game-status-dot${
            outcome !== null
              ? ' game-status-dot-over'
              : move === null
                ? ''
                : ' game-status-dot-play'
          }`}
          aria-hidden="true"
        />
        <div className="game-status-text">
          {outcome !== null ? (
            <p className="game-status-outcome">{outcome}</p>
          ) : (
            <>
              <p className="game-status-turn">
                {move?.title ?? turnText}
                {snapshot.isCheck ? <span className="check-badge">Xeque!</span> : null}
              </p>
              {move === null ? null : <p className="game-status-hint">{move.hint}</p>}
            </>
          )}
        </div>
        {mascot === null ? null : (
          <img
            className="game-status-mascot"
            src={mascot === 'thinking' ? thinkingCat : calmCat}
            alt=""
          />
        )}
      </div>
      {onExitVariation !== null ? (
        <div className="history-banner">
          <span>Linha alternativa — a partida não muda</span>
          <button type="button" onClick={onExitVariation}>
            Voltar à partida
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
