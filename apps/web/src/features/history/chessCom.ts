/** API publica do chess.com (ADR-037): o navegador fala direto com ela, sem chave. */
import type { GameDto } from '../../services/api.js';
import { pgnHeader } from './gameOrigin.js';

const BASE = 'https://api.chess.com/pub/player';

export interface ChessComGame {
  readonly link: string;
  readonly pgn: string;
  readonly white: string;
  readonly black: string;
  readonly result: string;
  readonly endedAt: number;
}

interface ArchivedGame {
  url: string;
  pgn?: string;
  rules: string;
  end_time: number;
}

async function read<T>(url: string, fetchImpl: typeof fetch): Promise<T> {
  const response = await fetchImpl(url);
  if (response.status === 404) {
    throw new RangeError('Usuário não encontrado no chess.com.');
  }
  if (!response.ok) {
    throw new RangeError('O chess.com não respondeu. Tente de novo em instantes.');
  }
  return (await response.json()) as T;
}

function playerUrl(username: string): string {
  return `${BASE}/${encodeURIComponent(username.trim().toLowerCase())}/games`;
}

/** Meses com partidas, "AAAA/MM", do mais recente ao mais antigo. */
export async function listMonths(
  username: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const { archives } = await read<{ archives: string[] }>(
    `${playerUrl(username)}/archives`,
    fetchImpl,
  );
  return archives.map((url) => url.slice(-7)).reverse();
}

/** So xadrez padrao: variantes (Chess960 etc.) o BeChess nao joga. */
export async function listMonthGames(
  username: string,
  month: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ChessComGame[]> {
  const { games } = await read<{ games: ArchivedGame[] }>(
    `${playerUrl(username)}/${month}`,
    fetchImpl,
  );
  return games
    .flatMap((game) => {
      const { pgn } = game;
      if (game.rules !== 'chess' || pgn === undefined) {
        return [];
      }
      return [
        {
          link: pgnHeader(pgn, 'Link') ?? game.url,
          pgn,
          white: pgnHeader(pgn, 'White') ?? '',
          black: pgnHeader(pgn, 'Black') ?? '',
          result: pgnHeader(pgn, 'Result') ?? '*',
          endedAt: game.end_time * 1000,
        },
      ];
    })
    .sort((a, b) => b.endedAt - a.endedAt);
}

/**
 * O nome com as maiusculas do PGN: `importNames` compara exato, e o usuario
 * digita de qualquer jeito. Null se nenhuma partida o traz.
 */
export function canonicalName(
  games: readonly ChessComGame[],
  username: string,
): string | null {
  const wanted = username.trim().toLowerCase();
  return (
    games
      .flatMap((game) => [game.white, game.black])
      .find((name) => name.toLowerCase() === wanted) ?? null
  );
}

/** Os `[Link]` das partidas que ja estao no historico. */
export function importedLinks(games: readonly Pick<GameDto, 'sourcePgn'>[]): Set<string> {
  return new Set(games.flatMap((game) => pgnHeader(game.sourcePgn ?? '', 'Link') ?? []));
}
