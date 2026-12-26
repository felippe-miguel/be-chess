/** Cabecalho da analise: que partida e esta e o que se faz com ela. */
import { useState, type ReactNode } from 'react';

import { Icon, IconButton } from '../ui/Icon.js';

export interface GameHeaderProps {
  onBack: () => void;
  /** Desfecho por extenso; `null` com a partida em andamento. */
  outcome: string | null;
  /** Ritmo e data, quando a partida esta salva. */
  details: readonly string[];
  pgn: string;
  /** Link para quem tem conta assistir; `null` enquanto nao ha o que mostrar. */
  shareUrl: string | null;
}

export function GameHeader({
  onBack,
  outcome,
  details,
  pgn,
  shareUrl,
  children,
}: GameHeaderProps & { children: ReactNode }) {
  const [feedback, setFeedback] = useState<string | null>(null);

  function copy(text: string, done: string): void {
    const fail = () => {
      // Sem area de transferencia (HTTP fora do localhost): copia na mao.
      window.prompt('Copie o texto:', text);
    };
    if (navigator.clipboard === undefined) {
      fail();
      return;
    }
    navigator.clipboard.writeText(text).then(() => {
      setFeedback(done);
      setTimeout(() => setFeedback(null), 2000);
    }, fail);
  }

  return (
    <header className="analysis-head">
      <IconButton icon="back" label="Fechar a análise" onClick={onBack} />
      <div className="analysis-title">
        <h2>Análise da partida</h2>
        <p>
          {outcome === null ? null : <span className="analysis-outcome">{outcome}</span>}
          {details.map((detail) => (
            <span key={detail}>{detail}</span>
          ))}
        </p>
      </div>
      <div className="analysis-actions">
        {feedback === null ? null : <span className="pgn-feedback">{feedback}</span>}
        <button type="button" onClick={() => copy(pgn, 'PGN copiado!')}>
          <Icon name="copy" />
          PGN
        </button>
        {shareUrl === null ? null : (
          <button
            type="button"
            title="Copia o link para outro jogador com conta assistir"
            onClick={() => copy(shareUrl, 'Link copiado!')}
          >
            <Icon name="share" />
            Compartilhar
          </button>
        )}
        {children}
      </div>
    </header>
  );
}
