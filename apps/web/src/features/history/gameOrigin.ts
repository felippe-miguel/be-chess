/** O que so o cabecalho do PGN diz de uma partida importada: origem, data, ritmo. */
import type { GameDto } from '../../services/api.js';
import { describeTimeControl } from '../game/timeControl.js';

type Imported = Pick<GameDto, 'sourcePgn' | 'whiteName' | 'blackName' | 'createdAt'>;

export function pgnHeader(pgn: string, name: string): string | null {
  return new RegExp(`^\\[${name} "([^"]*)"\\]`, 'm').exec(pgn)?.[1] ?? null;
}

/** "Chess.com", "Lichess" ou "Importada"; `null` para partida jogada aqui. */
export function gameOrigin(game: Imported): string | null {
  if (game.sourcePgn === null) {
    // Importacoes antigas nao guardavam o PGN, so os nomes.
    return game.whiteName === null && game.blackName === null ? null : 'Importada';
  }
  const site = `${pgnHeader(game.sourcePgn, 'Site') ?? ''} ${pgnHeader(game.sourcePgn, 'Link') ?? ''}`;
  if (/chess\.com/i.test(site)) {
    return 'Chess.com';
  }
  return /lichess\.org/i.test(site) ? 'Lichess' : 'Importada';
}

/** Quando a partida foi jogada: a data do PGN, ou a de quando entrou aqui. */
export function playedAt(game: Imported): string {
  const pgn = game.sourcePgn ?? '';
  const date = pgnHeader(pgn, 'UTCDate') ?? pgnHeader(pgn, 'Date');
  const iso = date?.replaceAll('.', '-') ?? '';
  return /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? `${iso}T${pgnHeader(pgn, 'UTCTime') ?? '12:00:00'}Z`
    : game.createdAt;
}

/**
 * "Blitz 3+2", "Sem relógio" ou "Diária · 3 dias por lance". A importada so tem o
 * tempo no PGN; `null` se ele nao diz, ou diz de um jeito que nao se conhece.
 */
export function describeGameSpeed(
  game: Pick<
    GameDto,
    'sourcePgn' | 'whiteName' | 'blackName' | 'createdAt' | 'timeControl'
  >,
): string | null {
  if (game.timeControl !== null || gameOrigin(game) === null) {
    return describeTimeControl(game.timeControl);
  }
  const declared = pgnHeader(game.sourcePgn ?? '', 'TimeControl') ?? '';
  const perMove = /^1\/(\d+)$/.exec(declared);
  if (perMove !== null) {
    const days = Math.max(1, Math.round(Number(perMove[1]) / 86_400));
    return `Diária · ${String(days)} ${days === 1 ? 'dia' : 'dias'} por lance`;
  }
  const clock = /^(\d+)(?:\+(\d+))?$/.exec(declared);
  return clock === null
    ? null
    : describeTimeControl({
        initialMs: Number(clock[1]) * 1000,
        incrementMs: Number(clock[2] ?? 0) * 1000,
      });
}
