/**
 * Unico lugar que converte registros em DTOs de resposta. O DTO depende de quem
 * pede: cor, nomes dos jogadores e codigo de convite (ADR-052).
 */
import type { GameRepository } from '@chesslab/database';
import {
  oppositeColor,
  participantColor,
  publicName,
  type GameRecord,
  type MoveRecord,
  type PlayerId,
} from '@chesslab/game-domain';
import type { Color } from '@chesslab/chess-core';

export interface PlayerRef {
  id: PlayerId;
  name: string;
}

export type PlayerDirectory = (id: PlayerId) => PlayerRef;

/** Busca os nomes em lote, numa consulta so. */
export async function loadPlayers(
  repository: GameRepository,
  ids: readonly (PlayerId | null)[],
): Promise<PlayerDirectory> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  const names =
    wanted.length === 0
      ? new Map<PlayerId, string | null>()
      : await repository.findPlayerNames(wanted);
  return (id) => ({ id, name: publicName(names.get(id) ?? null, id) });
}

/** Quem joga de cada lado numa partida online; null fora dela ou sem jogador. */
export function seats(game: GameRecord): Record<Color, PlayerId | null> {
  if (game.opponentType !== 'online' || game.playerColor === null) {
    return { w: null, b: null };
  }
  const bySide: Record<Color, PlayerId | null> = { w: null, b: null };
  bySide[game.playerColor] = game.playerId;
  bySide[oppositeColor(game.playerColor)] = game.opponentId;
  return bySide;
}

export function toMoveDto(move: MoveRecord) {
  return {
    ply: move.ply,
    uci: move.uci,
    san: move.san,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    clockRemainingMs: move.clockRemainingMs,
  };
}

function toGameDto(game: GameRecord, viewerId: PlayerId, player: PlayerDirectory) {
  const { w, b } = seats(game);
  return {
    id: game.id,
    playerId: game.playerId,
    opponentType: game.opponentType,
    playerColor:
      game.opponentType === 'online'
        ? participantColor(game, viewerId)
        : game.playerColor,
    engine: game.engine,
    whiteName: game.whiteName,
    blackName: game.blackName,
    whiteElo: game.whiteElo,
    blackElo: game.blackElo,
    whitePlayer: w === null ? null : player(w),
    blackPlayer: b === null ? null : player(b),
    inviteCode:
      game.status === 'waiting' && game.playerId === viewerId ? game.inviteCode : null,
    drawOfferedBy: game.drawOfferedBy,
    rematchGameId: game.rematchGameId,
    sourcePgn: game.sourcePgn,
    initialFen: game.initialFen,
    currentFen: game.currentFen,
    status: game.status,
    result: game.result,
    resultReason: game.resultReason,
    timeControl: game.timeControl,
    clock:
      game.clock === null
        ? null
        : {
            whiteMs: game.clock.whiteMs,
            blackMs: game.clock.blackMs,
            running: game.clock.running,
            runningSince: game.clock.runningSince?.toISOString() ?? null,
          },
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  };
}

export async function toGameDtos(
  repository: GameRepository,
  viewerId: PlayerId,
  games: readonly GameRecord[],
) {
  const player = await loadPlayers(
    repository,
    games.flatMap((game) => Object.values(seats(game))),
  );
  return games.map((game) => toGameDto(game, viewerId, player));
}

export async function toSnapshot(
  repository: GameRepository,
  viewerId: PlayerId,
  found: { game: GameRecord; moves: readonly MoveRecord[] },
  now: Date,
) {
  const [game] = await toGameDtos(repository, viewerId, [found.game]);
  return {
    game: game!,
    moves: found.moves.map(toMoveDto),
    serverNow: now.toISOString(),
  };
}
