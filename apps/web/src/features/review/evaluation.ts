/**
 * Normalizacao de avaliacoes da engine e calculo de Centipawn Loss.
 *
 * Nada aqui conhece React, engine ou HTTP: e o nucleo calculavel do review,
 * testado em Node (ADR-008). O protocolo UCI reporta a avaliacao sempre do
 * ponto de vista de quem tem a vez; toda funcao que recebe um `EngineScore`
 * cru exige explicitamente o lado que joga, porque adivinhar isso pela
 * paridade do ply e a fonte classica de bug de sinal (ADR-005).
 */
import type { Color, Fen } from '@chesslab/chess-core';
import type { EngineScore } from '@chesslab/chess-engine';

/**
 * Valor em centipeoes atribuido a um mate. Bem acima de qualquer vantagem
 * material possivel, para que "mate em 5" sempre valha mais que "+30 peoes".
 */
export const MATE_SCORE_CP = 100_000;

/**
 * Teto usado ao comparar duas avaliacoes. Sem ele, um erro que troca "mate em
 * 3" por "+8 peoes" produziria um CPL na casa das dezenas de milhares e
 * dominaria qualquer media. Tambem e o limite do grafico.
 */
export const EVAL_CLAMP_CP = 1_000;

/** Lado que tem a vez na posicao, lido do proprio FEN (campo 2). */
export function sideToMoveFromFen(fen: Fen): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

/**
 * Converte um `EngineScore` cru para centipeoes do ponto de vista das
 * brancas (ADR-005: positivo = brancas melhor).
 *
 * Mate vira um valor grande e monotonico: quanto mais perto o mate, maior o
 * modulo. `mate 0` e a posicao em que quem tem a vez ja esta matado.
 */
export function toWhitePovCp(score: EngineScore, sideToMove: Color): number {
  const fromMoverPov =
    score.type === 'cp'
      ? score.value
      : score.value === 0
        ? -MATE_SCORE_CP
        : Math.sign(score.value) * (MATE_SCORE_CP - Math.abs(score.value));

  const whitePov = sideToMove === 'w' ? fromMoverPov : -fromMoverPov;
  // `-0` vazaria para o grafico e para a formatacao; posicao equilibrada e 0.
  return whitePov === 0 ? 0 : whitePov;
}

/** Limita a avaliacao a `EVAL_CLAMP_CP`, preservando o sinal. */
export function clampCp(cp: number): number {
  if (cp > EVAL_CLAMP_CP) {
    return EVAL_CLAMP_CP;
  }
  if (cp < -EVAL_CLAMP_CP) {
    return -EVAL_CLAMP_CP;
  }
  return cp;
}

/**
 * Centipawn Loss de um lance: quanto a avaliacao piorou **para quem jogou**,
 * com piso em 0 (lance que melhora a propria posicao nao tem perda — a
 * melhora so existe porque a engine analisa com profundidade finita).
 *
 * Recebe as duas avaliacoes na convencao das brancas e normaliza para a
 * perspectiva do jogador aqui, no consumo (ADR-005).
 */
export function centipawnLoss(
  cpBeforeWhitePov: number,
  cpAfterWhitePov: number,
  moverColor: Color,
): number {
  const before = clampCp(cpBeforeWhitePov);
  const after = clampCp(cpAfterWhitePov);
  const loss = moverColor === 'w' ? before - after : after - before;
  return Math.max(0, loss);
}

/**
 * Avaliacao de uma posicao terminal, em que a engine responde `bestmove
 * (none)` sem nenhuma linha: nao ha o que buscar.
 *
 * `mateDelivered` vem do proprio lance que criou a posicao
 * (`AppliedMove.isCheckmate`), entao nao e preciso reinterpretar o FEN: se o
 * lance deu mate, quem tem a vez agora esta matado; qualquer outro fim
 * (afogamento, material insuficiente) e empate.
 */
export function terminalScore(mateDelivered: boolean): EngineScore {
  return mateDelivered ? { type: 'mate', value: 0 } : { type: 'cp', value: 0 };
}
