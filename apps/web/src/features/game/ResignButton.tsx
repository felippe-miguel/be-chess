/** Desistir em dois cliques: o primeiro so pede confirmacao. */
import { useState } from 'react';

export function ResignButton({ onResign }: { onResign: () => void }) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => {
          setConfirming(true);
        }}
      >
        Desistir
      </button>
    );
  }

  return (
    <>
      <button type="button" className="history-row-danger" onClick={onResign}>
        Confirmar desistencia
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
