/**
 * O que um lance fez na posicao, em etiquetas (ADR-059). Independe do modo de
 * classificacao. Puro (ADR-008).
 *
 * Melhor nao dizer nada do que ensinar errado: erro de material so com a linha
 * da engine e a avaliacao concordando, e defeito posicional so em lance ruim.
 */
import type { AppliedMove, Color, Fen, Square } from '@bechess/chess-core';

import { pieceAt } from './attacks.js';
import { withFigurines } from './candidates.js';
import { winDrop, type MoveClassification } from './classification.js';
import {
  capturedSquare,
  describeMissed,
  describeThreat,
  describeWin,
  exclusiveFlaws,
  findMaterialGain,
  findRescue,
  mateFor,
  materialStakes,
  replay,
  threatKind,
  type MaterialGain,
  type MaterialStakes,
} from './coach.js';
import { positionalNotes } from './positional.js';
import { analysisAtPly, type MoveReview, type PositionAnalysis } from './reviewModel.js';
import { materialBalanceCp } from './sacrifice.js';
import {
  ALL_SQUARES,
  boardOf,
  findTactic,
  forkTargets,
  isHanging,
  isInCheck,
  kingSquare,
  PIECE_NAME,
  valueOf,
} from './tactics.js';

export type InsightTone = 'good' | 'bad' | 'neutral';

export type InsightFamily =
  'development' | 'tactics' | 'defense' | 'material' | 'strategy' | 'opportunity';

export interface InsightDefinition {
  /** Curto, para a etiqueta: "Ativou uma peça". */
  readonly label: string;
  readonly tone: InsightTone;
  readonly family: InsightFamily;
  /** O conceito por tras, em uma ou duas frases; `null` se nao ha o que ensinar. */
  readonly concept: string | null;
}

/** O que mostrar no tabuleiro, na posicao que o lance deixou. */
export interface InsightHighlight {
  readonly squares: readonly Square[];
  /** O lance que explica a etiqueta, como a captura que ela permite. */
  readonly arrow: { readonly from: Square; readonly to: Square } | null;
}

/** Um evento observado num lance. */
export interface Insight {
  /** Chave de `INSIGHTS`. */
  readonly id: string;
  /** O fato concreto, com as casas: "Desenvolve o cavalo." */
  readonly text: string;
  /** Ausente quando nao ha casa que ajude a entender. */
  readonly highlight?: InsightHighlight;
}

function define(
  label: string,
  tone: InsightTone,
  family: InsightFamily,
  concept: string | null,
): InsightDefinition {
  return { label, tone, family, concept };
}

