import { describe, expect, it } from 'vitest';

import { STARTING_FEN } from '@bechess/chess-core';

import { premoveDestinations, premoveStep, premoveUci, type Premove } from './premove.js';

describe('premoveDestinations', () => {
  it('peao branco na fileira inicial: uma casa, duas e as diagonais', () => {
    expect(premoveDestinations(STARTING_FEN, 'e2').sort()).toEqual(
      ['d3', 'e3', 'e4', 'f3'].sort(),
    );
  });

  it('peao preto na fileira inicial', () => {
    expect(premoveDestinations(STARTING_FEN, 'e7').sort()).toEqual(
      ['d6', 'e5', 'e6', 'f6'].sort(),
    );
  });

  it('peao branco fora da fileira inicial nao tem o lance duplo', () => {
    const fen = '8/8/8/8/4P3/8/7k/7K w - - 0 1';
    expect(premoveDestinations(fen, 'e4').sort()).toEqual(['d5', 'e5', 'f5'].sort());
  });

  it('peao preto fora da fileira inicial nao tem o lance duplo', () => {
    const fen = '7k/7K/8/4p3/8/8/8/8 b - - 0 1';
    expect(premoveDestinations(fen, 'e5').sort()).toEqual(['d4', 'e4', 'f4'].sort());
  });

  it('peao na borda do tabuleiro nao sai do tabuleiro', () => {
    const fen = '8/8/8/8/8/8/P6k/7K w - - 0 1';
    expect(premoveDestinations(fen, 'a2').sort()).toEqual(['a3', 'a4', 'b3'].sort());
  });

  it('cavalo no centro', () => {
    const fen = '7k/8/8/4N3/8/8/8/7K w - - 0 1';
    expect(premoveDestinations(fen, 'e5').sort()).toEqual(
      ['c4', 'c6', 'd3', 'd7', 'f3', 'f7', 'g4', 'g6'].sort(),
    );
  });

  it('cavalo no canto tem poucos destinos', () => {
    const fen = 'N6k/8/8/8/8/8/8/7K w - - 0 1';
    expect(premoveDestinations(fen, 'a8').sort()).toEqual(['b6', 'c7'].sort());
  });

  it('bispo varre ate a borda, num tabuleiro vazio', () => {
    const fen = '7k/8/8/4B3/8/8/8/7K w - - 0 1';
    expect(premoveDestinations(fen, 'e5').sort()).toEqual(
      [
        'a1',
        'b2',
        'b8',
        'c3',
        'c7',
        'd4',
        'd6',
        'f4',
        'f6',
        'g3',
        'g7',
        'h2',
        'h8',
      ].sort(),
    );
  });

  it('torre varre fileira e coluna inteiras', () => {
    const fen = '7k/8/8/4R3/8/8/8/7K w - - 0 1';
    expect(premoveDestinations(fen, 'e5').sort()).toEqual(
      [
        'a5',
        'b5',
        'c5',
        'd5',
        'f5',
        'g5',
        'h5',
        'e1',
        'e2',
        'e3',
        'e4',
        'e6',
        'e7',
        'e8',
      ].sort(),
    );
  });

  it('dama combina torre e bispo', () => {
    const fen = '7k/8/8/4Q3/8/8/8/7K w - - 0 1';
    const bishopPart = premoveDestinations('7k/8/8/4B3/8/8/8/7K w - - 0 1', 'e5');
    const rookPart = premoveDestinations('7k/8/8/4R3/8/8/8/7K w - - 0 1', 'e5');
    expect(premoveDestinations(fen, 'e5').sort()).toEqual(
      [...new Set([...bishopPart, ...rookPart])].sort(),
    );
  });

  it('rei: casas vizinhas, sem roque quando a fen nao da o direito', () => {
    const fen = '7k/8/8/8/8/8/8/4K3 w - - 0 1';
    expect(premoveDestinations(fen, 'e1').sort()).toEqual(
      ['d1', 'd2', 'e2', 'f1', 'f2'].sort(),
    );
  });

  it('rei branco com direito aos dois roques', () => {
    const fen = '4k3/8/8/8/8/8/8/4K3 w KQ - 0 1';
    expect(premoveDestinations(fen, 'e1').sort()).toEqual(
      ['d1', 'd2', 'e2', 'f1', 'f2', 'g1', 'c1'].sort(),
    );
  });

  it('rei preto com direito so ao roque pequeno', () => {
    const fen = '4k3/8/8/8/8/8/8/4K3 b k - 0 1';
    expect(premoveDestinations(fen, 'e8').sort()).toEqual(
      ['d7', 'd8', 'e7', 'f7', 'f8', 'g8'].sort(),
    );
  });

  it('recaptura em casa de peca propria entra nos destinos', () => {
    // Torre branca em e5 e peao branco em e6: num pre-move a casa conta mesmo ocupada por mim.
    const fen = '7k/8/4P3/4R3/8/8/8/7K w - - 0 1';
    expect(premoveDestinations(fen, 'e5')).toContain('e6');
  });

  it('casa vazia nao tem destinos', () => {
    expect(premoveDestinations(STARTING_FEN, 'e4')).toEqual([]);
  });
});

describe('premoveStep', () => {
  const premove: Premove = { from: 'e7', to: 'e5', ply: 2 };

  it('wait: historico ainda nao mudou', () => {
    expect(premoveStep(premove, 2)).toBe('wait');
  });

  it('play: historico cresceu exatamente um ply', () => {
    expect(premoveStep(premove, 3)).toBe('play');
  });

  it('discard: historico cresceu mais de um ply (lance revertido)', () => {
    expect(premoveStep(premove, 2 - 1)).toBe('discard');
    expect(premoveStep(premove, 4)).toBe('discard');
  });
});

describe('premoveUci', () => {
  it('traduz um lance legal comum para uci', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const premove: Premove = { from: 'g1', to: 'f3', ply: 2 };
    expect(premoveUci(fen, premove)).toBe('g1f3');
  });

  it('devolve null para um lance ilegal na posicao atual', () => {
    const premove: Premove = { from: 'e2', to: 'e5', ply: 0 };
    expect(premoveUci(STARTING_FEN, premove)).toBeNull();
  });

  it('promocao vira sempre dama', () => {
    const fen = '7k/1P6/8/8/8/8/7K/8 w - - 0 1';
    const premove: Premove = { from: 'b7', to: 'b8', ply: 0 };
    expect(premoveUci(fen, premove)).toBe('b7b8q');
  });

  it('xeque que invalida o pre-move: peca fica presa defendendo o rei', () => {
    // Rei branco em e1, torre branca em e2 (presa), torre preta em e8: mover
    // a torre para fora da coluna e deixa o rei em xeque, logo e ilegal.
    const fen = '4r2k/8/8/8/8/8/4R3/4K3 w - - 0 1';
    const premove: Premove = { from: 'e2', to: 'd2', ply: 0 };
    expect(premoveUci(fen, premove)).toBeNull();
  });
});
