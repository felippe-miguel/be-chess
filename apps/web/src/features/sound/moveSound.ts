/**
 * Decide QUAL som um lance deve tocar. Funcao pura, sem Web Audio e sem
 * React: a sintese do audio vive em `soundPlayer.ts` e o disparo, em
 * `useMoveSounds.ts` (ADR-008 — logica delicada de UI sai do React e vira
 * modulo puro testavel em Node).
 */
import type { AppliedMove } from '@chesslab/chess-core';

export type SoundId = 'move' | 'capture' | 'castle' | 'promote' | 'check' | 'game-end';

/**
 * Nome em portugues de cada som, para o bloco "Som" da barra lateral. Mora
 * aqui, e nao no componente, porque e o registro canonico dos sons que
 * existem: um `SoundId` novo quebra o typecheck deste objeto ate ganhar
 * rotulo. A ordem das chaves e a ordem dos botoes na tela.
 */
export const SOUND_LABELS: Record<SoundId, string> = {
  move: 'Lance',
  capture: 'Captura',
  castle: 'Roque',
  promote: 'Promocao',
  check: 'Xeque',
  'game-end': 'Fim de partida',
};

/**
 * A ordem das verificacoes E o contrato: um lance pode ser varias coisas ao
 * mesmo tempo (promover capturando e dando xeque-mate) e so toca um som. Do
 * mais decisivo para o menos:
 *
 * 1. fim de partida — xeque-mate, afogamento, qualquer empate;
 * 2. xeque — a informacao mais urgente para quem vai jogar a seguir;
 * 3. promocao, roque, captura — eventos "especiais" do lance em si;
 * 4. lance comum.
 *
 * `gameOver` vem do snapshot DEPOIS do lance, e nao de `move.isCheckmate`,
 * porque afogamento e empate tambem terminam a partida sem xeque-mate.
 */
export function soundForMove(move: AppliedMove, gameOver: boolean): SoundId {
  if (gameOver) {
    return 'game-end';
  }
  if (move.isCheck) {
    return 'check';
  }
  if (move.promotion !== undefined) {
    return 'promote';
  }
  if (move.isCastle) {
    return 'castle';
  }
  if (move.isCapture) {
    return 'capture';
  }
  return 'move';
}

/**
 * Som da posicao EXIBIDA num `viewPly` — o que toca ao navegar a partida no
 * review (setas, clique na lista de lances, ir para o inicio/fim).
 *
 * A regra e "som do lance que produziu o que esta na tela", e nao "som do
 * lance atravessado": voltar de 5 para 4 toca o lance 4, o mesmo que tocaria
 * clicando no lance 4 na lista. Pular varios plies de uma vez cai na mesma
 * regra sem caso especial, e navegar para tras nunca re-toca o lance que o
 * usuario acabou de desfazer visualmente.
 *
 * `null` no ply 0: a posicao inicial nao foi produzida por lance nenhum.
 *
 * `game-end` so vale no fim do historico — no meio da partida o jogo ainda
 * nao tinha acabado, entao `isGameOver` nao pode contaminar o lance exibido.
 */
export function soundForPly(
  history: readonly AppliedMove[],
  viewPly: number,
  isGameOver: boolean,
): SoundId | null {
  const move = viewPly > 0 ? history[viewPly - 1] : undefined;
  if (move === undefined) {
    return null;
  }
  return soundForMove(move, isGameOver && viewPly === history.length);
}
