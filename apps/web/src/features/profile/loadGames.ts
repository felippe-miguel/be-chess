import type { ApiClient, GameDto } from '../../services/api.js';

/** O maximo que a API devolve por pagina. */
const PAGE_SIZE = 100;

export async function loadPlayerGames(
  client: ApiClient,
  playerId: string,
): Promise<GameDto[]> {
  const games: GameDto[] = [];
  for (;;) {
    const page = await client.listPlayerGames(playerId, {
      limit: PAGE_SIZE,
      offset: games.length,
    });
    games.push(...page);
    if (page.length < PAGE_SIZE) {
      return games;
    }
  }
}
