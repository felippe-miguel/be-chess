import { describe, expect, it } from 'vitest';

import { chessRules } from '@bechess/chess-core';

import { boardOf, findTactic, isHanging, offeredCp } from './tactics.js';

function play(fen: string, san: string) {
  const move = chessRules.createGame({ fen }).move(san);
  if (move === null) {
    throw new Error(`lance ilegal no cenario: ${san}`);
  }
  return move;
}

const tacticOf = (fen: string, san: string) => findTactic(play(fen, san));

describe('findTactic', () => {
  it('finds a pin against the king', () => {
    expect(tacticOf('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'Bb5')).toMatchObject({
      label: 'uma cravada',
      present: 'prende o cavalo de c6 ao rei',
      targets: ['c6'],
    });
  });

  it('finds a skewer', () => {
    expect(tacticOf('3r4/8/8/3q3k/8/8/8/R3K3 w - - 0 1', 'Rd1')).toBeNull();
    expect(tacticOf('3r3k/8/8/3q4/8/8/4P3/R5K1 w - - 0 1', 'Rd1')).toBeNull();
    expect(tacticOf('r7/1q5k/8/8/8/8/8/5BK1 w - - 0 1', 'Bg2')).toMatchObject({
      label: 'um raio X',
      present: 'ataca a dama de b7 e, atrás, a torre de a8',
      targets: ['a8'],
    });
  });

  it('finds a discovered attack', () => {
    expect(tacticOf('7q/7k/8/8/3N4/8/1B6/6K1 w - - 0 1', 'Nb3')).toMatchObject({
      label: 'um ataque descoberto',
      present: 'abre o caminho do bispo de b2 até a dama de h8',
      targets: ['h8'],
    });
  });

  it('finds a trapped piece', () => {
    expect(tacticOf('4k3/8/8/8/8/8/1P5b/4K1R1 w - - 0 1', 'Rg2')).toBeNull();
    expect(tacticOf('4k3/8/8/8/8/6P1/5P1b/4K3 w - - 0 1', 'Kf1')).toBeNull();
    // b3 fecha o bispo: b5 e do proprio peao e b3 cai na recaptura.
    expect(tacticOf('4k3/8/8/1p6/b7/8/1PP5/4K3 w - - 0 1', 'b3')).toMatchObject({
      targets: ['a4'],
      marks: ['a4'],
    });
    expect(tacticOf('4k3/8/8/8/8/1P6/b7/2K5 w - - 0 1', 'Kb2')).toMatchObject({
      label: 'uma peça presa',
      targets: ['a2'],
    });
  });

  it('is silent on a quiet move', () => {
    expect(tacticOf('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e3')).toBeNull();
  });
});

describe('isHanging', () => {
  it('does not count a defender that is pinned', () => {
    // O cavalo de e2 defenderia o de c3, mas esta cravado pela torre
    // de e8: a torre que toma c3 nao pode ser recapturada.
    const board = boardOf('2r1r1k1/8/8/8/8/2N5/4N3/4K3 w - - 0 1');
    expect(isHanging(board, 'c3')).toBe(true);
  });

  it('does not count an attacker that is pinned', () => {
    const board = boardOf('4k3/4r3/8/3N4/8/8/4R3/4K3 b - - 0 1');
    expect(isHanging(board, 'd5')).toBe(false);
  });
});

describe('offeredCp', () => {
  const offered = (fen: string, san: string) => offeredCp(play(fen, san));

  it('does not call a central pawn trade a sacrifice', () => {
    // O bispo ainda pode trocar pelo cavalo de c3: troca, nao entrega.
    expect(
      offered(
        'rnbqk1nr/ppp2ppp/8/3pp3/1b2P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 0 4',
        'exd5',
      ),
    ).toBe(0);
  });

  it('counts a piece left to be taken, even if the offer is declined', () => {
    expect(offered('3rk3/8/8/8/8/5N2/8/6K1 w - - 0 1', 'Nd4')).toBe(300);
  });

  it('counts the exchange', () => {
    // Torre em d1 atacada pelo bispo e defendida pelo rei: entrega a qualidade.
    expect(offered('4k3/8/8/8/6b1/8/8/3RK3 w - - 0 1', 'Rd2')).toBe(0);
    expect(offered('4k3/8/8/8/6b1/8/8/2R1K3 w - - 0 1', 'Rd1')).toBe(200);
  });

  it('discounts what the move captured', () => {
    expect(offered('3rk3/8/8/3n4/8/2N5/8/6K1 w - - 0 1', 'Nxd5')).toBe(0);
  });
});
