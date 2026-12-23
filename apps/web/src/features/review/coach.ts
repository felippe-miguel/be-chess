/**
 * Coach: explica em uma frase por que um lance foi ruim (ADR-036).
 *
 * Nao executa engine nem avalia posicao. Le as duas linhas que a analise ja
 * calculou, a que seguiu o lance jogado e a do melhor lance, e procura nelas o
 * que aconteceu de concreto: mate, material, garfo. Sem nada concreto devolve
 * `null`: erro posicional fica sem frase, em vez de ganhar uma inventada.
 *
 * Puro e testavel em Node (ADR-008).
 */
import { chessRules } from '@chesslab/chess-core';
import type {
  AppliedMove,
  Color,
  Fen,
  PieceType,
  San,
  Square,
} from '@chesslab/chess-core';

import { attackedSquares, isAttackedBy, pieceAt } from './attacks.js';
import { withFigurines } from './candidates.js';
import type { MoveClassification } from './classification.js';
import {
  analysisAtPly,
  mateInFromCp,
  type MoveReview,
  type PositionAnalysis,
} from './reviewModel.js';
import { materialBalanceCp, PIECE_VALUE_CP } from './sacrifice.js';

/** Rotulos que pedem explicacao. */
const EXPLAINED: ReadonlySet<MoveClassification> = new Set([
  'inaccuracy',
  'mistake',
  'blunder',
  'missed-win',
]);

/**
 * Menor ganho de material que vale uma frase. Peao so conta quando cai na hora:
 * no meio de uma linha ele costuma ser troco, e nao o motivo do erro.
 */
const MIN_IMMEDIATE_GAIN_CP = 100;
const MIN_LATER_GAIN_CP = 200;

/**
 * Ate onde procurar na linha: tres lances de cada lado. Material que so cai
 * depois disso e consequencia distante, nao a explicacao do lance.
 */
const MAX_EVENT_PLIES = 6;

const PIECE_NAME: Readonly<Record<PieceType, string>> = {
  p: 'o peão',
  n: 'o cavalo',
  b: 'o bispo',
  r: 'a torre',
  q: 'a dama',
  k: 'o rei',
};

/** O lance de uma linha em que um dos lados ganha material de vez. */
interface MaterialGain {
  /** Primeiro lance desse lado na linha. */
  readonly first: AppliedMove;
  /** A captura ou promocao que rendeu o material. */
  readonly event: AppliedMove;
  /** O lance anterior desse lado, quando ele foi um garfo. */
  readonly fork: AppliedMove | null;
  /** Quanto `event` rendeu. */
  readonly wonCp: number;
  /** Quanto o lado ganhou na linha, somando as outras capturas. */
  readonly totalCp: number;
}

/**
 * A explicacao do lance, ou `null` quando ele nao foi ruim ou nao ha motivo
 * concreto nas linhas.
 *
 * Recebe as analises da passada rapida, as mesmas do rotulo, como
 * `moveVerdicts` (ADR-032).
 */
export function explainMove(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
): string | null {
  const before = analysisAtPly(analyses, review.ply - 1);
  const after = analysisAtPly(analyses, review.ply);
  if (
    before === undefined ||
    after === undefined ||
    !EXPLAINED.has(review.classification)
  ) {
    return null;
  }

  const mover = review.color;
  const opponent: Color = mover === 'w' ? 'b' : 'w';
  const best = before.candidates.find((candidate) => candidate.uci === review.bestMove);
  const reply = after.candidates[0];

  if (chessRules.createGame({ fen: after.fen }).snapshot().reason === 'stalemate') {
    return 'Afoga o rei adversário, e a partida acaba empatada.';
  }

  const allowedMate = mateFor(review.cpAfter, opponent);
  if (
    reply !== undefined &&
    allowedMate !== null &&
    mateFor(review.cpBefore, opponent) === null
  ) {
    return `Permite mate em ${String(allowedMate)}, começando por ${withFigurines(reply.san, opponent)}.`;
  }

  const missedMate = mateFor(review.cpBefore, mover);
  if (
    best !== undefined &&
    missedMate !== null &&
    mateFor(review.cpAfter, mover) === null
  ) {
    return `Havia mate em ${String(missedMate)}, começando por ${withFigurines(best.san, mover)}.`;
  }

  // As duas linhas partem da mesma posicao, para os ganhos serem comparaveis.
  const playedLine = replay(before.fen, [review.san, ...(reply?.continuationSan ?? [])]);
  const bestLine = replay(before.fen, best?.continuationSan ?? []);

  // So e culpa do lance o que o melhor lance teria evitado, e so foi perdido o
  // que o lance jogado tambem nao ganhou.
  const threat = findMaterialGain(playedLine, opponent);
  if (threat !== null && isExclusive(threat, findMaterialGain(bestLine, opponent))) {
    return describeThreat(threat);
  }
  const missed = findMaterialGain(bestLine, mover);
  if (missed !== null && isExclusive(missed, findMaterialGain(playedLine, mover))) {
    return describeMissed(missed);
  }
  return null;
}