/** Na ordem de prioridade: `learningSummary` usa a ordem das chaves no empate. */
export const INSIGHTS: Readonly<Record<string, InsightDefinition>> = {
  checkmate: define(
    'Deu xeque-mate',
    'good',
    'tactics',
    'No xeque-mate o rei está atacado e não há lance legal que o salve.',
  ),
  'mate-attack': define(
    'Armou o mate',
    'good',
    'tactics',
    'Com um mate forçado, o rei adversário cai mesmo contra a melhor defesa.',
  ),
  'allowed-mate': define(
    'Permitiu um mate',
    'bad',
    'tactics',
    'Antes de jogar, veja os xeques do adversário: o mate vem antes de qualquer material.',
  ),
  'missed-mate': define(
    'Deixou o mate passar',
    'bad',
    'opportunity',
    'Procure primeiro os xeques: um mate forçado vale mais que qualquer captura.',
  ),
  sacrifice: define(
    'Sacrificou material',
    'good',
    'tactics',
    'Sacrifício é entregar material em troca de algo maior, como um ataque ou mais material depois.',
  ),
  'hanging-piece': define(
    'Deixou peça pendurada',
    'bad',
    'material',
    'Uma peça está pendurada quando pode ser capturada com lucro: sem defensor, ou atacada por peça de menor valor.',
  ),
  'allowed-fork': define(
    'Permitiu um garfo',
    'bad',
    'tactics',
    'No garfo uma peça ataca duas ao mesmo tempo, e em geral só dá para salvar uma.',
  ),
  'allowed-tactic': define(
    'Permitiu uma tática',
    'bad',
    'tactics',
    'Cravada, raio X e ataque descoberto usam peças alinhadas: cuidado ao alinhar peças valiosas.',
  ),
  'lost-material': define(
    'Perdeu material',
    'bad',
    'material',
    'Conte atacantes e defensores, e o valor de cada um, antes de deixar uma troca acontecer.',
  ),
  fork: define(
    'Fez um garfo',
    'good',
    'tactics',
    'No garfo uma peça ataca duas ao mesmo tempo, e em geral o adversário só salva uma.',
  ),
  tactic: define(
    'Armou uma tática',
    'good',
    'tactics',
    'Peças alinhadas permitem cravada, raio X e ataque descoberto.',
  ),
  'won-material': define(
    'Ganhou material',
    'good',
    'material',
    'Com material a mais, trocar peças costuma facilitar a vitória.',
  ),
  promotion: define(
    'Promoveu um peão',
    'good',
    'material',
    'O peão que chega à última fileira vira dama, torre, bispo ou cavalo.',
  ),
  'ignored-threat': define(
    'Ignorou uma ameaça',
    'bad',
    'defense',
    'Depois de cada lance do adversário, pergunte o que ele passou a atacar.',
  ),
  'missed-chance': define(
    'Deixou passar chance',
    'bad',
    'opportunity',
    'Antes de um lance calmo, olhe os xeques, as capturas e as ameaças disponíveis.',
  ),
  defended: define(
    'Salvou uma peça',
    'good',
    'defense',
    'Uma peça atacada se salva saindo, ganhando um defensor, bloqueando ou capturando o atacante.',
  ),
  developed: define(
    'Desenvolveu uma peça',
    'good',
    'development',
    'Na abertura, tire cavalos e bispos da primeira fileira para que participem do jogo.',
  ),
  castled: define(
    'Fez o roque',
    'good',
    'development',
    'O roque leva o rei para o lado e traz a torre para perto do centro.',
  ),
  center: define(
    'Disputou o centro',
    'good',
    'development',
    'Quem controla as casas d4, e4, d5 e e5 move as peças com mais liberdade.',
  ),
  'passed-pawn': define(
    'Reforçou peão passado',
    'good',
    'strategy',
    'Peão passado não tem peão adversário na frente nem nas colunas vizinhas adiante dele.',
  ),
  'active-piece': define(
    'Ativou uma peça',
    'good',
    'strategy',
    'Torres rendem em colunas abertas e atrás de peões passados; no final, o rei também ataca.',
  ),
  'weak-pawns': define(
    'Enfraqueceu os peões',
    'bad',
    'strategy',
    'Peões dobrados atrapalham um ao outro, e peões isolados não têm peão vizinho que os defenda.',
  ),
  'exposed-king': define(
    'Expôs o rei',
    'bad',
    'defense',
    'Os peões à frente do rei e o direito de rocar são a proteção dele.',
  ),
  'early-queen': define(
    'Moveu a dama cedo',
    'bad',
    'development',
    'A dama que sai cedo é atacada por peças menores, e o adversário ganha tempo.',
  ),
  'same-piece': define(
    'Repetiu a peça',
    'bad',
    'development',
    'Na abertura, mover a mesma peça de novo atrasa a entrada das outras.',
  ),
  check: define('Deu xeque', 'neutral', 'tactics', null),
  capture: define('Fez uma captura', 'neutral', 'material', null),
};

const BAD: ReadonlySet<MoveClassification> = new Set([
  'inaccuracy',
  'mistake',
  'blunder',
  'miss',
]);

const STRONG: ReadonlySet<MoveClassification> = new Set([
  'brilliant',
  'great',
  'best',
  'excellent',
]);

/** Menor `lostCp` possivel em `materialStakes`: abaixo disso nem vale comparar. */
const MIN_STAKE_CP = 50;

/** Queda de chance de vitoria, em pontos, que um defeito posicional explica. */
const MAX_FLAW_DROP = 20;

/** Mate perdido mais longo que isto nao e licao para quem esta aprendendo. */
const MAX_MISSED_MATE = 5;

const NO_STAKES: MaterialStakes = { lost: null, lostCp: 0, missed: null };

