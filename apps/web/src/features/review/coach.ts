/**
 * Coach: explica por que um lance foi bom ou ruim (ADR-036, ADR-040 e ADR-041).
 *
 * Nao executa engine nem avalia posicao. Le as linhas que a analise ja
 * calculou e procura nelas o que aconteceu de concreto: mate, material, garfo,
 * peca salva. Sem nada concreto, diz so o que a avaliacao mostra, sem inventar
 * causa.
 *
 * Puro e testavel em Node (ADR-008).
 */
import { chessRules } from '@bechess/chess-core';
import type {
  AppliedMove,
  ChessGame,
  Color,
  Fen,
  PieceType,
  San,
  Square,
} from '@bechess/chess-core';

import { pieceAt, type Board } from './attacks.js';
import { positionalNotes, type Note } from './positional.js';
import {
  ALL_SQUARES,
  boardOf,
  capturers,
  findTactic,
  forkTargets,
  threatOf,
  isHanging,
  PIECE_NAME,
  valueOf,
  type Tactic,
} from './tactics.js';
import { withFigurines, type CandidateMove } from './candidates.js';
import type { MoveClassification } from './classification.js';
import type { MistakeKind } from './mistakeKinds.js';
import { LABEL_DISPLAY, type MoveLabel } from './moveLabel.js';
import {
  analysisAtPly,
  mateInFromCp,
  type MoveReview,
  type PositionAnalysis,
} from './reviewModel.js';
import { materialBalanceCp } from './sacrifice.js';