/**
 * `true` quando a outra linha nao rende quase o mesmo. A diferenca precisa pagar
 * ao menos metade do lance descrito: se o cavalo cai nas duas linhas e so um
 * peao as separa, o cavalo nao e a explicacao.
 */
function isExclusive(gain: MaterialGain, other: MaterialGain | null): boolean {
  return gain.totalCp - (other?.totalCp ?? 0) >= gain.wonCp / 2;
}

/** Em quantos lances `color` da mate, ou `null` se nao for ele quem da. */
function mateFor(cpWhitePov: number, color: Color): number | null {
  const mateIn = mateInFromCp(cpWhitePov);
  if (mateIn === null) {
    return null;
  }
  const own = color === 'w' ? mateIn : -mateIn;
  return own > 0 ? own : null;
}

/** Joga a linha a partir da posicao, parando no primeiro lance que nao valida. */
function replay(fen: Fen, line: readonly San[]): readonly AppliedMove[] {
  const game = chessRules.createGame({ fen });
  const moves: AppliedMove[] = [];
  for (const san of line) {
    const applied = game.move(san);
    if (applied === null) {
      break;
    }
    moves.push(applied);
  }
  return moves;
}

/**
 * O lance que mais rendeu material a `side`, contando so o que **se mantem ate o
 * fim da linha**.
 *
 * O saldo so conta depois da resposta do outro lado: logo apos a captura, toda
 * troca parece peca ganha. E vale o menor saldo dali em diante, para que uma
 * recaptura adiada por um lance intermediario tambem desfaca a conta.
 *
 * O que mais rendeu, e nao o primeiro: o cavalo que toma um peao atacando dama e
 * torre ganhou a dama, nao o peao.
 */
function findMaterialGain(
  line: readonly AppliedMove[],
  side: Color,
): MaterialGain | null {
  const start = line[0];
  if (start === undefined) {
    return null;
  }
  const initial = materialBalanceCp(start.fenBefore, side);
  const own = line.filter((move) => move.color === side);

  let top: { event: AppliedMove; wonCp: number } | null = null;
  let totalCp = 0;
  for (const [index, event] of line.slice(0, MAX_EVENT_PLIES).entries()) {
    if (event.color !== side || !(event.isCapture || event.promotion !== undefined)) {
      continue;
    }
    const settled = line
      .slice(index)
      .filter(
        (move, offset, rest) =>
          move.color !== side || (offset === rest.length - 1 && !canRecapture(move)),
      )
      .map((move) => materialBalanceCp(move.fenAfter, side) - initial);
    const keptCp = settled.length === 0 ? 0 : Math.min(...settled);
    const wonCp = keptCp - totalCp;
    const minimum = event === own[0] ? MIN_IMMEDIATE_GAIN_CP : MIN_LATER_GAIN_CP;
    if (wonCp >= minimum && wonCp > (top?.wonCp ?? 0)) {
      top = { event, wonCp };
    }
    totalCp = Math.max(totalCp, keptCp);
  }
  if (top === null) {
    return null;
  }

  const { event, wonCp } = top;
  const previous = own[own.indexOf(event) - 1];
  const isFork =
    previous !== undefined &&
    previous.to === event.from &&
    forkTargets(previous).includes(event.to);
  return {
    first: own[0] ?? event,
    event,
    fork: isFork ? previous : null,
    wonCp,
    totalCp,
  };
}

