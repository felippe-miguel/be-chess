/** Nome, Elo, capturas e relogio de um lado, acima ou abaixo do tabuleiro. */
import type { Color, Fen } from '@chesslab/chess-core';

import { formatClock, LOW_TIME_THRESHOLD_MS } from './clockDisplay.js';
import { materialSummary, type CapturablePiece } from './material.js';

// U+FE0E pede o desenho de texto: sem ele o peao vira emoji no Windows.
const GLYPHS: Record<CapturablePiece, string> = {
  p: '♟︎',
  b: '♝︎',
  n: '♞︎',
  r: '♜︎',
  q: '♛︎',
};

interface PlayerBarProps {
  color: Color;
  name: string;
  elo: number | null;
  clockMs: number | null;
  /** Relogio deste lado correndo agora. */
  isRunning: boolean;
  fen: Fen;
}

export function PlayerBar({ color, name, elo, clockMs, isRunning, fen }: PlayerBarProps) {
  const { captured, advantage } = materialSummary(fen, color);
  const capturedClass = color === 'w' ? 'captured-b' : 'captured-w';

  const clockClass = [
    'player-bar-clock',
    isRunning ? 'player-bar-clock-running' : null,
    clockMs !== null && clockMs < LOW_TIME_THRESHOLD_MS ? 'player-bar-clock-low' : null,
  ]
    .filter((part) => part !== null)
    .join(' ');

  return (
    <div className="player-bar">
      <div className="player-bar-info">
        <p className="player-bar-name">
          {name}
          {elo === null ? null : <span className="player-bar-elo"> ({elo})</span>}
        </p>
        <p className="player-bar-captured">
          {captured.map(({ piece, count }) => (
            <span key={piece} className={`captured-group ${capturedClass}`}>
              {GLYPHS[piece].repeat(count)}
            </span>
          ))}
          {advantage > 0 ? (
            <span className="player-bar-advantage">+{advantage}</span>
          ) : null}
        </p>
      </div>
      {clockMs === null ? null : (
        <span className={clockClass}>{formatClock(clockMs)}</span>
      )}
    </div>
  );
}
