/**
 * Coach: explica por que um lance foi bom ou ruim (ADR-036 e ADR-040).
 *
 * Nao executa engine nem avalia posicao. Le as linhas que a analise ja
 * calculou e procura nelas o que aconteceu de concreto: mate, material, garfo,
 * peca salva. Sem nada concreto, diz so o que a avaliacao mostra, sem inventar
 * causa.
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

import { attackedSquares, isAttackedBy, pieceAt, type Board } from './attacks.js';
import { withFigurines, type CandidateMove } from './candidates.js';
import type { MoveClassification } from './classification.js';
import {
  analysisAtPly,
  mateInFromCp,
  type MoveReview,
  type PositionAnalysis,
} from './reviewModel.js';
import { materialBalanceCp, PIECE_VALUE_CP } from './sacrifice.js';

/** Rotulos de lance ruim. */
const BAD: ReadonlySet<MoveClassification> = new Set([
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

/** A partir de quanto a vantagem tem nome, em centipeoes. */
const SLIGHT_CP = 100;
const CLEAR_CP = 300;

/** Ate que lance "desenvolve" e "ocupa o centro" fazem sentido. */
const OPENING_MOVES = 10;

const CENTER: ReadonlySet<Square> = new Set(['d4', 'e4', 'd5', 'e5']);

const ALL_SQUARES: readonly Square[] = [...'abcdefgh'].flatMap((file) =>
  [...'12345678'].map((rank) => `${file}${rank}`),
);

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

export interface Explanation {
  /** Por que o lance foi bom ou ruim. */
  readonly reason: string;
  /** O contraste: o que o melhor lance fazia, ou o que a segunda opcao perdia. */
  readonly detail: string | null;
}

/**
 * A explicacao do lance, ou `null` enquanto as duas posicoes dele nao foram
 * analisadas.
 *
 * Recebe as analises da passada rapida, as mesmas do rotulo, como
 * `moveVerdicts` (ADR-032).
 */
export function explainMove(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
): Explanation | null {
  const before = analysisAtPly(analyses, review.ply - 1);
  const after = analysisAtPly(analyses, review.ply);
  if (before === undefined || after === undefined) {
    return null;
  }
  // A posicao de antes do lance do adversario distingue recaptura de ganho.
  const previousFen = analysisAtPly(analyses, review.ply - 2)?.fen;
  return BAD.has(review.classification)
    ? explainBad(review, before, after, previousFen)
    : explainGood(review, before, after, previousFen);
}

function explainBad(
  review: MoveReview,
  before: PositionAnalysis,
  after: PositionAnalysis,
  previousFen: Fen | undefined,
): Explanation {
  const mover = review.color;
  const opponent: Color = mover === 'w' ? 'b' : 'w';
  const best = before.candidates.find((candidate) => candidate.uci === review.bestMove);
  const reply = after.candidates[0];

  const bestLine = replay(before.fen, best?.continuationSan ?? []);
  const merit = describeMerit(bestLine, review.cpBefore, mover, previousFen);
  const better =
    best === undefined || merit === null
      ? null
      : `Melhor era ${withFigurines(best.san, mover)}: ${uncapitalize(merit)}`;

  if (isStalemate(after.fen)) {
    return {
      reason: 'Afoga o rei adversário, e a partida acaba empatada.',
      detail: better,
    };
  }

  const allowedMate = mateFor(review.cpAfter, opponent);
  if (
    reply !== undefined &&
    allowedMate !== null &&
    mateFor(review.cpBefore, opponent) === null
  ) {
    return {
      reason: `Permite mate em ${String(allowedMate)}, começando por ${withFigurines(reply.san, opponent)}.`,
      detail: better,
    };
  }

  const missedMate = mateFor(review.cpBefore, mover);
  if (
    best !== undefined &&
    missedMate !== null &&
    mateFor(review.cpAfter, mover) === null
  ) {
    return {
      reason: `Havia mate em ${String(missedMate)}, começando por ${withFigurines(best.san, mover)}.`,
      detail: null,
    };
  }

  // As duas linhas partem da mesma posicao, para os ganhos serem comparaveis.
  const playedLine = replay(before.fen, [review.san, ...(reply?.continuationSan ?? [])]);

  // So e culpa do lance o que o melhor lance teria evitado, e so foi perdido o
  // que o lance jogado tambem nao ganhou.
  const threat = findMaterialGain(playedLine, opponent);
  if (threat !== null && isExclusive(threat, findMaterialGain(bestLine, opponent))) {
    return { reason: describeThreat(threat), detail: better };
  }
  const missed = findMaterialGain(bestLine, mover);
  if (missed !== null && isExclusive(missed, findMaterialGain(playedLine, mover))) {
    return { reason: describeMissed(missed), detail: null };
  }

  const from = standing(review.cpBefore, mover);
  const to = standing(review.cpAfter, mover);
  return {
    reason:
      from === to
        ? 'Piora a posição, sem perda imediata de material.'
        : `A posição passa de ${from} para ${to}.`,
    detail: better,
  };
}

function explainGood(
  review: MoveReview,
  before: PositionAnalysis,
  after: PositionAnalysis,
  previousFen: Fen | undefined,
): Explanation {
  const only = (reason: string): Explanation => ({ reason, detail: null });
  if (review.classification === 'forced') {
    return only('Era o único lance possível.');
  }
  if (review.classification === 'book') {
    return only(
      review.opening === null
        ? 'Segue a teoria de abertura.'
        : `Segue a teoria: ${review.opening.name}.`,
    );
  }
  if (isStalemate(after.fen)) {
    return only('Força o afogamento e garante o empate.');
  }

  const line = replay(before.fen, [
    review.san,
    ...(after.candidates[0]?.continuationSan ?? []),
  ]);
  const merit = describeMerit(line, review.cpAfter, review.color, previousFen);
  const fallback =
    review.classification === 'brilliant'
      ? 'Entrega material, e a posição continua de pé.'
      : `Mantém ${standing(review.cpAfter, review.color)}.`;

  const second = before.candidates[1];
  if (review.classification !== 'great' || second === undefined) {
    return only(merit ?? fallback);
  }
  const alternative = describeAlternative(before.fen, second, line, review.color);
  return merit === null
    ? { reason: 'Era o único bom lance da posição.', detail: alternative }
    : { reason: merit, detail: `Era o único bom lance. ${alternative}` };
}

/** O que a segunda melhor linha perdia em relacao a jogada. */
function describeAlternative(
  fen: Fen,
  second: CandidateMove,
  playedLine: readonly AppliedMove[],
  mover: Color,
): string {
  const opponent: Color = mover === 'w' ? 'b' : 'w';
  const start = `A segunda opção, ${withFigurines(second.san, mover)},`;
  if (mateFor(second.cpWhitePov, opponent) !== null) {
    return `${start} levava mate.`;
  }
  const threat = findMaterialGain(replay(fen, second.continuationSan), opponent);
  if (threat !== null && isExclusive(threat, findMaterialGain(playedLine, opponent))) {
    return `${start} perdia ${describeGain(threat)}.`;
  }
  return `${start} deixava ${standing(second.cpWhitePov, mover)}.`;
}

/**
 * O que o primeiro lance da linha faz de bom, ou `null` quando nao ha nada
 * concreto a dizer. Serve ao lance jogado e ao melhor lance que nao foi.
 */
function describeMerit(
  line: readonly AppliedMove[],
  cpWhitePov: number,
  mover: Color,
  previousFen: Fen | undefined,
): string | null {
  const move = line[0];
  if (move === undefined) {
    return null;
  }
  if (move.isCheckmate) {
    return 'Dá xeque-mate.';
  }
  const mateIn = mateFor(cpWhitePov, mover);
  if (mateIn !== null) {
    return `Leva a mate em ${String(mateIn)}.`;
  }

  const gain = findMaterialGain(line, mover);
  if (gain !== null) {
    const recaptures =
      gain.event === move &&
      previousFen !== undefined &&
      materialBalanceCp(previousFen, mover) > materialBalanceCp(move.fenBefore, mover);
    return recaptures ? `Recaptura em ${move.to}.` : describeWin(gain);
  }

  // Daqui em diante sao meritos do lance em si, que nao valem se ele perde material.
  if (findMaterialGain(line, mover === 'w' ? 'b' : 'w') !== null) {
    return null;
  }
  const saved = describeRescue(move);
  if (saved !== null) {
    return saved;
  }
  if (move.san.startsWith('O-O')) {
    return 'Faz o roque: o rei fica mais protegido e a torre entra no jogo.';
  }
  return describeOpeningMove(move);
}

function describeWin(gain: MaterialGain): string {
  const { first, event, fork } = gain;
  if (event.promotion !== undefined) {
    return event === first
      ? `Promove o peão em ${event.to}.`
      : `Prepara a promoção do peão em ${event.to}.`;
  }
  if (fork !== null) {
    const verb = fork === first ? 'Faz' : 'Prepara';
    return `${verb} um garfo: ${figurine(fork)} ataca ${describeTargets(fork)}.`;
  }
  return event === first
    ? `Ganha ${describeGain(gain)}.`
    : `Começa a sequência que ganha ${describeGain(gain)}.`;
}

/** A peca que estava para cair e o lance tirou do perigo. */
function describeRescue(move: AppliedMove): string | null {
  const before = chessRules.createGame({ fen: move.fenBefore }).board();
  const after = chessRules.createGame({ fen: move.fenAfter }).board();
  const rescued = hangingPieces(before, move.color)
    .filter(({ square }) => !isHanging(after, square === move.from ? move.to : square))
    .sort((a, b) => valueOf(b.type) - valueOf(a.type))[0];
  if (rescued === undefined) {
    return null;
  }
  const name = `${PIECE_NAME[rescued.type]} de ${rescued.square}`;
  return rescued.square === move.from
    ? `Tira ${name} do ataque.`
    : `Defende ${name}, que estava sob ataque.`;
}

/** Pecas de `color`, fora peoes e rei, que o adversario ganharia capturando. */
function hangingPieces(
  board: Board,
  color: Color,
): readonly { square: Square; type: PieceType }[] {
  return ALL_SQUARES.flatMap((square) => {
    const piece = pieceAt(board, square);
    return piece?.color === color &&
      piece.type !== 'p' &&
      piece.type !== 'k' &&
      isHanging(board, square)
      ? [{ square, type: piece.type }]
      : [];
  });
}

/** Atacada e sem defesa, ou atacada por peca que vale menos. */
function isHanging(board: Board, square: Square): boolean {
  const piece = pieceAt(board, square);
  if (piece === null) {
    return false;
  }
  const attackers = ALL_SQUARES.flatMap((from) => {
    const attacker = pieceAt(board, from);
    return attacker !== null &&
      attacker.color !== piece.color &&
      attackedSquares(board, from).includes(square)
      ? [attacker.type]
      : [];
  });
  return (
    attackers.length > 0 &&
    (!isAttackedBy(board, square, piece.color) ||
      attackers.some((type) => valueOf(type) < valueOf(piece.type)))
  );
}

/** Desenvolvimento e centro, so nos primeiros lances. */
function describeOpeningMove(move: AppliedMove): string | null {
  if (Number(move.fenBefore.split(' ')[5] ?? 1) > OPENING_MOVES) {
    return null;
  }
  const board = chessRules.createGame({ fen: move.fenBefore }).board();
  const moved = pieceAt(board, move.from)?.type;
  const homeRank = move.color === 'w' ? '1' : '8';
  if ((moved === 'n' || moved === 'b') && move.from.endsWith(homeRank)) {
    return `Desenvolve ${PIECE_NAME[moved]}.`;
  }
  return moved === 'p' && CENTER.has(move.to) ? 'Ocupa o centro.' : null;
}

/** A posicao em palavras, do ponto de vista de `color`. */
function standing(cpWhitePov: number, color: Color): string {
  const own = color === 'w' ? cpWhitePov : -cpWhitePov;
  if (own >= CLEAR_CP) {
    return 'uma vantagem decisiva';
  }
  if (own >= SLIGHT_CP) {
    return 'uma vantagem';
  }
  if (own > -SLIGHT_CP) {
    return 'a posição equilibrada';
  }
  return own > -CLEAR_CP ? 'uma desvantagem' : 'uma posição perdida';
}

function isStalemate(fen: Fen): boolean {
  return chessRules.createGame({ fen }).snapshot().reason === 'stalemate';
}

function uncapitalize(sentence: string): string {
  return sentence.charAt(0).toLowerCase() + sentence.slice(1);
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
