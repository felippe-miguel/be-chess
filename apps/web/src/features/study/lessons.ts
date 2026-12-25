/** As licoes fixas. Os exercicios vem de `public/puzzles.json` (ver o gerador). */
import type { Fen, Uci } from '@chesslab/chess-core';

import type { MistakeKind } from '../review/mistakeKinds.js';

export type Track = 'mates' | 'tactics' | 'endgames';

export const TRACK_LABELS: Readonly<Record<Track, string>> = {
  mates: 'Mates básicos',
  tactics: 'Táticas',
  endgames: 'Finais',
};

export interface LessonExample {
  readonly fen: Fen;
  readonly moves: readonly Uci[];
  readonly caption: string;
}

export interface Lesson {
  /** Tambem a chave em `puzzles.json`. */
  readonly id: string;
  readonly track: Track;
  readonly title: string;
  readonly text: string;
  readonly examples: readonly LessonExample[];
  /** Tipos de erro da analise que esta licao ajuda a corrigir. */
  readonly kinds: readonly MistakeKind[];
}

/** O treino com os proprios erros, no lugar do id de uma licao. */
export const MISTAKES_ITEM = 'meus-erros';

export const LESSONS: readonly Lesson[] = [
  {
    id: 'mate-em-1',
    track: 'mates',
    title: 'Mate em um lance',
    text: 'Mate é xeque sem saída: o rei não pode fugir, ninguém captura quem ataca e nada entra no meio. Antes de cada lance, olhe todos os xeques que você tem e confira essas três saídas.',
    examples: [
      {
        fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1',
        moves: ['g1g7'],
        caption: 'A dama encosta no rei, protegida pelo seu próprio rei.',
      },
      {
        fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
        moves: ['h5f7'],
        caption: 'Dama e bispo juntos em f7, o ponto fraco da abertura.',
      },
    ],
    kinds: ['missed-mate'],
  },
  {
    id: 'mate-na-ultima-fileira',
    track: 'mates',
    title: 'Mate na última fileira',
    text: 'Um rei preso atrás dos próprios peões morre com um xeque na última fileira. Procure defensores que possam ser desviados e, do seu lado, abra uma casa de fuga quando for a hora.',
    examples: [
      {
        fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
        moves: ['d1d8'],
        caption: 'Os peões das pretas tiram todas as casas do rei.',
      },
      {
        fen: '2r3k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
        moves: ['e2e8', 'c8e8', 'e1e8'],
        caption: 'A dama se sacrifica para tirar o único defensor.',
      },
    ],
    kinds: ['allowed-mate'],
  },
  {
    id: 'mate-em-2',
    track: 'mates',
    title: 'Mate em dois lances',
    text: 'No mate em dois, o primeiro lance fecha as fugas ou obriga a resposta. Comece pelos xeques, mas não esqueça os lances silenciosos: o adversário precisa ficar sem defesa.',
    examples: [
      {
        fen: '7k/8/8/8/8/8/R7/1R5K w - - 0 1',
        moves: ['a2a7', 'h8g8', 'b1b8'],
        caption:
          'A escada: uma torre fecha a sétima fileira e a outra dá mate na oitava.',
      },
    ],
    kinds: ['missed-mate', 'allowed-mate'],
  },
  {
    id: 'peca-sem-defesa',
    track: 'tactics',
    title: 'Peça sem defesa',
    text: 'A maioria das partidas se decide por peças soltas. A cada lance do adversário, veja o que ele deixou sem proteção; antes do seu, confira se a peça que você mexe (ou abandona) continua segura.',
    examples: [
      {
        fen: '4k3/8/8/3r4/8/8/3Q4/4K3 w - - 0 1',
        moves: ['d2d5'],
        caption: 'Ninguém defende a torre: a dama simplesmente a toma.',
      },
    ],
    kinds: ['hanging-piece', 'lost-material'],
  },
  {
    id: 'garfo',
    track: 'tactics',
    title: 'Garfo',
    text: 'Garfo é atacar duas peças de uma vez. O cavalo é o mestre nisso, mas até um peão faz. Procure casas de onde sua peça atinja o rei e outra peça sem defesa.',
    examples: [
      {
        fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
        moves: ['d5c7', 'e8d7', 'c7a8'],
        caption: 'O cavalo dá xeque e ataca a torre ao mesmo tempo.',
      },
      {
        fen: '4k3/8/2n1b3/8/3PP3/8/8/4K3 w - - 0 1',
        moves: ['d4d5'],
        caption: 'Um peão protegido ataca cavalo e bispo.',
      },
    ],
    kinds: ['fork'],
  },
  {
    id: 'cravada',
    track: 'tactics',
    title: 'Cravada',
    text: 'A peça cravada não pode (ou não quer) sair da linha, porque atrás dela há algo mais valioso. Ataque a peça cravada de novo: ela não tem como fugir.',
    examples: [
      {
        fen: '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1',
        moves: ['f1b5'],
        caption: 'O cavalo não pode sair: o rei está atrás dele.',
      },
      {
        fen: '4k3/4q3/8/8/8/8/5K2/R7 w - - 0 1',
        moves: ['a1e1', 'e7e1', 'f2e1'],
        caption: 'A torre crava a dama no rei e, na troca, sai ganhando.',
      },
    ],
    kinds: ['pin'],
  },
  {
    id: 'raio-x',
    track: 'tactics',
    title: 'Raio X',
    text: 'O raio X é a cravada ao contrário: a peça valiosa está na frente e precisa sair, deixando a de trás para você. Procure rei e dama alinhados com outras peças.',
    examples: [
      {
        fen: '6q1/8/8/3k4/8/8/7K/3B4 w - - 0 1',
        moves: ['d1b3', 'd5d6', 'b3g8'],
        caption: 'O xeque do bispo tira o rei e revela a dama atrás dele.',
      },
    ],
    kinds: ['skewer'],
  },
  {
    id: 'ataque-descoberto',
    track: 'tactics',
    title: 'Ataque descoberto',
    text: 'Ao sair da frente, uma peça abre o ataque de outra. Se a que saiu também ameaça algo (melhor ainda, dá xeque), o adversário não consegue responder às duas coisas.',
    examples: [
      {
        fen: '4q1k1/5ppp/8/8/4B3/8/8/4R1K1 w - - 0 1',
        moves: ['e4h7', 'g8h7', 'e1e8'],
        caption: 'O bispo sai com xeque e a torre ganha a dama.',
      },
    ],
    kinds: ['discovered-attack'],
  },
  {
    id: 'peca-presa',
    track: 'tactics',
    title: 'Peça presa',
    text: 'Uma peça sem casas seguras está perdida assim que for atacada. Cuidado com bispos que comem peões na borda e cavalos no canto.',
    examples: [
      {
        fen: '4k3/8/8/8/8/1P6/b1P5/2K5 w - - 0 1',
        moves: ['c1b2', 'a2b3', 'c2b3'],
        caption: 'O rei ataca o bispo, que só consegue se trocar por um peão.',
      },
    ],
    kinds: ['trapped-piece'],
  },
  {
    id: 'finais-de-peoes',
    track: 'endgames',
    title: 'Finais de peões',
    text: 'No final, o rei é peça de ataque. Leve-o à frente do peão e dispute a oposição: reis frente a frente, com uma casa entre eles, e quem tem a vez precisa ceder.',
    examples: [
      {
        fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
        moves: ['e6d6', 'e8d8', 'e5e6', 'd8e8', 'e6e7', 'e8f7', 'd6d7'],
        caption: 'O rei abre caminho e garante a casa de promoção.',
      },
      {
        fen: '7k/8/8/P7/8/8/8/7K w - - 0 1',
        moves: ['a5a6'],
        caption: 'Regra do quadrado: o rei preto está longe demais para alcançar o peão.',
      },
    ],
    kinds: ['stalemate', 'missed-win'],
  },
  {
    id: 'promocao',
    track: 'endgames',
    title: 'Promoção',
    text: 'Um peão na sétima fileira vale quase uma peça. Empurre os passados, apoie-os por trás e, quando o do adversário avançar, pare-o antes que seja tarde. Às vezes vale promover a cavalo.',
    examples: [
      {
        fen: '8/4P1k1/8/8/8/8/8/4K3 w - - 0 1',
        moves: ['e7e8q'],
        caption: 'O rei preto não chega à casa de promoção.',
      },
    ],
    kinds: ['promotion'],
  },
  {
    id: 'finais-de-torres',
    track: 'endgames',
    title: 'Finais de torres',
    text: 'Torre ativa vale mais que um peão: atrás dos peões passados e cortando o rei adversário. A posição de Lucena mostra como fazer uma ponte para escapar dos xeques e promover.',
    examples: [
      {
        fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
        moves: [
          'c1d1',
          'd8e7',
          'd1d4',
          'a2a1',
          'b8c7',
          'a1c1',
          'c7b6',
          'c1b1',
          'b6c6',
          'b1c1',
          'c6b5',
          'c1b1',
          'd4b4',
        ],
        caption: 'A ponte de Lucena: a torre na quarta fileira protege o rei dos xeques.',
      },
    ],
    kinds: ['missed-win'],
  },
];