/** Rotulos de lance ruim. */
const BAD: ReadonlySet<MoveClassification> = new Set([
  'inaccuracy',
  'mistake',
  'blunder',
  'miss',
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

const STALEMATE_SAVES = 'Força o afogamento e garante o empate.';

/** O lance de uma linha em que um dos lados ganha material de vez. */
export interface MaterialGain {
  /** Primeiro lance desse lado na linha. */
  readonly first: AppliedMove;
  /** A captura ou promocao que rendeu o material. */
  readonly event: AppliedMove;
  /** O lance anterior desse lado, quando ele foi um garfo. */
  readonly fork: AppliedMove | null;
  /** A cravada, raio X, descoberto ou peca presa que preparou a captura. */
  readonly tactic: Tactic | null;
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

interface BadExplanation extends Explanation {
  readonly kind: MistakeKind;
}

/**
 * A explicacao do lance, ou `null` enquanto as duas posicoes dele nao foram
 * analisadas.
 *
 * Recebe as analises da passada rapida, as mesmas do rotulo, como
 * `moveVerdicts` (ADR-032). `label` e o rotulo na tela: a explicacao acompanha o
 * modo escolhido.
 */
export function explainMove(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
  label: MoveLabel = review.classification,
): Explanation | null {
  const before = analysisAtPly(analyses, review.ply - 1);
  const after = analysisAtPly(analyses, review.ply);
  if (before === undefined || after === undefined) {
    return null;
  }
  // A posicao de antes do lance do adversario distingue recaptura de ganho.
  const previousFen = analysisAtPly(analyses, review.ply - 2)?.fen;
  if (LABEL_DISPLAY[label].isMistake) {
    // Peao isolado nao explica um desastre: sem perda concreta, diz so o que mudou.
    const { reason, detail } = explainBad(
      review,
      before,
      after,
      previousFen,
      label !== 'disaster',
    );
    return { reason, detail };
  }
  if (review.classification === 'tricky') {
    return explainTricky(review, before, after);
  }
  return explainGood(review, before, after, previousFen);
}

/**
 * Por que o lance que corrige um erro e bom. `ply` e o do lance errado, no lugar
 * do qual `move` foi jogado. A linha vem dos candidatos da posicao de antes: nao
 * ha analise da posicao que o lance deixou.
 */
export function explainCorrection(
  move: AppliedMove,
  ply: number,
  analyses: readonly PositionAnalysis[],
): string | null {
  if (move.isCheckmate) {
    return 'Dá xeque-mate.';
  }
  const before = analysisAtPly(analyses, ply - 1);
  const candidate = before?.candidates.find(({ uci }) => uci === move.uci);
  if (before === undefined || candidate === undefined) {
    return null;
  }
  if (isStalemate(move.fenAfter)) {
    return STALEMATE_SAVES;
  }
  const { cpWhitePov, continuationSan } = candidate;
  const merit = describeMerit(
    replay(before.fen, continuationSan),
    cpWhitePov,
    move.color,
    analysisAtPly(analyses, ply - 2)?.fen,
  );
  if (merit !== null) {
    return merit;
  }
  const own = move.color === 'w' ? cpWhitePov : -cpWhitePov;
  const result = standing(cpWhitePov, move.color);
  return own > -SLIGHT_CP
    ? `Mantém ${result}.`
    : `É a melhor defesa, mas ainda fica com ${result}.`;
}

/** O tipo do motivo de um lance ruim; `null` para lance bom ou sem analise. */
export function mistakeKind(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
): MistakeKind | null {
  const before = analysisAtPly(analyses, review.ply - 1);
  const after = analysisAtPly(analyses, review.ply);
  if (before === undefined || after === undefined || !BAD.has(review.classification)) {
    return null;
  }
  const previousFen = analysisAtPly(analyses, review.ply - 2)?.fen;
  return explainBad(review, before, after, previousFen).kind;
}

function explainTricky(
  review: MoveReview,
  before: PositionAnalysis,
  after: PositionAnalysis,
): Explanation {
  const move = replay(before.fen, [review.san])[0];
  const threat = move === undefined ? null : threatOf(move);
  const reply = after.candidates[0];
  const best = before.candidates.find((candidate) => candidate.uci === review.bestMove);
  const opponent: Color = review.color === 'w' ? 'b' : 'w';
  const answer =
    reply === undefined
      ? 'há poucas respostas boas'
      : `só ${withFigurines(reply.san, opponent)} responde bem`;
  return {
    reason: `Cria ${threat ?? 'um problema'}, e ${answer}.`,
    detail:
      best === undefined
        ? null
        : `Contra a resposta certa, ${withFigurines(best.san, review.color)} era melhor.`,
  };
}

function explainBad(
  review: MoveReview,
  before: PositionAnalysis,
  after: PositionAnalysis,
  previousFen: Fen | undefined,
  citesFlaw = true,
): BadExplanation {
  const mover = review.color;
  const opponent: Color = mover === 'w' ? 'b' : 'w';
  const best = before.candidates.find((candidate) => candidate.uci === review.bestMove);
  const reply = after.candidates[0];

  const bestLine = replay(before.fen, best?.continuationSan ?? []);
  const merit = describeMerit(bestLine, review.cpBefore, mover, previousFen);
  // O mesmo merito do lance jogado nao serve de contraste.
  const played = replay(before.fen, [review.san]);
  const shared = describeMerit(played, review.cpAfter, mover, previousFen);
  const better =
    best === undefined || merit === null || merit === shared
      ? null
      : `Melhor era ${withFigurines(best.san, mover)}: ${uncapitalize(merit)}`;

  if (isStalemate(after.fen)) {
    return {
      reason: 'Afoga o rei adversário, e a partida acaba empatada.',
      detail: better,
      kind: 'stalemate',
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
      kind: 'allowed-mate',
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
      kind: 'missed-mate',
    };
  }

  const playedLine = replay(before.fen, [review.san, ...(reply?.continuationSan ?? [])]);
  const { lost, missed } = compareLines(playedLine, bestLine, mover, opponent);
  if (lost !== null) {
    return { reason: describeThreat(lost), detail: better, kind: threatKind(lost) };
  }
  if (missed !== null) {
    return { reason: describeMissed(missed), detail: null, kind: 'missed-win' };
  }

  const flaw = citesFlaw ? (exclusiveFlaws(playedLine[0], bestLine[0])[0] ?? null) : null;
  const from = standing(review.cpBefore, mover);
  const to = standing(review.cpAfter, mover);
  const shift =
    from === to
      ? 'Piora a posição, sem perda imediata de material.'
      : `A posição passa ${from === BALANCED ? 'do equilíbrio' : `de ${from}`} para ${to === BALANCED ? 'o equilíbrio' : to}.`;
  return {
    reason: flaw?.text ?? shift,
    detail: better,
    kind: flaw === null ? 'other' : 'positional',
  };
}

const TACTIC_KINDS: Readonly<Record<string, MistakeKind>> = {
  'uma cravada': 'pin',
  'um raio X': 'skewer',
  'um ataque descoberto': 'discovered-attack',
  'uma peça presa': 'trapped-piece',
};

/** A mesma ordem de casos de `describeThreat`. */
export function threatKind(gain: MaterialGain): MistakeKind {
  if (gain.event.promotion !== undefined) {
    return 'promotion';
  }
  if (gain.fork !== null) {
    return 'fork';
  }
  if (gain.tactic !== null) {
    return TACTIC_KINDS[gain.tactic.label] ?? 'lost-material';
  }
  return winsPiece(gain) ? 'hanging-piece' : 'lost-material';
}

/** Os defeitos do lance jogado que o melhor lance nao teria. */
export function exclusiveFlaws(
  played: AppliedMove | undefined,
  best: AppliedMove | undefined,
): readonly Note[] {
  if (played === undefined || best === undefined) {
    return [];
  }
  const shared = positionalNotes(best).flaws.map((note) => note.id);
  // Mover a peca nao foi o problema se ela estava atacada ou se o melhor lance
  // tambem a move.
  const excused =
    best.from === played.from || isHanging(boardOf(played.fenBefore), played.from);
  return positionalNotes(played).flaws.filter(
    ({ id }) => !shared.includes(id) && !(excused && (id === 'queen' || id === 'twice')),
  );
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
    return only(STALEMATE_SAVES);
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
  const saved = findRescue(move);
  if (saved !== null) {
    return saved.text;
  }
  const tactic = findTactic(move);
  // Peca presa sem captura na linha e promessa que a engine nao confirmou.
  if (tactic !== null && tactic.label !== 'uma peça presa') {
    return `Faz ${tactic.label}: ${figurine(move)} ${tactic.present}.`;
  }
  return positionalNotes(move).merits[0]?.text ?? null;
}

export function describeWin(gain: MaterialGain): string {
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
  if (gain.tactic !== null) {
    const { label, move, present } = gain.tactic;
    // Ninguem "faz uma peca presa".
    const faz = label === 'uma peça presa' ? 'Prende uma peça' : `Faz ${label}`;
    const what = move === first ? faz : `Prepara ${label}`;
    return `${what}: ${figurine(move)} ${present}.`;
  }
  return event === first
    ? `Ganha ${describeGain(gain)}.`
    : `Começa a sequência que ganha ${describeGain(gain)}.`;
}

export interface Rescue {
  readonly text: string;
  /** A propria peca ameacada saiu de onde estava. */
  readonly escaped: boolean;
  /** Onde ela esta depois do lance. */
  readonly square: Square;
}

/** A peca que estava para cair e o lance tirou do perigo. */
export function findRescue(move: AppliedMove): Rescue | null {
  const before = boardOf(move.fenBefore);
  const after = boardOf(move.fenAfter);
  const now = (square: Square) => (square === move.from ? move.to : square);
  // Xeque dado ou recebido so adia a captura: a peca continua sob ataque.
  const rescued = hangingPieces(before, move.color)
    .filter(({ square }) => !isHanging(after, now(square), true))
    .sort((a, b) => valueOf(b.type) - valueOf(a.type))[0];
  if (rescued === undefined) {
    return null;
  }
  const name = `${PIECE_NAME[rescued.type]} de ${rescued.square}`;
  const escaped = rescued.square === move.from;
  return {
    text: escaped ? `Tira ${name} do ataque.` : `Defende ${name}, que estava sob ataque.`,
    escaped,
    square: now(rescued.square),
  };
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
      isHanging(board, square, true)
      ? [{ square, type: piece.type }]
      : [];
  });
}

const BALANCED = 'a posição equilibrada';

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
    return BALANCED;
  }
  return own > -CLEAR_CP ? 'uma desvantagem' : 'uma posição perdida';
}