/** `true` quando a peca que acabou de jogar pode ser capturada onde esta. */
function canRecapture(move: AppliedMove): boolean {
  return chessRules
    .createGame({ fen: move.fenAfter })
    .legalMoves()
    .some((reply) => reply.isCapture && reply.to === move.to);
}

/**
 * As casas dos alvos de um garfo, ou vazio se o lance nao foi um. Alvo e o que
 * a peca ameaca de verdade: o rei, algo mais valioso que ela ou algo sem defesa.
 */
function forkTargets(move: AppliedMove): readonly Square[] {
  const board = chessRules.createGame({ fen: move.fenAfter }).board();
  const forker = pieceAt(board, move.to);
  if (forker === null) {
    return [];
  }
  const targets = attackedSquares(board, move.to).filter((square) => {
    const target = pieceAt(board, square);
    if (target === null || target.color === forker.color || target.type === 'p') {
      return false;
    }
    return (
      target.type === 'k' ||
      valueOf(target.type) > valueOf(forker.type) ||
      !isAttackedBy(board, square, target.color)
    );
  });
  return targets.length >= 2 ? targets : [];
}

/** O rei nao tem preco na tabela: nada vale mais que ele. */
function valueOf(type: PieceType): number {
  return PIECE_VALUE_CP[type] ?? Infinity;
}

function describeThreat(gain: MaterialGain): string {
  const { first, event, fork } = gain;
  if (event.promotion !== undefined) {
    return `Permite a promoção do peão em ${event.to}.`;
  }
  if (fork !== null) {
    return `Permite um garfo: ${figurine(fork)} ataca ${describeTargets(fork)}.`;
  }
  if (event !== first) {
    return `Permite ${figurine(first)}, e depois ${figurine(event)} ganha ${describeGain(gain)}.`;
  }
  if (winsPiece(gain) && !canRecapture(event)) {
    const prize = event.captured === 'p' ? 'o peão' : 'a peça';
    return `Deixa ${describeCaptured(event)} sem defesa: ${figurine(event)} ganha ${prize}.`;
  }
  return `Permite ${figurine(event)}, que ganha ${describeGain(gain)}.`;
}

function describeMissed(gain: MaterialGain): string {
  const { first, event, fork } = gain;
  if (event.promotion !== undefined) {
    return `Dava para promover o peão em ${event.to}.`;
  }
  if (fork !== null) {
    return `Havia um garfo: ${figurine(fork)} atacava ${describeTargets(fork)}.`;
  }
  return event === first
    ? `Dava para ganhar ${describeGain(gain)} com ${figurine(event)}.`
    : `Dava para ganhar ${describeGain(gain)}, começando por ${figurine(first)}.`;
}

function figurine(move: AppliedMove): string {
  return withFigurines(move.san, move.color);
}

/**
 * `true` quando o ganho e a peca capturada, e nao so a diferenca de uma troca.
 * A folga de um peao cobre o que o outro lado levou de troco.
 */
function winsPiece({ event, wonCp }: MaterialGain): boolean {
  return event.captured !== undefined && wonCp >= valueOf(event.captured) - 100;
}

function describeGain(gain: MaterialGain): string {
  return winsPiece(gain) ? describeCaptured(gain.event) : 'material';
}

/** "a torre de a8", na casa em que a peca estava. */
function describeCaptured(move: AppliedMove): string {
  // No en passant o peao capturado esta ao lado da origem, nao no destino.
  const square = move.isEnPassant
    ? `${move.to.charAt(0)}${move.from.charAt(1)}`
    : move.to;
  return `${PIECE_NAME[move.captured ?? 'p']} de ${square}`;
}

/** "o rei e a torre de a8": do mais valioso ao menos, e o rei sem casa. */
function describeTargets(fork: AppliedMove): string {
  const board = chessRules.createGame({ fen: fork.fenAfter }).board();
  const names = forkTargets(fork)
    .map((square) => ({ square, type: pieceAt(board, square)?.type ?? 'p' }))
    .sort((a, b) => (valueOf(a.type) < valueOf(b.type) ? 1 : -1))
    .map(({ square, type }) =>
      type === 'k' ? PIECE_NAME[type] : `${PIECE_NAME[type]} de ${square}`,
    );
  return `${names.slice(0, -1).join(', ')} e ${names.at(-1) ?? ''}`;
}