/** O que os detectores leem de um lance. */
interface Context {
  readonly review: MoveReview;
  readonly move: AppliedMove;
  /** O lance jogado seguido da linha que a engine espera. */
  readonly line: readonly AppliedMove[];
  readonly best: AppliedMove | undefined;
  readonly previousFen: Fen | undefined;
}

type Add = (id: string, text: string, highlight?: InsightHighlight | null) => void;

interface Cached {
  readonly before: PositionAnalysis;
  readonly previous: PositionAnalysis | undefined;
  readonly classification: MoveClassification;
  readonly insights: readonly Insight[];
}

/** A analise funda, o painel e o aprendizado pedem o mesmo lance varias vezes. */
const cache = new WeakMap<PositionAnalysis, Cached>();

/** As etiquetas do lance, da mais importante para a menos. */
export function moveInsights(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
): readonly Insight[] {
  const before = analysisAtPly(analyses, review.ply - 1);
  const after = analysisAtPly(analyses, review.ply);
  if (before === undefined || after === undefined) {
    return [];
  }
  const previous = analysisAtPly(analyses, review.ply - 2);
  const { classification } = review;
  const cached = cache.get(after);
  if (
    cached?.before === before &&
    cached.previous === previous &&
    cached.classification === classification
  ) {
    return cached.insights;
  }
  const insights = readMove(review, analyses, before, after);
  cache.set(after, { before, previous, classification, insights });
  return insights;
}

function readMove(
  review: MoveReview,
  analyses: readonly PositionAnalysis[],
  before: PositionAnalysis,
  after: PositionAnalysis,
): readonly Insight[] {
  const line = replay(before.fen, [
    review.san,
    ...(after.candidates[0]?.continuationSan ?? []),
  ]);
  const move = line[0];
  if (move === undefined) {
    return [];
  }
  if (move.isCheckmate) {
    return [{ id: 'checkmate', text: 'Dá xeque-mate.' }];
  }

  const mover = review.color;
  const opponent: Color = mover === 'w' ? 'b' : 'w';
  const best = before.candidates.find((candidate) => candidate.uci === review.bestMove);
  const context: Context = {
    review,
    move,
    line,
    best: replay(before.fen, best === undefined ? [] : [best.san])[0],
    previousFen: analysisAtPly(analyses, review.ply - 2)?.fen,
  };
  // Perda bruta do lado que jogou, sem o teto de `clampCp`.
  const lossCp = (review.cpBefore - review.cpAfter) * (mover === 'w' ? 1 : -1);
  const bad = BAD.has(review.classification);

  const found: Insight[] = [];
  const add: Add = (id, text, highlight) =>
    found.push(
      highlight === undefined || highlight === null
        ? { id, text }
        : { id, text, highlight },
    );

  const reply = after.candidates[0];
  const mateAgainst = mateFor(review.cpAfter, opponent);
  const allowsMate =
    reply !== undefined &&
    mateAgainst !== null &&
    mateFor(review.cpBefore, opponent) === null;

  const mateIn = mateFor(review.cpAfter, mover);
  if (mateIn !== null && mateFor(review.cpBefore, mover) === null) {
    add('mate-attack', `Leva a mate em ${String(mateIn)}.`);
  }
  // Lance unico, ou o proprio melhor: o mate ja vinha, so apareceu agora.
  if (allowsMate && !review.playedBest && review.classification !== 'forced') {
    add(
      'allowed-mate',
      `Permite mate em ${String(mateAgainst)}, começando por ${withFigurines(reply.san, opponent)}.`,
      matedKing(move, line[1]),
    );
  }
  const missedMate = mateFor(review.cpBefore, mover);
  if (
    best !== undefined &&
    !review.playedBest &&
    missedMate !== null &&
    missedMate <= MAX_MISSED_MATE &&
    mateIn === null
  ) {
    add(
      'missed-mate',
      `Havia mate em ${String(missedMate)}, começando por ${withFigurines(best.san, mover)}.`,
    );
  }
  if (review.classification === 'brilliant') {
    add('sacrifice', 'Entrega material, e a posição continua de pé.');
  }

  // Gambito de teoria e sacrificio brilhante entregam material de proposito.
  const judged =
    review.classification !== 'book' && review.classification !== 'brilliant';
  const stakes =
    judged && lossCp >= MIN_STAKE_CP ? materialStakes(review, analyses) : NO_STAKES;
  // Em lance forte, um peao a mais na linha costuma ser sacrificio: exige tudo.
  const confirmed = STRONG.has(review.classification) ? 1 : 0.5;
  const lost =
    !allowsMate && stakes.lost !== null && lossCp >= stakes.lostCp * confirmed
      ? stakes.lost
      : null;
  if (lost !== null) {
    add(lostId(lost), describeThreat(lost), threatHighlight(line, lost));
  }
  // O que o lance faz de bom nao vale se ele perde material ou leva mate.
  const sound =
    mateAgainst === null && lost === null && findMaterialGain(line, opponent) === null;
  if (sound && !bad) {
    addAttack(context, add);
  }
  // A avaliacao precisa sentir a peca: troca que o melhor lance tambem faria nao.
  if (lost !== null && lossCp >= valueOf(lost.event.captured ?? 'p') / 2) {
    const ignored = ignoredThreat(move, lost);
    if (ignored !== null) {
      add('ignored-threat', ignored, captureHighlight(line, lost.event));
    }
  }
  if (
    !allowsMate &&
    bad &&
    stakes.missed !== null &&
    !recaptured(move, stakes.missed) &&
    lossCp >= stakes.missed.wonCp / 2 &&
    !found.some(({ id }) => id === 'missed-mate')
  ) {
    add('missed-chance', describeMissed(stakes.missed));
  }
  if (sound && !bad) {
    const rescue = findRescue(move);
    // Peca que sai capturando e troca, nao fuga.
    if (rescue !== null && !(move.isCapture && rescue.escaped)) {
      add('defended', rescue.text, { squares: [rescue.square], arrow: null });
    }
  }
  if (!allowsMate) {
    const obliged =
      review.classification === 'forced' || isInCheck(boardOf(move.fenBefore), mover);
    addMerits(context, sound, obliged, add);
  }
  // Peao dobrado ou dama cedo nao explicam uma queda grande: melhor calar.
  if (bad && winDrop(review.cpBefore, review.cpAfter, mover) <= MAX_FLAW_DROP) {
    addFlaws(context, add);
  }
  if (found.length === 0) {
    addNeutral(context, add);
  }
  return found;
}

