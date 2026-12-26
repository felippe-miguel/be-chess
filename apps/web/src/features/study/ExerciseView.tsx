/**
 * Um exercicio no tabuleiro: tentar, dica, ver a solucao, proximo. Montado com
 * `key` por exercicio, entao o estado comeca limpo em cada um.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { parseUci, type AppliedMove } from '@bechess/chess-core';

import bookIcon from '../../assets/nav/book.png';
import happyCat from '../../assets/study/athena-happy.png';
import bulb from '../../assets/study/bulb.png';
import thinkingCat from '../../assets/study/athena-thinking.png';
import { readSoundEnabled } from '../../services/soundPreference.js';
import { BoardPanel } from '../game/BoardPanel.js';
import { PromotionDialog } from '../game/PromotionDialog.js';
import { useChessGame } from '../game/useChessGame.js';
import { useMoveSounds } from '../sound/useMoveSounds.js';
import { Icon } from '../ui/Icon.js';
import { judgeMove, solverColor, type Exercise } from './exercise.js';
import { exerciseFeedback, type Phase } from './exerciseFeedback.js';

interface ExerciseViewProps {
  exercise: Exercise;
  title: string;
  /** Desenho no quadro ao lado do titulo. */
  badge: string;
  back: { label: string; onClick(): void };
  /** Acima da resposta. So o que nao muda durante o exercicio. */
  context?: ReactNode;
  /** Abaixo dos botoes. */
  footer?: ReactNode;
  /** Chamado uma vez: `true` so se acertar de primeira e sem dica. */
  onResult(solved: boolean): void;
  onNext(): void;
  /** Aparece depois de resolver ou desistir; recebe o ultimo lance do tabuleiro. */
  explain?(move: AppliedMove): ReactNode;
}

export function ExerciseView({
  exercise,
  title,
  badge,
  back,
  context,
  footer,
  onResult,
  onNext,
  explain,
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
  const feedback = exerciseFeedback(phase, failed, hinted);

  return (
    <div className="exercise">
      <div className="profile-card exercise-board">
        <BoardPanel
          game={game}
          canHumanMove={(side) => phase === 'solving' && side === color}
        />
      </div>
      <div className="profile-card exercise-panel">
        <header>
          <span className="study-badge">
            <img src={badge} alt="" />
          </span>
          <div>
            <h3>{title}</h3>
            <p>Você joga de {color === 'w' ? 'brancas' : 'pretas'}.</p>
          </div>
        </header>
        {context}

        <div className={`exercise-feedback exercise-${feedback.tone}`} role="status">
          <img src={feedback.tone === 'good' ? happyCat : thinkingCat} alt="" />
          <div>
            <strong>{feedback.title}</strong>
            <p>{feedback.text}</p>
          </div>
        </div>

        {/* Os tres ficam sempre no lugar: botao que some move os outros. */}
        <div className="exercise-actions">
          <button type="button" disabled={done || phase !== 'solving'} onClick={hint}>
            <img src={bulb} alt="" />
            Dica
          </button>
          <button
            type="button"
            disabled={done || phase !== 'solving'}
            onClick={() => {
              record(false);
              setPhase('revealing');
            }}
          >
            <img src={bookIcon} alt="" />
            Ver solução
          </button>
          <button type="button" className="study-primary" onClick={onNext}>
            <Icon name="play" />
            Próximo
          </button>
        </div>
        {done && lastMove !== undefined ? explain?.(lastMove) : null}

        <footer>
          <button type="button" className="exercise-back" onClick={back.onClick}>
            <Icon name="back" />
            {back.label}
          </button>
          {footer}
        </footer>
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
