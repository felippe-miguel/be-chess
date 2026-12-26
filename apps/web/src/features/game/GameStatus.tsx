/** Mostra de quem e a vez, o xeque e o desfecho da partida. */
import type { GameStateSnapshot } from '@bechess/chess-core';

import thinkingCat from '../../assets/athena-question.png';
import calmCat from '../../assets/athena.png';
import { describeOutcome } from './moveResolution.js';

interface GameStatusProps {
  snapshot: GameStateSnapshot;
  /**
   * Fim de partida que o tabuleiro local nao enxerga: queda de bandeira ou
   * resultado declarado no PGN importado. Tem prioridade sobre o desfecho local
   * (`describeOutcome`). `null`/`undefined` = nenhum dos dois.
   */
  remoteOutcome?: string | null;
  /** Presente enquanto o tabuleiro mostra uma linha alternativa. */
  onExitVariation?: (() => void) | null;
  /** E a vez de quem esta olhando: `null` quando ninguem aqui pode jogar. */
  move?: { title: string | null; hint: string } | null;
  /** A Athena no canto do bloco, pensativa enquanto o computador pensa. */
  mascot?: 'calm' | 'thinking' | null;
}

export function GameStatus({
  snapshot,
  remoteOutcome,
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
      {/* So a linha alternativa tem aviso: navegar o historico nao pode mover os
          botoes de baixo. */}
      {onExitVariation !== null ? (
        <div className="history-banner">
          <span>Linha alternativa — a partida não muda</span>
          <button type="button" onClick={onExitVariation}>
            Voltar à partida
          </button>
        </div>
      ) : null}
    </div>
  );
}