function isStalemate(fen: Fen): boolean {
  return chessRules.createGame({ fen }).snapshot().reason === 'stalemate';
}

function uncapitalize(sentence: string): string {
  return sentence.charAt(0).toLowerCase() + sentence.slice(1);
}

/** Rotulos que entram no resumo da partida: os que decidiram alguma coisa. */
const KEY: ReadonlySet<MoveLabel> = new Set<MoveLabel>([
  'brilliant',
  'great',
  'tricky',
  'mistake',
  'miss',
  'blunder',
  'legendary',
  'outstanding',
  'slip',
  'disaster',
]);

export interface KeyMoment {
  readonly review: MoveReview;
  readonly label: MoveLabel;
  readonly reason: string;
}

/** Os momentos-chave da partida, em ordem, cada um com o motivo. */
export function keyMoments(
  reviews: readonly MoveReview[],
  analyses: readonly PositionAnalysis[],
  labels?: ReadonlyMap<number, MoveLabel>,
): readonly KeyMoment[] {
  return reviews.flatMap((review) => {
    const label = labels?.get(review.ply) ?? review.classification;
    if (!KEY.has(label)) {
      return [];
    }
    const explanation = explainMove(review, analyses, label);
    return explanation === null ? [] : [{ review, label, reason: explanation.reason }];
  });
}

