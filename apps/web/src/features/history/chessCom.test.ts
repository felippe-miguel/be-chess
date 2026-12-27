import { describe, expect, it } from 'vitest';

import { canonicalName, importedLinks, listMonthGames, listMonths } from './chessCom.js';

const pgn = (white: string, black: string, id: number) =>
  `[White "${white}"]\n[Black "${black}"]\n[Result "1-0"]\n[Link "https://www.chess.com/game/live/${id}"]\n\n1. e4 1-0`;

function answering(body: unknown, status = 200) {
  const urls: string[] = [];
  const fetchImpl = (async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { urls, fetchImpl };
}

describe('chess.com', () => {
  it('lista os meses do mais recente ao mais antigo', async () => {
    const api = answering({ archives: ['x/games/2024/01', 'x/games/2024/02'] });
    expect(await listMonths(' Ana ', api.fetchImpl)).toEqual(['2024/02', '2024/01']);
    expect(api.urls).toEqual(['https://api.chess.com/pub/player/ana/games/archives']);
  });

  it('traz so xadrez padrao, a mais recente primeiro', async () => {
    const api = answering({
      games: [
        { url: 'a', rules: 'chess', end_time: 1, pgn: pgn('Ana', 'bia', 1) },
        { url: 'b', rules: 'chess960', end_time: 2, pgn: pgn('Ana', 'bia', 2) },
        { url: 'c', rules: 'chess', end_time: 3, pgn: pgn('bia', 'Ana', 3) },
      ],
    });
    const games = await listMonthGames('ana', '2024/01', api.fetchImpl);
    expect(games.map((game) => game.link.slice(-1))).toEqual(['3', '1']);
    expect(canonicalName(games, 'ANA')).toBe('Ana');
    expect(canonicalName(games, 'carla')).toBeNull();
  });

  it('avisa quando o usuario nao existe', async () => {
    const api = answering({}, 404);
    await expect(listMonths('ninguem', api.fetchImpl)).rejects.toThrow(
      'Usuário não encontrado',
    );
  });

  it('reconhece o que ja foi importado pelo Link', () => {
    expect(importedLinks([{ sourcePgn: pgn('a', 'b', 7) }, { sourcePgn: null }])).toEqual(
      new Set(['https://www.chess.com/game/live/7']),
    );
  });
});
