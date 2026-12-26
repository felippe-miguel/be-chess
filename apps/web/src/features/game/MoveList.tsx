/**
 * Lista de lances em estilo PGN. Cada lance e um botao que navega para
 * aquele ply via `goToPly`; a celula correspondente ao `viewPly` atual e
 * destacada e rolada para a vista automaticamente.
 *
 * Quando o review ja classificou um lance, o selo da categoria aparece antes do
 * SAN. Sem review, a lista continua exatamente como antes.
 */
import { useEffect, useRef } from 'react';

import type { AppliedMove } from '@bechess/chess-core';

import { withFigurines } from '../review/candidates.js';
import {
  CLASSIFICATION_DISPLAY,
  type MoveClassification,
} from '../review/classification.js';
import { ClassificationIcon } from '../review/ClassificationIcon.js';
import { groupMovesByTurn } from './moveResolution.js';

interface MoveListProps {
  history: AppliedMove[];
  viewPly: number;
  goToPly: (ply: number) => void;
  /** Classificacao por ply; vazio enquanto o review nao rodou. */
  classifications?: ReadonlyMap<number, MoveClassification>;
}

export function MoveList({ history, viewPly, goToPly, classifications }: MoveListProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [viewPly]);

  if (history.length === 0) {
    return (
      <div className="move-list move-list-empty">
        <p>Nenhum lance ainda.</p>
      </div>
    );
  }

  const rows = groupMovesByTurn(history);

  function renderMoveButton(move: AppliedMove) {
    const isActive = move.ply === viewPly;
    const classification = classifications?.get(move.ply);
    const display =
      classification === undefined ? null : CLASSIFICATION_DISPLAY[classification];
    return (
      <button
        type="button"
        ref={isActive ? activeRef : null}
        className={isActive ? 'move-cell move-cell-active' : 'move-cell'}
        onClick={() => {
          goToPly(move.ply);
        }}
      >
        {classifications === undefined || classifications.size === 0 ? null : (
          <span
            className={
              classification === undefined
                ? 'move-mark'
                : `move-mark class-badge class-badge-${classification}`
            }
            title={display?.label}
            aria-label={display?.label}
          >
            {classification === undefined ? null : (
              <ClassificationIcon classification={classification} />
            )}
          </span>
        )}
        {withFigurines(move.san, move.color)}
      </button>
    );
  }

  return (
    <div className="move-list">
      <button
        type="button"
        ref={viewPly === 0 ? activeRef : null}
        className={
          viewPly === 0 ? 'move-row-initial move-cell-active' : 'move-row-initial'
        }
        onClick={() => {
          goToPly(0);
        }}
      >
        Posição inicial
      </button>
      <table className="move-table">
        <tbody>
          {rows.map((row) => (
            <tr key={row.moveNumber}>
              <td className="move-number">{row.moveNumber}.</td>
              <td>{row.white !== undefined ? renderMoveButton(row.white) : null}</td>
              <td>{row.black !== undefined ? renderMoveButton(row.black) : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