/**
 * `true` quando a outra linha nao rende quase o mesmo. A diferenca precisa pagar
 * ao menos metade do lance descrito: se o cavalo cai nas duas linhas e so um
 * peao as separa, o cavalo nao e a explicacao.
 */
function isExclusive(gain: MaterialGain, other: MaterialGain | null): boolean {
  return gain.totalCp - (other?.totalCp ?? 0) >= gain.wonCp / 2;
}

export interface MaterialStakes {
  /** O que o lance deixou o adversario ganhar e o melhor lance evitava. */
  readonly lost: MaterialGain | null;
  /** Quanto a mais o adversario ganhou, em centipeoes; 0 sem `lost`. */
  readonly lostCp: number;
  /** O que o melhor lance ganhava e o jogado nao ganhou. */
  readonly missed: MaterialGain | null;
}

/** O material em jogo no lance, comparando a linha jogada com a melhor. */
export function materialStakes(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
): MaterialStakes {
  const before = analysisAtPly(analyses, review.ply - 1);
  const after = analysisAtPly(analyses, review.ply);
  if (before === undefined || after === undefined || review.playedBest) {
    return { lost: null, lostCp: 0, missed: null };
  }
  const opponent: Color = review.color === 'w' ? 'b' : 'w';
  const best = before.candidates.find((candidate) => candidate.uci === review.bestMove);
  return compareLines(
    replay(before.fen, [review.san, ...(after.candidates[0]?.continuationSan ?? [])]),
    replay(before.fen, best?.continuationSan ?? []),
    review.color,
    opponent,
  );
}

/**
 * So e culpa do lance o que o melhor lance teria evitado, e so foi perdido o que
 * o lance jogado tambem nao ganhou. As duas linhas partem da mesma posicao.
 */
function compareLines(
  playedLine: readonly AppliedMove[],
  bestLine: readonly AppliedMove[],
  mover: Color,
  opponent: Color,
): MaterialStakes {
  const threat = findMaterialGain(playedLine, opponent);
  const avoided = findMaterialGain(bestLine, opponent);
  const lost = threat !== null && isExclusive(threat, avoided) ? threat : null;
  const chance = findMaterialGain(bestLine, mover);
  return {
    lost,
    lostCp: lost === null ? 0 : lost.totalCp - (avoided?.totalCp ?? 0),
    missed:
      chance !== null && isExclusive(chance, findMaterialGain(playedLine, mover))
        ? chance
        : null,
  };
}

/** Em quantos lances `color` da mate, ou `null` se nao for ele quem da. */
export function mateFor(cpWhitePov: number, color: Color): number | null {
  const mateIn = mateInFromCp(cpWhitePov);
  if (mateIn === null) {
    return null;
  }
  const own = color === 'w' ? mateIn : -mateIn;
  return own > 0 ? own : null;
}

