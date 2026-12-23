/**
 * Os melhores lances **na** posicao exibida — o que a engine jogaria a
 * seguir, nao o que ja foi jogado.
 *
 * Vem de graca da mesma busca que produz a avaliacao da posicao: pedindo
 * `MultiPV = CANDIDATE_COUNT`, a engine devolve as N melhores linhas em vez de
 * uma so (ADR-006 continua valendo — uma busca por posicao, nenhuma a mais).
 *
 * Puro e testavel em Node (ADR-008): recebe as linhas ja parseadas e devolve
 * lance, SAN e avaliacao; quem executa a engine e `useGameReview.ts`.
 */
import { chessRules, parseUci } from '@chesslab/chess-core';
import type { Color, Fen, San, Uci } from '@chesslab/chess-core';
import type { EngineLine } from '@chesslab/chess-engine';

import { sideToMoveFromFen, toWhitePovCp } from './evaluation.js';

/** Quantas linhas pedir a engine. Tres cabe no painel sem rolar. */
export const CANDIDATE_COUNT = 3;

/**
 * Quantos lances da variante mostrar, contando o primeiro. E limite de tela, nao
 * de calculo: a sequencia inteira vem da mesma busca.
 */
const CONTINUATION_PLIES = 16;

/** Um dos melhores lances de uma posicao, pronto para a tela. */
export interface CandidateMove {
  /** Posicao no ranking: 1 e o melhor lance. */
  readonly rank: number;
  readonly uci: Uci;
  /** SAN na posicao de origem — ja traz captura (`x`) e xeque (`+`). */
  readonly san: San;
  /** Avaliacao da posicao **depois** do lance, convencao das brancas (ADR-005). */
  readonly cpWhitePov: number;
  /**
   * A variante inteira que a engine calculou para essa linha, em SAN,
   * comecando pelo proprio `san`. Truncada em `CONTINUATION_PLIES`; para na
   * primeira jogada que nao valida (a PV do UCI pode citar um lance alem do
   * fim de uma linha que a busca ja abandonou).
   */
  readonly continuationSan: readonly San[];
}

/**
 * Converte as linhas de uma busca MultiPV nos melhores lances da posicao.
 *
 * Duas regras guiam a filtragem:
 *
 * 1. **So linhas da mesma profundidade.** Durante o aprofundamento iterativo a
 *    engine emite `multipv 1..N` a cada profundidade; se a busca parar no meio
 *    de uma iteracao, a terceira linha pode ter ficado numa profundidade
 *    anterior. Comparar avaliacoes medidas com reguas diferentes e o mesmo
 *    erro que o review evita no CPL, entao linhas rasas saem da lista em vez
 *    de aparecer com numero incomparavel.
 * 2. **So lances legais na posicao.** O primeiro lance da PV e validado contra
 *    as regras para obter o SAN; o que nao aplicar e descartado, porque a
 *    alternativa seria exibir uma casa que a peca nao pode alcancar.
 */
export function buildCandidates(
  fen: Fen,
  lines: readonly EngineLine[],
  limit: number = CANDIDATE_COUNT,
): readonly CandidateMove[] {
  if (lines.length === 0 || limit <= 0) {
    return [];
  }

  const sideToMove = sideToMoveFromFen(fen);
  const bestDepth = Math.max(...lines.map((line) => line.depth));

  const ordered = [...lines]
    .filter((line) => line.depth === bestDepth && line.pv.length > 0)
    .sort((a, b) => a.multipv - b.multipv)
    .slice(0, limit);
  if (ordered.length === 0) {
    return [];
  }

  // Uma partida so, com `undo` entre os lances: criar uma por candidato
  // multiplicaria por tres o custo de montar cada posicao do review.
  const game = chessRules.createGame({ fen });

  const candidates: CandidateMove[] = [];
  for (const line of ordered) {
    const continuationSan: San[] = [];
    for (const uci of line.pv.slice(0, CONTINUATION_PLIES)) {
      const input = parseUci(uci);
      if (input === null) {
        break;
      }
      const applied = game.move(input);
      if (applied === null) {
        break;
      }
      continuationSan.push(applied.san);
    }
    // Desfaz so o que este candidato aplicou, para o proximo partir da mesma
    // posicao exibida.
    for (let undone = 0; undone < continuationSan.length; undone += 1) {
      game.undo();
    }

    const first = continuationSan[0];
    const uci = line.pv[0];
    if (first === undefined || uci === undefined) {
      continue;
    }

    candidates.push({
      rank: candidates.length + 1,
      uci,
      san: first,
      cpWhitePov: toWhitePovCp(line.score, sideToMove),
      continuationSan,
    });
  }
  return candidates;
}

const FIGURINES: Record<Color, Record<string, string>> = {
  w: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' },
  b: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' },
};

/** Troca a letra da peca pela figura. `O` do roque nao esta no conjunto. */
export function withFigurines(san: San, color: Color): string {
  return san.replace(/[KQRBN]/g, (letter) => FIGURINES[color][letter] ?? letter);
}

/**
 * Escreve uma sequencia de lances como numa planilha: `4... dxe6 5. ♘f3 ♝g7`.
 *
 * Numera a partir do FEN, porque a linha comeca no meio da partida e as pretas
 * podem ser as primeiras a jogar. As pecas viram figuras para nao depender de
 * idioma (o `N` do SAN e o cavalo, que em portugues seria `C`).
 */
export function formatLine(fen: Fen, line: readonly San[]): string {
  const fields = fen.split(' ');
  let color: Color = sideToMoveFromFen(fen);
  let moveNumber = Number(fields[5] ?? 1);

  const parts: string[] = [];
  line.forEach((san, index) => {
    if (color === 'w') {
      parts.push(`${String(moveNumber)}.`);
    } else if (index === 0) {
      parts.push(`${String(moveNumber)}...`);
    }
    parts.push(withFigurines(san, color));
    if (color === 'b') {
      moveNumber += 1;
    }
    color = color === 'w' ? 'b' : 'w';
  });
  return parts.join(' ');
}

/**
 * Quanto o segundo melhor lance perde em relacao ao melhor, em centipeoes e na
 * perspectiva de quem joga. `null` quando nao ha segunda linha — e a diferenca
 * entre "a engine nao mediu" e "nao ha diferenca", que o `great` precisa
 * distinguir (zero seria mentira sobre posicao nao medida).
 *
 * Nunca negativo: `buildCandidates` ja entrega as linhas na ordem da engine, e
 * uma inversao de sinal aqui viraria `great` concedido a esmo em vez de erro
 * visivel.
 */
export function alternativeDropCp(
  candidates: readonly CandidateMove[],
  color: Color,
): number | null {
  const best = candidates[0];
  const second = candidates[1];
  if (best === undefined || second === undefined) {
    return null;
  }
  const sign = color === 'w' ? 1 : -1;
  return Math.max(0, sign * (best.cpWhitePov - second.cpWhitePov));
}
