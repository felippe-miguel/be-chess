/**
 * Tipos da camada de engine.
 *
 * Este arquivo nao importa nada e nao conhece Stockfish, WASM nem processos.
 * Representa o vocabulario do protocolo UCI de forma normalizada.
 */

import type { Fen, Uci } from '@chesslab/chess-core';

/**
 * Avaliacao de uma posicao.
 *
 * IMPORTANTE: pela convencao do protocolo UCI, a engine sempre reporta a
 * avaliacao do **ponto de vista do lado que tem a vez de jogar**. Este tipo
 * preserva esse valor cru, sem normalizar. A conversao para a perspectiva das
 * brancas (ADR-005) e responsabilidade de quem consome, e deve ser explicita.
 */
export type EngineScore =
  /** Vantagem em centipeoes. Positivo favorece o lado que tem a vez. */
  | { readonly type: 'cp'; readonly value: number }
  /**
   * Mate em `value` lances. Positivo = o lado que tem a vez da mate;
   * negativo = o lado que tem a vez recebe mate.
   */
  | { readonly type: 'mate'; readonly value: number };

/** Uma linha de analise (Principal Variation) reportada pela engine. */
export interface EngineLine {
  /** Indice da linha quando MultiPV > 1. A melhor linha e 1. */
  readonly multipv: number;
  readonly depth: number;
  readonly score: EngineScore;
  /** Sequencia de lances da variante, em UCI. Pode estar vazia. */
  readonly pv: readonly Uci[];
}

/**
 * Dados de uma linha `info` do UCI, ja normalizados.
 *
 * Linhas `info` que nao carregam avaliacao (apenas `currmove`, `nps`, etc.)
 * nao produzem um `EngineLine` e devem ser descartadas pelo parser.
 */
export interface EngineInfo {
  readonly line: EngineLine | null;
  /** `true` para avaliacoes parciais (`lowerbound`/`upperbound`), que nao sao confiaveis. */
  readonly isBound: boolean;
}

/** Tipos de opcao declarados pelo UCI em resposta ao comando `uci`. */
export type UciOptionType = 'check' | 'spin' | 'combo' | 'string' | 'button';

/**
 * Especificacao de uma opcao, lida da propria engine.
 *
 * Os limites NUNCA devem ser hardcoded: a faixa de `UCI_Elo` varia entre
 * versoes do Stockfish, e ler `min`/`max` daqui e o que impede que um upgrade
 * da engine quebre a selecao de nivel.
 */
export interface UciOptionSpec {
  readonly name: string;
  readonly type: UciOptionType;
  readonly defaultValue?: string;
  readonly min?: number;
  readonly max?: number;
  readonly vars?: readonly string[];
}

/** Identificacao e capacidades da engine, obtidas na inicializacao. */
export interface EngineIdentity {
  readonly name: string;
  readonly author: string;
  /** Todas as opcoes declaradas, indexadas pelo nome exato do UCI. */
  readonly options: ReadonlyMap<string, UciOptionSpec>;
}

/** Atribuicao de uma opcao, pronta para virar `setoption name <name> value <value>`. */
export interface UciOptionAssignment {
  readonly name: string;
  readonly value: string;
}

/**
 * Nivel de dificuldade apresentado ao usuario.
 *
 * Expresso em Elo porque e assim que a escolha faz sentido para o jogador
 * ("quero enfrentar um 1500"). O tempo de resposta faz parte do nivel: uma
 * engine forte que pensa 50ms ainda joga bem, e uma engine limitada que pensa
 * muito nao fica mais fraca de forma convincente.
 */
export interface StrengthLevel {
  readonly id: string;
  readonly label: string;
  /**
   * Elo aproximado do nivel. Sempre um numero finito, inclusive no nivel
   * maximo, onde serve apenas para exibicao e ordenacao.
   */
  readonly elo: number;
  readonly movetimeMs: number;
  /**
   * Quando presente, a busca e limitada por PROFUNDIDADE em vez de tempo
   * (ADR-016). E o mecanismo para descer abaixo do minimo de `UCI_Elo` que a
   * engine aceita: profundidade 1 ou 2 reproduz o erro tipico de um
   * iniciante — ve a captura imediata e nao ve a resposta.
   *
   * `movetimeMs` continua obrigatorio e serve de fallback, mas e IGNORADO
   * quando `depth` existe: `searchRequestFor` manda um ou o outro, nunca os dois.
   */
  readonly depth?: number;
  /**
   * `true` no nivel sem limitacao de forca.
   *
   * E uma flag explicita, e nao um `elo` sentinela, porque `StrengthLevel`
   * atravessa serializacao: fica em localStorage como preferencia do usuario e
   * eventualmente na API. `JSON.stringify(Infinity)` produz `null`, o que
   * corromperia o nivel silenciosamente no round-trip.
   */
  readonly unlimited?: boolean;
}

/**
 * Pedido de melhor lance para uma posicao.
 *
 * `depth` e `movetimeMs` podem vir juntos: a busca para no primeiro limite que
 * bater, profundidade-alvo com um teto de tempo de seguranca (ADR-030).
 */
export interface BestMoveRequest {
  readonly fen: Fen;
  readonly movetimeMs?: number;
  readonly depth?: number;
  /** Quantas linhas pedir. Default 1. */
  readonly multiPv?: number;
  /**
   * Esquece as buscas anteriores antes de comecar. Sem isso, o resultado depende
   * das posicoes que a engine viu antes desta (ADR-030). Default `false`.
   */
  readonly fresh?: boolean;
  /**
   * Chamado durante o aprofundamento iterativo, com o melhor resultado
   * acumulado ate aquele ponto (ADR-031). So dispara com todas as linhas do
   * MultiPV na mesma profundidade, para nunca entregar uma lista pela metade.
   * `bestMove` aqui e so o lance que a linha 1 do MultiPV aponta no momento —
   * uma aproximacao, nao o `bestmove` confirmado pelo UCI, que so chega no
   * fim da busca e e sempre o valor final de `BestMoveResult`.
   */
  readonly onUpdate?: (partial: BestMoveResult) => void;
}

/** Resultado de uma busca. */
export interface BestMoveResult {
  /**
   * Melhor lance em UCI, ou `null` quando a engine responde `bestmove (none)`
   * — o que acontece em posicoes de mate ou afogamento.
   */
  readonly bestMove: Uci | null;
  readonly ponder?: Uci;
  /** Linhas acumuladas durante a busca, a melhor primeiro. Pode estar vazia. */
  readonly lines: readonly EngineLine[];
}
