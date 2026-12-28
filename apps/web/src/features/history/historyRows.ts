/**
 * Texto derivado para a tela de historico de partidas: oponente, resultado
 * e data/hora. Sem import de React ou DOM — testavel em Node puro (ADR-008).
 *
 * `describeResult` nao reaproveita `describeOutcome` de
 * `../game/moveResolution.ts`: aquela funcao deriva o vencedor do xeque-mate
 * a partir de `snapshot.turn` (de quem e a vez *apos* o mate), que o
 * `GameDto` da API nao carrega. Aqui o vencedor vem direto do campo
 * `result` (`GameOutcome`), que a API ja persiste — mais direto do que
 * reconstruir uma snapshot so para reusar a logica. O vocabulario dos
 * quatro motivos de empate e o mesmo das duas funcoes, por coincidirem nos
 * cinco `GameOverReason`.
 */
import { findLevel } from '@bechess/chess-engine';

import type {
  GameDto,
  GameEndReasonDto,
  GameOutcomeDto,
  PlayerColor,
} from '../../services/api.js';
import { opponentName } from '../online/onlineSync.js';
import { playedAt } from './gameOrigin.js';
import { outcomeOf, ownColor, type Outcome } from '../stats/stats.js';

/** "alice × bob" numa partida importada, ou null se o PGN nao trazia nomes. */
export function describePlayers(
  game: Pick<GameDto, 'whiteName' | 'blackName'>,
): string | null {
  if (game.whiteName === null && game.blackName === null) {
    return null;
  }
  return `${game.whiteName ?? 'Brancas'} × ${game.blackName ?? 'Pretas'}`;
}

/**
 * Os nomes, quando a partida os tem; senao "Hot-seat" ou "Computador — <rotulo
 * do ladder>", com fallback por Elo.
 */
export function describeOpponent(game: GameDto): string {
  if (game.opponentType === 'online') {
    const name = opponentName(game);
    return name === null ? 'Online' : `Online — ${name}`;
  }
  const players = describePlayers(game);
  if (players !== null) {
    return players;
  }
  if (game.opponentType === 'human') {
    return 'Hot-seat';
  }
  if (game.engine === null) {
    return 'Computador';
  }
  const level = findLevel(game.engine.level);
  if (level !== undefined) {
    return `Computador — ${level.label}`;
  }
  if (game.engine.elo !== null) {
    return `Computador — ~${game.engine.elo} Elo`;
  }
  return 'Computador';
}

/** O resultado que o PGN importado declara, sem dizer como a partida acabou. */
export function describeDeclaredResult(result: GameOutcomeDto): string {
  if (result === '1/2-1/2') {
    return 'Empate';
  }
  return result === '1-0' ? 'Vitória das brancas' : 'Vitória das pretas';
}

/**
 * A online em andamento ou encerrada e tambem do adversario: o servidor nao
 * deixa excluir. A importada por outra pessoa (`spectator`) e so dela.
 */
export function canDeleteGame(
  game: Pick<GameDto, 'opponentType' | 'status' | 'viewerRole'>,
): boolean {
  return (
    game.viewerRole === 'participant' &&
    (game.opponentType !== 'online' ||
      game.status === 'waiting' ||
      game.status === 'abandoned')
  );
}

/** Identifica a mesma partida entre as copias importadas por jogadores diferentes. */
export function matchKey(game: GameDto): string {
  return game.sourcePgn === null
    ? game.id
    : JSON.stringify([game.whiteName, game.blackName, game.initialFen, game.currentFen]);
}

const END_REASONS: Readonly<Record<GameEndReasonDto, string>> = {
  checkmate: 'xeque-mate',
  resignation: 'desistência',
  abandonment: 'abandono',
  timeout: 'tempo',
  agreement: 'acordo',
  stalemate: 'afogamento',
  insufficient_material: 'material insuficiente',
  threefold_repetition: 'repetição tripla',
  fifty_move_rule: 'regra dos 50 movimentos',
};

/** Texto em portugues do desfecho da partida. */
export function describeResult(game: GameDto): string {
  if (game.status === 'waiting') {
    return 'Aguardando adversário';
  }
  if (game.status === 'in_progress') {
    return 'Em andamento';
  }
  if (game.status === 'abandoned') {
    return game.opponentType === 'online' ? 'Cancelada' : 'Abandonada';
  }
  if (game.result === null) {
    return 'Finalizada';
  }
  if (game.resultReason === null) {
    return describeDeclaredResult(game.result);
  }
  return `${describeDeclaredResult(game.result)} (${END_REASONS[game.resultReason]})`;
}

export interface GameBadge {
  readonly label: string;
  readonly tone: 'live' | 'win' | 'draw' | 'loss';
}

const OUTCOME_BADGES: Readonly<Record<Outcome, GameBadge>> = {
  wins: { label: 'Vitória', tone: 'win' },
  draws: { label: 'Empate', tone: 'draw' },
  losses: { label: 'Derrota', tone: 'loss' },
};

/** O jogador de quem e a lista: a propria conta ou o perfil visitado. */
export interface ListOwner {
  readonly id: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  /** Nomes dele nos PGN importados, para saber de que lado jogou. */
  readonly importNames: readonly string[];
}