/** O rei que vai levar o mate, com o primeiro lance dele. */
function matedKing(move: AppliedMove, reply: AppliedMove | undefined) {
  const king = kingSquare(boardOf(move.fenAfter), move.color);
  return king === undefined || reply === undefined
    ? null
    : { squares: [king], arrow: { from: reply.from, to: reply.to } };
}

/**
 * As pecas de `squares`, se ja estao na posicao da tela como estarao antes de
 * `setup`; a seta so quando ele e a resposta imediata, unico caso em que e legal.
 */
function standingHighlight(
  line: readonly AppliedMove[],
  setup: AppliedMove,
  squares: readonly Square[],
  arrow: AppliedMove | null,
): InsightHighlight | null {
  const [move] = line;
  if (move === undefined || squares.length === 0) {
    return null;
  }
  const now = boardOf(move.fenAfter);
  const then = boardOf(setup.fenBefore);
  // Pelo ply, e nao pelo objeto: `setup` pode vir de outra leitura da mesma linha.
  const between = line.slice(1, setup.ply - 1);
  const stands = squares.every((square) => {
    const piece = pieceAt(now, square);
    return (
      piece?.color === move.color &&
      piece.type === pieceAt(then, square)?.type &&
      between.every((other) => other.from !== square && other.to !== square)
    );
  });
  return stands
    ? {
        squares,
        arrow: arrow?.ply === 2 ? { from: arrow.from, to: arrow.to } : null,
      }
    : null;
}

/** A peca que `event` vai tomar. */
function captureHighlight(line: readonly AppliedMove[], event: AppliedMove) {
  return event.captured === undefined
    ? null
    : standingHighlight(line, event, [capturedSquare(event)], event);
}