/**
 * Jogar um SAN e o passo mais caro daqui, e as linhas se repetem: a melhor de um
 * lance e a continuacao da jogada no anterior.
 */
const steps = new Map<string, AppliedMove>();
const MAX_STEPS = 10_000;

/**
 * Ate onde a linha importa: depois da ultima captura ou promocao o saldo nao
 * muda, e bastam os dois lances que o assentam.
 */
function relevant(line: readonly San[]): readonly San[] {
  const last = line.reduce(
    (found, san, index) => (san.includes('x') || san.includes('=') ? index : found),
    -1,
  );
  return line.slice(0, Math.max(2, last + 3));
}

/** Joga a linha a partir da posicao, parando no primeiro lance que nao valida. */
export function replay(fen: Fen, line: readonly San[]): readonly AppliedMove[] {
  const moves: AppliedMove[] = [];
  let position = fen;
  // Carregar a FEN tambem pesa: a mesma partida segue enquanto der.
  let game: ChessGame | null = null;
  for (const [index, san] of relevant(line).entries()) {
    const key = `${position} ${san}`;
    let applied = steps.get(key);
    if (applied !== undefined) {
      game = null;
    } else {
      game ??= chessRules.createGame({ fen: position });
      const played = game.move(san);
      if (played === null) {
        break;
      }
      applied = played;
      if (steps.size >= MAX_STEPS) {
        steps.clear();
      }
      steps.set(key, applied);
    }
    // O ply conta a partir do comeco desta linha, nao da que foi guardada.
    moves.push(applied.ply === index + 1 ? applied : { ...applied, ply: index + 1 });
    position = applied.fenAfter;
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
export function findMaterialGain(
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
    tactic: findPreparation(own.slice(0, own.indexOf(event)), event.to),
    wonCp,
    totalCp,
  };
}

/** A tatica montada antes da captura e que mirava a casa em que ela aconteceu. */
function findPreparation(earlier: readonly AppliedMove[], square: Square): Tactic | null {
  for (const move of earlier) {
    const tactic = findTactic(move);
    if (tactic?.targets.includes(square) === true) {
      return tactic;
    }
  }
  return null;
}

/** `true` quando a peca que acabou de jogar pode ser capturada onde esta. */
function canRecapture(move: AppliedMove): boolean {
  const opponent: Color = move.color === 'w' ? 'b' : 'w';
  return capturers(boardOf(move.fenAfter), move.to, opponent).length > 0;
}

export function describeThreat(gain: MaterialGain): string {
  const { first, event, fork } = gain;
  if (event.promotion !== undefined) {
    return `Permite a promoção do peão em ${event.to}.`;
  }
  if (fork !== null) {
    return `Permite um garfo: ${figurine(fork)} ataca ${describeTargets(fork)}.`;
  }
  if (gain.tactic !== null) {
    const { label, move, present } = gain.tactic;
    return `Permite ${label}: ${figurine(move)} ${present}.`;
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

export function describeMissed(gain: MaterialGain): string {
  const { first, event, fork } = gain;
  if (event.promotion !== undefined) {
    return `Dava para promover o peão em ${event.to}.`;
  }
  if (fork !== null) {
    return `Havia um garfo: ${figurine(fork)} atacava ${describeTargets(fork)}.`;
  }
  if (gain.tactic !== null) {
    const { label, move, past } = gain.tactic;
    return `Havia ${label}: ${figurine(move)} ${past}.`;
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

/** No en passant o peao capturado esta ao lado da origem, nao no destino. */
export function capturedSquare(move: AppliedMove): Square {
  return move.isEnPassant ? `${move.to.charAt(0)}${move.from.charAt(1)}` : move.to;
}

/** "a torre de a8", na casa em que a peca estava. */
function describeCaptured(move: AppliedMove): string {
  return `${PIECE_NAME[move.captured ?? 'p']} de ${capturedSquare(move)}`;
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