/**
 * Quem fica embaixo no bloco: quem esta olhando, se jogou a partida; senao, o
 * dono da lista. `null` quando nao se sabe o lado (hot-seat, ou importada sem um
 * nome dele — ver `ownColor`).
 */
export function bottomColor(
  game: GameDto,
  viewerId: string,
  names: readonly string[],
): PlayerColor | null {
  if (game.whitePlayer?.id === viewerId) {
    return 'w';
  }
  if (game.blackPlayer?.id === viewerId) {
    return 'b';
  }
  return ownColor(game, names);
}

/**
 * A etiqueta da linha, do ponto de vista de quem jogou de `color`. `null` quando
 * nao ha o que dizer: partida em espera ou abandonada, ou vitoria sem lado
 * conhecido.
 */
export function gameBadge(game: GameDto, color: PlayerColor | null): GameBadge | null {
  if (game.status === 'in_progress') {
    return { label: 'Em andamento', tone: 'live' };
  }
  const outcome = outcomeOf(game, color);
  return outcome === null ? null : OUTCOME_BADGES[outcome];
}

export interface GameSide {
  /** Conta deste lado; null para o motor e para quem nao tem conta. */
  readonly playerId: string | null;
  readonly name: string;
  readonly elo: number | null;
  readonly avatarUrl: string | null;
}

/** Quem jogou de `color`. `owner` so vem quando esse lado e o do dono da lista. */
export function gameSide(
  game: GameDto,
  color: PlayerColor,
  owner: Pick<ListOwner, 'id' | 'name' | 'avatarUrl'> | null,
): GameSide {
  const isWhite = color === 'w';
  if (game.opponentType === 'online') {
    const player = isWhite ? game.whitePlayer : game.blackPlayer;
    return {
      playerId: player?.id ?? null,
      name: player?.name ?? 'Adversário',
      elo: null,
      avatarUrl: player?.avatarUrl ?? null,
    };
  }
  if (game.opponentType === 'engine' && owner === null) {
    return {
      playerId: null,
      name: describeOpponent(game),
      elo: null,
      avatarUrl: null,
    };
  }
  const sideName = isWhite ? 'Brancas' : 'Pretas';
  // Importada entre duas contas traz o jogador de cada lado; o nome e o do PGN.
  const player = isWhite ? game.whitePlayer : game.blackPlayer;
  return {
    playerId: player?.id ?? owner?.id ?? null,
    name: (isWhite ? game.whiteName : game.blackName) ?? owner?.name ?? sideName,
    elo: isWhite ? game.whiteElo : game.blackElo,
    avatarUrl: player?.avatarUrl ?? owner?.avatarUrl ?? null,
  };
}

/** Lances completos, como se conta em xadrez: o das pretas nao soma outro. */
export function moveCount(game: Pick<GameDto, 'initialFen' | 'currentFen'>): number {
  // A FEN ja traz a vez e o numero do lance; a listagem nao manda os lances.
  const plies = (fen: string) => {
    const fields = fen.split(' ');
    return 2 * Number(fields[5] ?? 1) + (fields[1] === 'b' ? 1 : 0);
  };
  return Math.ceil((plies(game.currentFen) - plies(game.initialFen)) / 2);
}

/**
 * A linha de baixo dos jogadores: quantos lances e como acabou. Sem etiqueta, o
 * desfecho vai por extenso, porque nada mais no bloco diz quem venceu.
 */
export function gameDetails(game: GameDto, hasBadge: boolean): string[] {
  const details: string[] = [];
  if (game.opponentType === 'human' && describePlayers(game) === null) {
    details.push('Hot-seat');
  }
  const moves = moveCount(game);
  if (moves > 0) {
    details.push(`${String(moves)} ${moves === 1 ? 'lance' : 'lances'}`);
  }
  if (!hasBadge) {
    details.push(describeResult(game));
  } else if (game.resultReason !== null) {
    const reason = END_REASONS[game.resultReason];
    details.push(reason.charAt(0).toUpperCase() + reason.slice(1));
  }
  return details;
}

/**
 * Remove a partida de id `id` da lista carregada, sem recarregar do
 * servidor — usada apos um `DELETE /games/:id` bem-sucedido na tela de
 * historico. Lista nova; nao muta `games`.
 */
export function removeGameRow(games: GameDto[], id: string): GameDto[] {
  return games.filter((game) => game.id !== id);
}

/** A pagina seguinte no fim da lista, sem repetir o que ja esta nela. */
export function sortByPlayed(games: readonly GameDto[]): GameDto[] {
  return [...games].sort((a, b) => Date.parse(playedAt(b)) - Date.parse(playedAt(a)));
}

/** Data e hora em pt-BR a partir de um ISO 8601. Entrada invalida devolve `''`. */
export function formatPlayedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

/** So a data, por extenso ("23 de dez. de 2026"). Entrada invalida devolve `''`. */
export function formatPlayedOn(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(date);
}

/** Para linha estreita: "24 de dez." no ano corrente, a data curta fora dele. */
export function formatDayMonth(iso: string, now: Date): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat(
    'pt-BR',
    date.getFullYear() === now.getFullYear()
      ? { day: 'numeric', month: 'short' }
      : { dateStyle: 'short' },
  ).format(date);
}
