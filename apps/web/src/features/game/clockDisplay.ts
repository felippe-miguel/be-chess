/**
 * Calculo e formatacao do relogio de xadrez, fora do React (ver ADR-008).
 *
 * O servidor e a autoridade sobre o tempo: ele manda um snapshot do relogio
 * (`ClockDto`) e o instante `serverNow` em cada resposta. Este modulo so
 * interpola localmente para exibir — nenhum numero calculado aqui vira
 * verdade por si so. Quando o relogio exibido zera, quem decide se a
 * bandeira realmente caiu e o servidor (`POST /games/:id/timeout`); as
 * funcoes abaixo apenas espelham a mesma semantica para a UI reagir.
 */
import type { ClockDto, GameOutcomeDto, PlayerColor } from '../../services/api.js';
import type { PersistenceStatus } from './useGamePersistence.js';

/**
 * Offset entre o relogio do servidor e o local: somar ao `Date.now()` local
 * para estimar o "agora" do servidor. Nunca comparar `Date.now()` local com
 * um timestamp do servidor sem passar por este offset.
 */
export function serverClockOffset(serverNowIso: string, localNowMs: number): number {
  return new Date(serverNowIso).getTime() - localNowMs;
}

/**
 * Quanto resta a cada lado no instante `serverNowMs`, com piso em 0. So o
 * lado que corre (`clock.running`) e descontado pelo tempo decorrido desde
 * `clock.runningSince`; o outro lado fica exatamente como veio do servidor.
 * Relogio parado (`running === null`) nao desconta nada.
 */
export function remainingAt(
  clock: ClockDto,
  serverNowMs: number,
): { whiteMs: number; blackMs: number } {
  const floorWhite = Math.max(0, clock.whiteMs);
  const floorBlack = Math.max(0, clock.blackMs);

  if (clock.running === null || clock.runningSince === null) {
    return { whiteMs: floorWhite, blackMs: floorBlack };
  }

  const elapsed = Math.max(0, serverNowMs - new Date(clock.runningSince).getTime());
  if (clock.running === 'w') {
    return { whiteMs: Math.max(0, clock.whiteMs - elapsed), blackMs: floorBlack };
  }
  return { whiteMs: floorWhite, blackMs: Math.max(0, clock.blackMs - elapsed) };
}

/**
 * Cor que caiu de bandeira em `serverNowMs`, se alguma. So o lado que corre
 * pode cair: um relogio parado nunca bate zero por si so.
 */
export function flaggedColorAt(clock: ClockDto, serverNowMs: number): PlayerColor | null {
  if (clock.running === null) {
    return null;
  }
  const remaining = remainingAt(clock, serverNowMs);
  const remainingForRunningSide =
    clock.running === 'w' ? remaining.whiteMs : remaining.blackMs;
  return remainingForRunningSide <= 0 ? clock.running : null;
}

/**
 * Formata milissegundos como "1:05"; com decimo de segundo ("0:09.4") abaixo
 * de 10s (exclusive); "0:00" exatamente no piso. Nunca formata negativo.
 * Partida por correspondencia: "13 dias" a partir de um dia, "5:03:09" a partir
 * de uma hora.
 */
export function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped === 0) {
    return '0:00';
  }

  const totalSeconds = clamped / 1000;
  if (totalSeconds >= 86_400) {
    const days = Math.floor(totalSeconds / 86_400);
    return days === 1 ? '1 dia' : `${days} dias`;
  }
  if (totalSeconds >= 3600) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = String(Math.floor(totalSeconds / 60) % 60).padStart(2, '0');
    const seconds = String(Math.floor(totalSeconds) % 60).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const secondsInMinute = totalSeconds - minutes * 60;

  if (clamped < 10000) {
    return `${minutes}:${secondsInMinute.toFixed(1).padStart(4, '0')}`;
  }
  const wholeSeconds = Math.floor(secondsInMinute);
  return `${minutes}:${String(wholeSeconds).padStart(2, '0')}`;
}

/**
 * Texto em portugues para o fim de partida por tempo (bandeira caida,
 * confirmado pelo servidor). `loserColor` e o lado que ficou sem tempo - o
 * outro lado vence, no mesmo espirito de `describeOutcome` em
 * `moveResolution.ts` para os desfechos locais (xeque-mate etc).
 */
export function describeTimeout(loserColor: PlayerColor): string {
  const winner = loserColor === 'w' ? 'As pretas' : 'As brancas';
  return `Tempo esgotado! ${winner} venceram.`;
}

/**
 * Deriva qual lado caiu de bandeira a partir do resultado persistido. Serve
 * ao caso de retomada (F5) de uma partida ja encerrada por tempo, em que a
 * queda nao foi vivida nesta sessao: `result` esta em notacao PGN, entao
 * "0-1" significa que quem caiu foram as brancas. Null quando o resultado
 * nao atribui vitoria a ninguem (empate, ou partida sem resultado).
 */
export function flaggedColorFromResult(
  result: GameOutcomeDto | null,
): PlayerColor | null {
  if (result === '1-0') {
    return 'b';
  }
  if (result === '0-1') {
    return 'w';
  }
  return null;
}

/**
 * Decide se uma partida pode aceitar um lance novo agora, dado o estado da
 * sincronizacao com o servidor.
 *
 * Partida sem relogio continua offline-first: joga-se local e o delta sobe
 * depois, em lote se preciso. Partida cronometrada, nao: o servidor e a
 * autoridade sobre o tempo (ADR-017) e cobra o tempo no instante em que o
 * lance chega. Um lote acumulado por falha de rede debitaria toda a espera
 * do primeiro lance do lote, e a bandeira poderia cair por um lance que o
 * jogador fez bem dentro do tempo. Entao, com relogio, o tabuleiro so
 * aceita o lance seguinte depois que o anterior foi confirmado — sem
 * servidor nao existe relogio autoritativo.
 */
/**
 * Por que nao ha relogio para mostrar.
 *
 * O bloco "Relogio" da barra lateral e renderizado sempre, mesmo sem
 * relogio: ele desaparecia quando a partida nao tinha controle de tempo, e
 * um bloco ausente e indistinguivel de um bloco que a interface esqueceu de
 * desenhar — quem procura o relogio nao tem como saber qual dos dois é.
 * Esta funcao escolhe a explicacao, em ordem de causa: sem controle de tempo
 * escolhido vem antes de API offline, porque mesmo com a API no ar aquela
 * partida nunca teria relogio.
 */
export function describeMissingClock(
  hasTimeControl: boolean,
  apiOnline: boolean,
  signedIn: boolean,
): string {
  if (!hasTimeControl) {
    return 'Esta partida nao tem relogio. Escolha um controle de tempo na aba "Novo jogo" — trocar reinicia a partida.';
  }
  if (!apiOnline) {
    return 'O relogio e mantido pelo servidor: sem a API no ar, nao ha contagem.';
  }
  if (!signedIn) {
    return 'O relogio e mantido pelo servidor: entre na sua conta para ter contagem.';
  }
  return 'Sincronizando o relogio com o servidor...';
}

export function acceptsMoveNow(
  hasClock: boolean,
  syncStatus: PersistenceStatus,
): boolean {
  if (!hasClock) {
    return true;
  }
  return syncStatus !== 'syncing' && syncStatus !== 'offline';
}
