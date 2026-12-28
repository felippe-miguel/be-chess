/**
 * Unico lugar que converte registros em DTOs de resposta. O DTO depende de quem
 * pede: cor, nomes dos jogadores e codigo de convite (ADR-052).
 */
import type { AccountProfile, GameRepository, PlayerProfile } from '@bechess/database';
import {
  importedSide,
  noRatings,
  oppositeColor,
  participantColor,
  publicName,
  type GameRecord,
  type MoveRecord,
  type PlayerId,
  type SpeedRatings,
} from '@bechess/game-domain';
import type { Color } from '@bechess/chess-core';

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
    classificationMode: profile.classificationMode,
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

type Seats = Record<Color, PlayerId | null>;

/**
 * Como `seats`, mais a importada entre duas contas: o lado de quem importou e o
 * de outra conta que declarou o nome do outro lado.
 */
async function loadSeats(
  repository: GameRepository,
  games: readonly GameRecord[],
): Promise<(game: GameRecord) => Seats> {
  const imports = games.filter(
    (game) => game.sourcePgn !== null && game.status === 'finished',
  );
  if (imports.length === 0) {
    return seats;
  }
  const importers = await repository.findPlayers([
    ...new Set(imports.map((game) => game.playerId)),
  ]);
  const owners = await repository.findImportNameOwners([
    ...new Set(
      imports
        .flatMap((game) => [game.whiteName, game.blackName])
        .filter((name) => name !== null),
    ),
  ]);
  const paired = new Map<GameRecord, Seats>();
  for (const game of imports) {
    const side = importedSide(game, importers.get(game.playerId)?.importNames ?? []);
    if (side === null) {
      continue;
    }
    const otherName = side === 'w' ? game.blackName : game.whiteName;
    const other = otherName === null ? undefined : owners.get(otherName);
    if (other === undefined || other === game.playerId) {
      continue;
    }
    const bySide: Seats = { w: null, b: null };
    bySide[side] = game.playerId;
    bySide[oppositeColor(side)] = other;
    paired.set(game, bySide);
  }
  return (game) => paired.get(game) ?? seats(game);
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

/**
 * Na importada, o lado vem dos nomes de quem se olha. A cor gravada e de quem
 * importou, e so vale para os outros quando os nomes nao decidem.
 */
function colorFor(
  game: GameRecord,
  perspectiveId: PlayerId,
  names: readonly string[],
): Color | null {
  if (game.opponentType === 'online') {
    return participantColor(game, perspectiveId);
  }
  if (game.sourcePgn === null || game.status !== 'finished') {
    return game.playerColor;
  }
  const side = importedSide(game, names);
  return game.playerId === perspectiveId
    ? (game.playerColor ?? side)
    : (side ?? game.playerColor);
}

/** `perspectiveId` e de quem e `playerColor`: o proprio leitor ou o perfil visitado. */
function toGameDto(
  game: GameRecord,
  viewerId: PlayerId,
  perspectiveId: PlayerId,
  player: PlayerDirectory,
  names: readonly string[],
  { w, b }: Seats,
) {
  return {
    id: game.id,
    playerId: game.playerId,
    opponentType: game.opponentType,
    playerColor: colorFor(game, perspectiveId, names),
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
  const seatsOf = await loadSeats(repository, games);
  const player = await loadPlayers(
    repository,
    games.flatMap((game) => Object.values(seatsOf(game))),
  );
  const profile = games.some((game) => game.sourcePgn !== null)
    ? (await repository.findPlayers([perspectiveId])).get(perspectiveId)
    : undefined;
  const names = profile?.importNames ?? [];
  return games.map((game) =>
    toGameDto(game, viewerId, perspectiveId, player, names, seatsOf(game)),
  );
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
