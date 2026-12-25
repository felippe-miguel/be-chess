/**
 * Assinantes das partidas online, em memoria (ADR-050). O hub so avisa que algo
 * mudou: cada conexao rele o Postgres e monta a propria visao.
 */
import type { GameId, PlayerId } from '@chesslab/game-domain';

export const MAX_CONNECTIONS_PER_PLAYER = 5;

export interface GameListener {
  playerId: PlayerId;
  /** A partida mudou. */
  changed(): void;
  /** Quem esta conectado agora. */
  presence(online: ReadonlySet<PlayerId>): void;
  close(): void;
}

export class GameHub {
  private readonly rooms = new Map<GameId, Set<GameListener>>();
  private closed = false;

  /** Devolve o cancelamento, que pode ser chamado mais de uma vez. */
  subscribe(gameId: GameId, listener: GameListener): () => void {
    if (this.closed) {
      listener.close();
      return () => {};
    }

    const room = this.rooms.get(gameId) ?? new Set<GameListener>();
    this.rooms.set(gameId, room);
    const mine = [...room].filter((other) => other.playerId === listener.playerId);
    const oldest = mine.length >= MAX_CONNECTIONS_PER_PLAYER ? mine[0] : undefined;
    if (oldest !== undefined) {
      room.delete(oldest);
      oldest.close();
    }
    room.add(listener);

    if (mine.length === 0) {
      this.broadcastPresence(room);
    } else {
      listener.presence(onlineIn(room));
    }

    return () => {
      if (!room.delete(listener)) {
        return;
      }
      if (room.size === 0) {
        this.rooms.delete(gameId);
      } else if (!onlineIn(room).has(listener.playerId)) {
        this.broadcastPresence(room);
      }
    };
  }

  publish(gameId: GameId): void {
    for (const listener of this.rooms.get(gameId) ?? []) {
      listener.changed();
    }
  }

  /** Desligamento: encerra tudo e recusa assinaturas novas. */
  closeAll(): void {
    this.closed = true;
    const listeners = [...this.rooms.values()].flatMap((room) => [...room]);
    this.rooms.clear();
    for (const listener of listeners) {
      listener.close();
    }
  }

  private broadcastPresence(room: Set<GameListener>): void {
    const online = onlineIn(room);
    for (const listener of room) {
      listener.presence(online);
    }
  }
}

function onlineIn(room: Set<GameListener>): Set<PlayerId> {
  return new Set([...room].map((listener) => listener.playerId));
}
