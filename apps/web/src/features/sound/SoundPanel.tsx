/**
 * Bloco "Som" da barra lateral: liga/desliga e deixa ouvir cada som sem ter
 * de forcar a posicao no tabuleiro (promover, rocar e dar xeque-mate so para
 * conferir o audio era o caminho antes disto).
 *
 * Os botoes chamam `playSound` direto, sem passar por `soundForMove`: aqui a
 * pergunta e "como este som soa", nao "que som este lance merece".
 */
import { SOUND_LABELS, type SoundId } from './moveSound.js';
import { playSound } from './soundPlayer.js';

interface SoundPanelProps {
  soundEnabled: boolean;
  onSoundEnabledChange: (enabled: boolean) => void;
}

export function SoundPanel({ soundEnabled, onSoundEnabledChange }: SoundPanelProps) {
  return (
    <div className="sound-panel">
      <label className="review-toggle">
        <input
          type="checkbox"
          checked={soundEnabled}
          onChange={(event) => {
            onSoundEnabledChange(event.target.checked);
          }}
        />
        Som das pecas
      </label>
      <p className="panel-section-note">
        Ouvir cada som. Os botoes tocam mesmo com o som desligado — sao para conferir o
        timbre, nao para jogar.
      </p>
      <div className="sound-panel-buttons">
        {(Object.keys(SOUND_LABELS) as SoundId[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              playSound(id);
            }}
          >
            {SOUND_LABELS[id]}
          </button>
        ))}
      </div>
    </div>
  );
}
