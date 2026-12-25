/**
 * Unico lugar que converte registros em DTOs de resposta. O DTO depende de quem
 * pede: cor, nomes dos jogadores e codigo de convite (ADR-052).
 */
import type { AccountProfile, GameRepository, PlayerProfile } from '@chesslab/database';
import {
  noRatings,
  oppositeColor,
  participantColor,
  publicName,
  type GameRecord,
  type MoveRecord,
  type PlayerId,
  type SpeedRatings,
} from '@chesslab/game-domain';
import type { Color } from '@chesslab/chess-core';

export interface PlayerRef {
  id: PlayerId;
  name: string;
  avatarUrl: string | null;
}

export function avatarUrl(id: PlayerId, version: number | null): string | null {
  return version === null ? null : `/api/v1/players/${id}/avatar?v=${version}`;
}

export function toPlayerRef(id: PlayerId, profile: PlayerProfile | undefined): PlayerRef {
  return {
    id,
    name: publicName(profile?.displayName ?? null, id),
    avatarUrl: avatarUrl(id, profile?.avatarVersion ?? null),
  };
}

/** O que um jogador mostra aos outros. Campo a campo: e-mail nunca entra. */
export function toPlayerDto(profile: PlayerProfile, ratings: SpeedRatings | undefined) {
  return {
    ...toPlayerRef(profile.id, profile),
    bio: profile.bio,
    importNames: profile.importNames,
    createdAt: profile.createdAt.toISOString(),
    ratings: ratings ?? noRatings(),
  };
}

/** A propria conta: o unico DTO com e-mail. */
export function toAccountDto(profile: AccountProfile) {
  return {
    ...toPlayerRef(profile.id, profile),
    email: profile.email,
    displayName: profile.displayName,
    bio: profile.bio,
    importNames: profile.importNames,
    boardTheme: profile.boardTheme,
    pieceSet: profile.pieceSet,
  };
}

export type PlayerDirectory = (id: PlayerId) => PlayerRef;

/** Busca os nomes em lote, numa consulta so. */
export async function loadPlayers(
  repository: GameRepository,
  ids: readonly (PlayerId | null)[],
): Promise<PlayerDirectory> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  const profiles =
    wanted.length === 0
      ? new Map<PlayerId, PlayerProfile>()
      : await repository.findPlayers(wanted);
  return (id) => toPlayerRef(id, profiles.get(id));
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

/** `perspectiveId` e de quem e `playerColor`: o proprio leitor ou o perfil visitado. */
function toGameDto(
  game: GameRecord,
  viewerId: PlayerId,
  perspectiveId: PlayerId,
  player: PlayerDirectory,
) {
  const { w, b } = seats(game);
  return {
    id: game.id,
    playerId: game.playerId,
    opponentType: game.opponentType,
    playerColor:
      game.opponentType === 'online'
        ? participantColor(game, perspectiveId)
        : game.playerColor,
    viewerRole:
      game.playerId === viewerId || game.opponentId === viewerId
        ? ('participant' as const)
        : ('spectator' as const),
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
  perspectiveId: PlayerId = viewerId,
) {
  const player = await loadPlayers(
    repository,
    games.flatMap((game) => Object.values(seats(game))),
  );
  return games.map((game) => toGameDto(game, viewerId, perspectiveId, player));
}

/** Itens de listagem: o DTO mais a precisao do ponto de vista escolhido. */
export async function toListedGames(
  repository: GameRepository,
  viewerId: PlayerId,
  games: readonly GameRecord[],
  perspectiveId: PlayerId = viewerId,
) {
  const accuracies = await repository.findAccuracies(
    perspectiveId,
    games.map((game) => game.id),
  );
  const dtos = await toGameDtos(repository, viewerId, games, perspectiveId);
  return dtos.map((game) => ({ ...game, accuracy: accuracies.get(game.id) ?? null }));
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
