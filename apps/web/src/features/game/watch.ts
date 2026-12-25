/** De que lado quem assiste ve o tabuleiro (puro). */
import type { GameDto } from '../../services/api.js';

export function watchOrientation(
  game: Pick<GameDto, 'blackPlayer' | 'playerId' | 'playerColor'>,
  from: string | null,
): 'white' | 'black' {
  if (from === null) {
    return 'white';
  }
  const isBlack =
    game.blackPlayer?.id === from || (game.playerId === from && game.playerColor === 'b');
  return isBlack ? 'black' : 'white';
}
