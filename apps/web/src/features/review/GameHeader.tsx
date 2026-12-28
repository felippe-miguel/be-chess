/** Cabecalho da analise: que partida e esta e o que se faz com ela. */
import { useState, type ReactNode } from 'react';

import { IconButton } from '../ui/Icon.js';
import { ModeSwitch } from './ModeSwitch.js';
import type { ClassificationMode } from './moveLabel.js';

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
  mode,
  onModeChange,
  children,
}: GameHeaderProps & {
  mode: ClassificationMode;
  onModeChange: (mode: ClassificationMode) => void;
  children: ReactNode;
}) {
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
        <ModeSwitch mode={mode} onModeChange={onModeChange} />
        <IconButton
          icon="download"
          label="Copiar PGN"
          onClick={() => copy(pgn, 'PGN copiado!')}
        />
        {shareUrl === null ? null : (
          <IconButton
            icon="share"
            label="Compartilhar: copia o link para outro jogador com conta assistir"
            onClick={() => copy(shareUrl, 'Link copiado!')}
          />
        )}
        {children}
      </div>
    </header>
  );
}