/** Na mesma ordem de casos de `describeThreat`, para a casa ser a da frase. */
function threatHighlight(line: readonly AppliedMove[], lost: MaterialGain) {
  const { event, fork, tactic } = lost;
  if (event.promotion === undefined && fork !== null) {
    return standingHighlight(line, fork, forkTargets(fork), fork);
  }
  if (event.promotion === undefined && tactic !== null) {
    return standingHighlight(line, tactic.move, tactic.marks, tactic.move);
  }
  return captureHighlight(line, event);
}

/** Os alvos do garfo ou da tatica que o proprio lance montou. */
function targetHighlight(squares: readonly Square[]): InsightHighlight | null {
  return squares.length === 0 ? null : { squares, arrow: null };
}

function lostId(lost: MaterialGain): string {
  const kind = threatKind(lost);
  if (kind === 'fork') {
    return 'allowed-fork';
  }
  if (
    kind === 'pin' ||
    kind === 'skewer' ||
    kind === 'discovered-attack' ||
    kind === 'trapped-piece'
  ) {
    return 'allowed-tactic';
  }
  // Peao solto e peca capturada so depois de uma sequencia nao sao "pendurada".
  return kind === 'hanging-piece' &&
    lost.event === lost.first &&
    lost.event.captured !== 'p'
    ? 'hanging-piece'
    : 'lost-material';
}

/** `true` quando o lance tomou na mesma casa o que havia para ganhar ali. */
function recaptured(move: AppliedMove, { first, event }: MaterialGain): boolean {
  return move.isCapture && event === first && event.to === move.to;
}

