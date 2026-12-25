import type { ApiClient, GameDto } from '../../services/api.js';

/** O maximo que a API devolve por pagina. */
const PAGE_SIZE = 100;

export async function loadAllPages(
  fetchPage: (page: { limit: number; offset: number }) => Promise<GameDto[]>,
): Promise<GameDto[]> {
  const games: GameDto[] = [];
  for (;;) {
    const page = await fetchPage({ limit: PAGE_SIZE, offset: games.length });
    games.push(...page);
    if (page.length < PAGE_SIZE) {
      return games;
    }
  }
}

export function loadPlayerGames(client: ApiClient, playerId: string): Promise<GameDto[]> {
  return loadAllPages((page) => client.listPlayerGames(playerId, page));
}
