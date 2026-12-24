/** De onde veio uma partida importada, lido do cabecalho do PGN. */
import type { GameDto } from '../../services/api.js';

type Imported = Pick<GameDto, 'sourcePgn' | 'whiteName' | 'blackName' | 'createdAt'>;

function header(pgn: string, name: string): string | null {
  return new RegExp(`^\\[${name} "([^"]*)"\\]`, 'm').exec(pgn)?.[1] ?? null;
}

/** "Chess.com", "Lichess" ou "Importada"; `null` para partida jogada aqui. */
export function gameOrigin(game: Imported): string | null {
  if (game.sourcePgn === null) {
    // Importacoes antigas nao guardavam o PGN, so os nomes.
    return game.whiteName === null && game.blackName === null ? null : 'Importada';
  }
  const site = `${header(game.sourcePgn, 'Site') ?? ''} ${header(game.sourcePgn, 'Link') ?? ''}`;
  if (/chess\.com/i.test(site)) {
    return 'Chess.com';
  }
  return /lichess\.org/i.test(site) ? 'Lichess' : 'Importada';
}

/** Quando a partida foi jogada: a data do PGN, ou a de quando entrou aqui. */
export function playedAt(game: Imported): string {
  const pgn = game.sourcePgn ?? '';
  const date = header(pgn, 'UTCDate') ?? header(pgn, 'Date');
  const iso = date?.replaceAll('.', '-') ?? '';
  return /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? `${iso}T${header(pgn, 'UTCTime') ?? '12:00:00'}Z`
    : game.createdAt;
}
