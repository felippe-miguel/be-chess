/** Desistir em dois cliques: o primeiro so pede confirmacao. */
import { useState } from 'react';

import { Icon } from '../ui/Icon.js';

export function ResignButton({ onResign }: { onResign: () => void }) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        className="game-resign"
        onClick={() => {
          setConfirming(true);
        }}
      >
        <Icon name="flag" />
        Desistir
      </button>
    );
  }

  return (
    <>
      <button type="button" className="history-row-danger" onClick={onResign}>
        Confirmar desistência
      </button>
      <button
        type="button"
        onClick={() => {
          setConfirming(false);
        }}
      >
        Cancelar
      </button>
    </>
  );
}