/** A peca que ja estava atacada, nao se mexeu nem foi salva, e caiu. */
function ignoredThreat(move: AppliedMove, { event }: MaterialGain): string | null {
  const square = event.to;
  if (square === move.from || square === move.to || event.captured === 'p') {
    return null;
  }
  const before = boardOf(move.fenBefore);
  const piece = pieceAt(before, square);
  if (
    piece?.color !== move.color ||
    piece.type !== event.captured ||
    !isHanging(before, square) ||
    !isHanging(boardOf(move.fenAfter), square)
  ) {
    return null;
  }
  const name = PIECE_NAME[piece.type];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${square} já estava sob ataque, e o lance não resolveu isso.`;
}

/** Quanto o lado ainda deve recuperar da captura que o adversario acabou de fazer. */
function debtCp({ move, previousFen }: Context): number {
  return previousFen === undefined
    ? 0
    : Math.max(
        0,
        materialBalanceCp(previousFen, move.color) -
          materialBalanceCp(move.fenBefore, move.color),
      );
}

/** Garfo, tatica, ganho de material e promocao de um lance que nao e ruim. */
function addAttack(context: Context, add: Add): void {
  const { review, move, line } = context;
  const gain = findMaterialGain(line, move.color);
  // Captura distante na linha nao e merito deste lance.
  const near =
    gain !== null &&
    line.filter((other) => other.color === move.color).indexOf(gain.event) <= 1;
  if (near && gain.totalCp > debtCp(context)) {
    if (gain.fork === move) {
      add('fork', describeWin(gain), targetHighlight(forkTargets(move)));
      return;
    }
    if (gain.tactic?.move === move) {
      // Se a frase fala de um garfo mais adiante, as pecas dele ainda nao estao.
      const marks = gain.fork === null ? gain.tactic.marks : [];
      add('tactic', describeWin(gain), targetHighlight(marks));
      return;
    }
    if (gain.event === move && move.promotion === undefined) {
      add('won-material', describeWin(gain));
      return;
    }
  }
  if (move.promotion !== undefined) {
    add('promotion', `Promove o peão em ${move.to}.`);
    return;
  }
  // Sem captura na linha, so a geometria: exige lance forte, e peca presa nao conta.
  if (!STRONG.has(review.classification)) {
    return;
  }
  const tactic = findTactic(move);
  if (
    tactic !== null &&
    tactic.label !== 'uma peça presa' &&
    !isHanging(boardOf(move.fenAfter), move.to)
  ) {
    const piece = withFigurines(move.san, move.color);
    add(
      'tactic',
      `Faz ${tactic.label}: ${piece} ${tactic.present}.`,
      targetHighlight(tactic.marks),
    );
  }
}

/**
 * Meritos posicionais; sem `sound`, so o roque, que continua verdade. Em lance
 * obrigado, onde o rei foi parar nao e escolha.
 */
function addMerits(
  { review, move }: Context,
  sound: boolean,
  obliged: boolean,
  add: Add,
): void {
  const notes = positionalNotes(move).merits;
  const note = (id: string) => notes.find((item) => item.id === id);
  const develop = note('develop');
  // Peca que sai para ser tomada nao se desenvolveu.
  if (develop !== undefined && sound) {
    add('developed', `${develop.text.slice(0, -1)} para ${move.to}.`);
  }
  const castle = note('castle');
  if (castle !== undefined) {
    add('castled', castle.text);
  }
  if (!sound) {
    return;
  }
  if (note('center') !== undefined) {
    add('center', `Ocupa o centro com o peão em ${move.to}.`);
  }
  if (BAD.has(review.classification)) {
    return;
  }
  const passed = move.promotion === undefined ? note('passed') : undefined;
  // Sem captura, o unico peao que pode ter virado passado e o que andou.
  const pawn = move.piece === 'p' && !move.isCapture ? targetHighlight([move.to]) : null;
  if (passed !== undefined) {
    add('passed-pawn', passed.text, pawn);
  } else if (note('advance') !== undefined && move.promotion === undefined) {
    add('passed-pawn', `Avança o peão passado para ${move.to}.`, pawn);
  }
  const active = note('behind') ?? note('file') ?? (obliged ? undefined : note('king'));
  if (active !== undefined) {
    add('active-piece', active.text);
  }
}

const FLAW_IDS: Readonly<Record<string, string>> = {
  doubled: 'weak-pawns',
  isolated: 'weak-pawns',
  shield: 'exposed-king',
  castling: 'exposed-king',
  queen: 'early-queen',
  twice: 'same-piece',
};

/** Os peoes isolados: sem peao proprio nas colunas vizinhas. */
function isolatedPawns(pawns: readonly Square[]): readonly Square[] {
  return pawns.filter(
    (square) =>
      !pawns.some((other) => Math.abs(other.charCodeAt(0) - square.charCodeAt(0)) === 1),
  );
}

/** As casas do defeito, na mesma leitura de `positionalNotes`. */
function flawSquares(move: AppliedMove, flaw: string): readonly Square[] {
  const pawns = (fen: Fen) => {
    const board = boardOf(fen);
    return ALL_SQUARES.filter((square) => {
      const piece = pieceAt(board, square);
      return piece?.type === 'p' && piece.color === move.color;
    });
  };
  if (flaw === 'shield' || flaw === 'castling') {
    const king = kingSquare(boardOf(move.fenAfter), move.color);
    return king === undefined ? [] : [king];
  }
  // So um lance de peao dobra peoes, e sempre na coluna de destino.
  if (flaw === 'doubled') {
    return pawns(move.fenAfter).filter((square) => square.charAt(0) === move.to[0]);
  }
  if (flaw === 'isolated') {
    const before = isolatedPawns(pawns(move.fenBefore));
    const lonely = isolatedPawns(pawns(move.fenAfter)).find(
      (square) => !before.includes(square),
    );
    return lonely === undefined ? [] : [lonely];
  }
  return [];
}

/** Defeitos do lance ruim que o melhor lance nao teria. */
function addFlaws({ move, best }: Context, add: Add): void {
  const seen = new Set<string>();
  for (const flaw of exclusiveFlaws(move, best)) {
    const id = FLAW_IDS[flaw.id];
    if (id !== undefined && !seen.has(id)) {
      seen.add(id);
      add(id, flaw.text, targetHighlight(flawSquares(move, flaw.id)));
    }
  }
}

function addNeutral(context: Context, add: Add): void {
  const { move } = context;
  if (move.san.endsWith('+')) {
    add('check', 'Dá xeque no rei adversário.');
  } else if (move.isCapture) {
    add(
      'capture',
      debtCp(context) > 0 ? `Recaptura em ${move.to}.` : `Captura em ${move.to}.`,
    );
  }
}
