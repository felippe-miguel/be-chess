/**
 * Um exercicio no tabuleiro: tentar, dica, ver a solucao, proximo. Montado com
 * `key` por exercicio, entao o estado comeca limpo em cada um.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { parseUci, type AppliedMove } from '@chesslab/chess-core';

import { readSoundEnabled } from '../../services/soundPreference.js';
import { BoardPanel } from '../game/BoardPanel.js';
import { PromotionDialog } from '../game/PromotionDialog.js';
import { useChessGame } from '../game/useChessGame.js';
import { useMoveSounds } from '../sound/useMoveSounds.js';
import { judgeMove, solverColor, type Exercise } from './exercise.js';

type Phase = 'solving' | 'wrong' | 'reply' | 'revealing' | 'solved' | 'revealed';

const STATUS: Readonly<Record<Phase, string>> = {
  solving: 'Encontre o melhor lance.',
  wrong: 'Não foi esse.',
  reply: 'Certo! Continue.',
  revealing: 'Veja a solução.',
  solved: 'Resolvido!',
  revealed: 'Essa era a solução.',
};

interface ExerciseViewProps {
  exercise: Exercise;
  title: string;
  /** Chamado uma vez: `true` so se acertar de primeira e sem dica. */
  onResult(solved: boolean): void;
  onNext(): void;
  /** Aparece depois de resolver ou desistir; recebe o ultimo lance do tabuleiro. */
  explain?(move: AppliedMove): ReactNode;
  children?: ReactNode;
}

export function ExerciseView({
  exercise,
  title,
  onResult,
  onNext,
  explain,
  children,
}: ExerciseViewProps) {
  const game = useChessGame();
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<Phase>('solving');
  const [failed, setFailed] = useState(false);
  const [hinted, setHinted] = useState(false);
  const recorded = useRef(false);
  const color = solverColor(exercise);

  useMoveSounds({
    history: game.history,
    viewPly: game.viewPly,
    isGameOver: game.snapshot.isGameOver,
    enabled: readSoundEnabled(),
  });

  function record(solved: boolean): void {
    if (!recorded.current) {
      recorded.current = true;
      onResult(solved);
    }
  }

  useEffect(() => {
    game.loadHistory(exercise.fen, exercise.setup);
    game.setOrientation(color === 'w' ? 'white' : 'black');
  }, []);

  const played = game.history.length - exercise.setup.length;

  // Julga o lance que acabou de entrar no historico.
  useEffect(() => {
    const move = game.history.at(-1);
    if (phase !== 'solving' || move === undefined || played !== step + 1) {
      return;
    }
    const verdict = judgeMove(exercise, step, move.fenBefore, move.uci);
    if (verdict === 'wrong') {
      record(false);
      setFailed(true);
      setPhase('wrong');
    } else if (verdict === 'solved') {
      record(true);
      setPhase('solved');
    } else {
      setPhase('reply');
    }
  }, [game.history]);

  // O que o tabuleiro faz sozinho, com uma pausa para dar para ver.
  useEffect(() => {
    let action: (() => void) | null = null;
    if (phase === 'wrong') {
      action = () => {
        game.undo();
        setPhase('solving');
      };
    } else if (phase === 'reply') {
      action = () => {
        game.applyUci(exercise.solution[step + 1] ?? '');
        setStep(step + 2);
        setPhase('solving');
      };
    } else if (phase === 'revealing') {
      const next = exercise.solution[played];
      action =
        next === undefined
          ? () => setPhase('revealed')
          : () => {
              game.applyUci(next);
            };
    }
    if (action === null) {
      return;
    }
    const timer = setTimeout(action, 600);
    return () => {
      clearTimeout(timer);
    };
  }, [phase, game.history]);

  function hint(): void {
    const from = parseUci(exercise.solution[step] ?? '')?.from;
    if (from !== undefined && game.selectedSquare !== from) {
      game.selectSquare(from);
    }
    record(false);
    setHinted(true);
  }

  const done = phase === 'solved' || phase === 'revealed';
  const lastMove = game.history.at(-1);

  return (
    <div className="game-view">
      <div className="board-column">
        <BoardPanel
          game={game}
          canHumanMove={(side) => phase === 'solving' && side === color}
        />
      </div>
      <div className="profile-card study-panel">
        <h3>{title}</h3>
        <p>Você joga de {color === 'w' ? 'brancas' : 'pretas'}.</p>
        {children}
        <p role="status">
          <strong>
            {phase === 'solving' && failed
              ? 'Não foi esse. Tente de novo.'
              : phase === 'solved' && (failed || hinted)
                ? 'Certo! Só conta como resolvido se acertar de primeira, sem dica.'
                : STATUS[phase]}
          </strong>
        </p>
        <div className="choice-row">
          {done ? null : (
            <>
              <button type="button" disabled={phase !== 'solving'} onClick={hint}>
                Dica
              </button>
              <button
                type="button"
                disabled={phase !== 'solving'}
                onClick={() => {
                  record(false);
                  setPhase('revealing');
                }}
              >
                Ver solução
              </button>
            </>
          )}
          <button type="button" onClick={onNext}>
            Próximo
          </button>
        </div>
        {done && lastMove !== undefined ? explain?.(lastMove) : null}
      </div>
      {game.pendingPromotion !== null ? (
        <PromotionDialog
          color={game.snapshot.turn}
          onSelect={game.confirmPromotion}
          onCancel={game.cancelPromotion}
        />
      ) : null}
    </div>
  );
}
