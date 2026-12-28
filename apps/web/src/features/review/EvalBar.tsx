/**
 * Barra vertical de vantagem ao lado do tabuleiro.
 *
 * E a leitura do grafico de avaliacao na posicao que esta na tela: mesma
 * analise, mesmo `ply`, mesma escala (ver `evalBarWhiteShare`). Segue a
 * orientacao do tabuleiro — o lado que esta embaixo no tabuleiro fica
 * embaixo na barra —, senao a barra contaria a vantagem ao contrario para
 * quem joga de pretas.
 *
 * Renderizada sempre, mesmo sem analise: se ela aparecesse e desaparecesse,
 * o tabuleiro mudaria de tamanho ao rodar o review (a largura dele e
 * calculada a partir da coluna, ver `styles/legacy.css`). Sem analise ela fica
 * neutra e sem numero, em vez de insinuar um equilibrio que ninguem
 * calculou.
 *
 * Pelo mesmo motivo ela nao esvazia entre um lance e a avaliacao dele: com o
 * review ao vivo isso era uma piscada por lance. Enquanto a analise da
 * posicao exibida nao chega, mostra a anterior atenuada (`isStale`, ver
 * `evalBarReading`).
 *
 * No modo Mentor ela vai sem numero (`showValue`): quem esta melhor, em
 * palavras, sem centipeoes.
 */
import type { Orientation } from '../game/useChessGame.js';
import { evalBarWhiteShare, formatEvaluation } from './reviewModel.js';

interface EvalBarProps {
  /** Avaliacao da posicao exibida, ponto de vista das brancas; `null` sem analise. */
  cpWhitePov: number | null;
  /** `true` quando o numero e da posicao anterior — a atual ainda esta sendo medida. */
  isStale?: boolean;
  orientation: Orientation;
  showValue?: boolean;
}

/** Abaixo disto, em centipeoes, ninguem esta melhor o bastante para se dizer. */
const BALANCED_CP = 100;

function advantageText(cpWhitePov: number): string {
  if (Math.abs(cpWhitePov) < BALANCED_CP) {
    return 'Posição equilibrada';
  }
  return cpWhitePov > 0 ? 'Vantagem das brancas' : 'Vantagem das pretas';
}

export function EvalBar({
  cpWhitePov,
  isStale = false,
  orientation,
  showValue = true,
}: EvalBarProps) {
  if (cpWhitePov === null) {
    return (
      <div
        className="eval-bar eval-bar-empty"
        aria-hidden="true"
        title="Rode o review para ver a avaliação"
      />
    );
  }

  const whiteShare = evalBarWhiteShare(cpWhitePov);
  const text = formatEvaluation(cpWhitePov);
  // A fatia das brancas cresce a partir do lado delas: embaixo com o
  // tabuleiro na orientacao normal, em cima com o tabuleiro girado.
  const whiteAtBottom = orientation === 'white';
  // O numero fica na ponta de quem esta na frente — que, por definicao, e a
  // ponta com pelo menos metade da barra, logo ha espaco e contraste
  // garantidos (quem lidera ocupa >= 50%).
  const whiteLeading = cpWhitePov >= 0;
  const labelAtBottom = whiteLeading ? whiteAtBottom : !whiteAtBottom;

  const barClass = [
    'eval-bar',
    whiteAtBottom ? null : 'eval-bar-flipped',
    isStale ? 'eval-bar-stale' : null,
  ]
    .filter((part) => part !== null)
    .join(' ');
  const valueClass = [
    'eval-bar-value',
    labelAtBottom ? 'eval-bar-value-bottom' : 'eval-bar-value-top',
    whiteLeading ? 'eval-bar-value-on-white' : 'eval-bar-value-on-black',
  ].join(' ');

  const reading = showValue
    ? `${text} (ponto de vista das brancas)`
    : advantageText(cpWhitePov);
  const title = isStale
    ? `${showValue ? text : reading} na posição anterior — analisando a atual`
    : reading;
  let label = title;
  if (showValue) {
    label = isStale
      ? `Avaliação da posição anterior: ${text} para as brancas; analisando a atual`
      : `Avaliação da posição: ${text} para as brancas`;
  }

  return (
    <div className={barClass} role="img" aria-label={label} title={title}>
      <div
        className="eval-bar-white"
        style={{ height: `${String(whiteShare * 100)}%` }}
      />
      {showValue ? <span className={valueClass}>{text}</span> : null}
    </div>
  );
}
