/**
 * Sincroniza a sessao de jogo local com a API (M3, fatia 5a): cria a partida
 * no servidor, mantem-na atualizada a cada lance e permite retomar a partida
 * ativa gravada no storage ao recarregar a pagina.
 *
 * Mantido separado de `useChessGame` de proposito (ver ADR-008 - o hook do
 * jogo nao deve crescer para conhecer a API), no mesmo espirito de
 * `useEngineOpponent`. A decisao de "o que sincronizar" mora em
 * `movesToSync.ts`, pura e testada em Node; este hook so executa a decisao.
 */
import { useEffect, useRef, useState } from 'react';

import type { Fen } from '@chesslab/chess-core';

import {
  ApiError,
  type ApiClient,
  type CreateGameBody,
  type GameDto,
  type GameWithMoves,
  type MoveDto,
} from '../../services/api.js';
import {
  clearActiveGameId,
  readActiveGameId,
  writeActiveGameId,
} from '../../services/activeGame.js';
import { opensInOnlineView } from '../online/onlineSync.js';
import { resolveSync } from './movesToSync.js';
import type { UseChessGame } from './useChessGame.js';

export type PersistenceStatus = 'disabled' | 'idle' | 'syncing' | 'synced' | 'offline';

export interface UseGamePersistenceOptions {
  game: UseChessGame;
  client: ApiClient;
  /** Falso enquanto a API estiver offline/verificando - nenhuma requisicao e feita. */
  enabled: boolean;
}

/** O que a UI precisa saber para restaurar modo/lado/nivel junto com o tabuleiro. */
export interface ResumedGame {
  game: GameDto;
  moves: MoveDto[];
}

export interface UseGamePersistence {
  status: PersistenceStatus;
  gameId: string | null;
  errorMessage: string | null;
  /**
   * Ultimo `GameDto` recebido do servidor - traz `clock`/`timeControl` para
   * a UI do relogio (ver `useGameClock.ts`) e `status`/`resultReason` para
   * detectar fim de partida por tempo. `null` antes da primeira resposta.
   */
  remoteGame: GameDto | null;
  /** Tempo que sobrou em cada lance confirmado; null em partida sem relogio. */
  moveClocks: readonly (number | null)[];
  /** `serverNow` da mesma resposta que trouxe `remoteGame` - calibra o offset do relogio. */
  serverNow: string | null;
  /** Cria a partida no servidor e passa a sincroniza-la. Chamado por `startNewGame`. */
  startGame(input: CreateGameBody): Promise<void>;
  /** Salva um PGN ja carregado no tabuleiro como partida nova. */
  importGame(pgn: string): Promise<void>;
  /**
   * Carrega a partida ativa gravada no storage para dentro do tabuleiro.
   * Partida online nao terminada volta sem ser carregada: ela tem tela propria.
   */
  resumeActiveGame(): Promise<ResumedGame | null>;
  /** Id da partida aberta so para assistir; nada dela e escrito no servidor. */
  watchedId: string | null;
  /** Carrega uma partida de outros, sem torna-la a partida ativa. */
  watchGame(id: string): Promise<GameDto | null>;
  /**
   * Reivindica o fim da partida por tempo (`POST /games/:id/timeout`).
   * Devolve `true` quando o servidor confirmou a queda de bandeira (e ja
   * atualizou `remoteGame`/`serverNow`), `false` quando discordou (409
   * NO_FLAG_FALL) - nesse caso nada muda, so drift entre os relogios.
   */
  claimTimeout(): Promise<boolean>;
  /** Encerra por desistencia, depois dos lances ainda na fila. */
  resign(): void;
}

const OFFLINE_ERROR_MESSAGE =
  'Não foi possível sincronizar a partida com o servidor. Continue jogando — a sincronização é retomada automaticamente.';

export function useGamePersistence({
  game,
  client,
  enabled,
}: UseGamePersistenceOptions): UseGamePersistence {
  const [status, setStatus] = useState<PersistenceStatus>(enabled ? 'idle' : 'disabled');
  const [gameId, setGameId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [remoteGame, setRemoteGame] = useState<GameDto | null>(null);
  const [serverNow, setServerNow] = useState<string | null>(null);
  const [moveClocks, setMoveClocks] = useState<readonly (number | null)[]>([]);
  const [watchedId, setWatchedId] = useState<string | null>(null);

  function keepClocks(moves: readonly MoveDto[]): void {
    setMoveClocks(moves.map((move) => move.clockRemainingMs));
  }

  // Id da partida e ply confirmado pelo servidor nao precisam renderizar
  // nada; vivem em refs para que o efeito de sincronizacao sempre leia o
  // valor mais recente sem entrar nas deps.
  const gameIdRef = useRef<string | null>(null);
  const syncedPlyRef = useRef(0);
  // Muda a cada partida aberta. Resposta que chega de uma sessao anterior e
  // descartada: sem isso ela religaria a sincronizacao a partida errada.
  const sessionRef = useRef(0);
  const initialFenRef = useRef<Fen>(game.initialFen);
  initialFenRef.current = game.initialFen;

  // Referencia "ao vivo" para `game`, no mesmo padrao de `useEngineOpponent`:
  // `game` e um objeto novo a cada render, entao colocá-lo nas deps do
  // efeito de sincronizacao faria ele re-executar sem necessidade.
  const gameRef = useRef(game);
  gameRef.current = game;

  const clientRef = useRef(client);
  clientRef.current = client;

  // Cadeia de promessas: garante que a sincronizacao e sempre serial. Um
  // `append` nunca sai antes do anterior terminar, senao o `expectedPly`
  // enviado para a API fica defasado e ela devolve 409 — e os lances do
  // humano e da engine chegam em rajada, entao isso nao e teorico.
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());

  function enqueueSync(task: () => Promise<void>): void {
    syncChainRef.current = syncChainRef.current.then(task, task);
  }

  async function runSync(): Promise<void> {
    const currentGameId = gameIdRef.current;
    if (currentGameId === null) {
      return;
    }
    const localUcis = gameRef.current.history.map((move) => move.uci);
    const action = resolveSync(localUcis, syncedPlyRef.current);
    if (action.kind === 'nothing') {
      setStatus('synced');
      return;
    }

    setStatus('syncing');
    try {
      if (action.kind === 'append') {
        for (const move of action.moves) {
          const response = await clientRef.current.appendMove(currentGameId, move);
          syncedPlyRef.current = move.expectedPly;
          setMoveClocks((clocks) => [
            ...clocks.slice(0, move.expectedPly - 1),
            response.move.clockRemainingMs,
          ]);
          setRemoteGame(response.game);
          setServerNow(response.serverNow);
        }
      } else {
        const response = await clientRef.current.truncateMoves(
          currentGameId,
          action.fromPly,
        );
        syncedPlyRef.current = action.fromPly - 1;
        setMoveClocks((clocks) => clocks.slice(0, action.fromPly - 1));
        setRemoteGame(response.game);
        setServerNow(response.serverNow);
      }
      setStatus('synced');
      setErrorMessage(null);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : null;
      if (code === 'PLY_CONFLICT' || code === 'GAME_TIMED_OUT') {
        // O servidor ja tem aquele ply, ou o lance chegou depois da
        // bandeira cair: recarrega a partida e realinha o `syncedPly` com o
        // que o servidor de fato possui, em vez de insistir no mesmo delta.
        try {
          const refreshed = await clientRef.current.findGame(currentGameId);
          if (refreshed !== null) {
            syncedPlyRef.current = refreshed.moves.length;
            keepClocks(refreshed.moves);
            setRemoteGame(refreshed.game);
            setServerNow(refreshed.serverNow);
          }
        } catch {
          // Falha ao recarregar: cai no tratamento de offline abaixo.
        }
        if (code === 'GAME_TIMED_OUT') {
          // Fim de partida legitimo, nao problema de conectividade: o
          // `remoteGame` acima ja carrega o motivo para a UI exibir.
          setStatus('synced');
          setErrorMessage(null);
          return;
        }
      }
      setStatus('offline');
      setErrorMessage(OFFLINE_ERROR_MESSAGE);
      // Nao propaga: o jogo continua jogavel com a API offline (ADR-004).
      // Como o delta e sempre recalculado a partir de `syncedPlyRef`, a
      // proxima mudanca de historico tenta de novo e se recupera sozinha.
    }
  }

  useEffect(() => {
    if (!enabled || gameIdRef.current === null) {
      return;
    }
    enqueueSync(runSync);
    // `game.history` e um array novo a cada sync(); sua referencia e o
    // gatilho correto para "o historico local mudou".
  }, [enabled, game.history]);

  useEffect(() => {
    if (!enabled) {
      setStatus('disabled');
    }
  }, [enabled]);

  /**
   * Troca a partida sincronizada pela que `create` abrir no servidor.
   *
   * Desliga a partida anterior **antes** da requisicao, e nao quando ela
   * responde: quem chama ja trocou o tabuleiro, e uma sincronizacao nesse
   * intervalo levaria o historico novo para a partida antiga — com o tabuleiro
   * zerado, apagando todos os lances dela.
   *
   * Entra na mesma fila da sincronizacao para que um lance ainda em voo termine
   * de ser salvo na partida a que pertence.
   */
  function openGame(
    create: () => Promise<GameWithMoves>,
    failureMessage: string,
  ): Promise<void> {
    sessionRef.current += 1;
    const session = sessionRef.current;
    gameIdRef.current = null;
    setGameId(null);
    setRemoteGame(null);
    setMoveClocks([]);
    setServerNow(null);
    setStatus('syncing');
    setErrorMessage(null);

    enqueueSync(async () => {
      if (session !== sessionRef.current) {
        return;
      }
      try {
        const created = await create();
        if (session !== sessionRef.current) {
          return;
        }
        gameIdRef.current = created.game.id;
        syncedPlyRef.current = created.moves.length;
        keepClocks(created.moves);
        setGameId(created.game.id);
        setRemoteGame(created.game);
        setServerNow(created.serverNow);
        writeActiveGameId(created.game.id);
        setStatus('synced');
        // O efeito que observa o historico pulou toda mudanca ocorrida
        // enquanto a partida ainda nao existia no servidor (`gameIdRef` nulo).
        // Um sync explicito aqui recupera os lances que o usuario jogou nesse
        // intervalo, em vez de esperar o proximo lance para faze-lo.
        enqueueSync(runSync);
      } catch (error) {
        if (session !== sessionRef.current) {
          return;
        }
        setStatus('offline');
        setErrorMessage(error instanceof ApiError ? error.message : failureMessage);
      }
    });
    return syncChainRef.current;
  }

  function startGame(input: CreateGameBody): Promise<void> {
    return openGame(
      () => clientRef.current.createGame(input),
      'Não foi possível criar a partida no servidor.',
    );
  }

  function importGame(pgn: string): Promise<void> {
    return openGame(
      () => clientRef.current.importPgn({ pgn }),
      'Não foi possível salvar a partida importada no servidor.',
    );
  }

  function loadOnBoard(found: GameWithMoves): boolean {
    return gameRef.current.loadHistory(
      found.game.initialFen,
      found.moves.map((move) => move.uci),
      {
        whiteName: found.game.whiteName ?? found.game.whitePlayer?.name ?? null,
        blackName: found.game.blackName ?? found.game.blackPlayer?.name ?? null,
        whiteElo: found.game.whiteElo,
        blackElo: found.game.blackElo,
        // Em partida com relogio quem mostra o tempo e o painel do relogio.
        clocks:
          found.game.timeControl === null
            ? found.moves.map((move) => move.clockRemainingMs)
            : [],
      },
      found.game.sourcePgn,
    );
  }

  // `gameIdRef` fica nulo: sincronizacao, desistencia e tempo viram nada.
  async function watchGame(id: string): Promise<GameDto | null> {
    const found = await clientRef.current.findGame(id);
    if (found === null || !loadOnBoard(found)) {
      return null;
    }
    keepClocks(found.moves);
    setRemoteGame(found.game);
    setServerNow(found.serverNow);
    setWatchedId(found.game.id);
    return found.game;
  }

  async function resumeActiveGame(): Promise<ResumedGame | null> {
    const activeId = readActiveGameId();
    if (activeId === null) {
      return null;
    }
    const session = sessionRef.current;
    try {
      const found = await clientRef.current.findGame(activeId);
      if (session !== sessionRef.current) {
        // O usuario abriu outra partida enquanto esta carregava: a dele vence.
        return null;
      }
      // Partida de outra conta (troca de login neste navegador) nao e retomada.
      if (found === null || found.game.viewerRole === 'spectator') {
        clearActiveGameId();
        return null;
      }
      if (opensInOnlineView(found.game)) {
        clearActiveGameId();
        return { game: found.game, moves: found.moves };
      }
      if (!loadOnBoard(found)) {
        clearActiveGameId();
        return null;
      }
      gameIdRef.current = found.game.id;
      syncedPlyRef.current = found.moves.length;
      keepClocks(found.moves);
      setGameId(found.game.id);
      setRemoteGame(found.game);
      setServerNow(found.serverNow);
      setStatus('synced');
      setErrorMessage(null);
      return { game: found.game, moves: found.moves };
    } catch (error) {
      setStatus('offline');
      setErrorMessage(error instanceof ApiError ? error.message : OFFLINE_ERROR_MESSAGE);
      return null;
    }
  }

  function resign(): void {
    const session = sessionRef.current;
    enqueueSync(async () => {
      const currentGameId = gameIdRef.current;
      if (currentGameId === null || session !== sessionRef.current) {
        return;
      }
      try {
        const result = await clientRef.current.resign(currentGameId);
        keepClocks(result.moves);
        setRemoteGame(result.game);
        setServerNow(result.serverNow);
        setStatus('synced');
        setErrorMessage(null);
      } catch (error) {
        setStatus('offline');
        setErrorMessage(
          error instanceof ApiError ? error.message : OFFLINE_ERROR_MESSAGE,
        );
      }
    });
  }

  async function claimTimeout(): Promise<boolean> {
    const currentGameId = gameIdRef.current;
    if (currentGameId === null) {
      return false;
    }
    try {
      const result = await clientRef.current.claimTimeout(currentGameId);
      if (result === null) {
        // 409 NO_FLAG_FALL: o servidor discorda do nosso relogio. Nao e
        // erro - so drift. Nada muda aqui; a proxima leitura reconcilia.
        return false;
      }
      syncedPlyRef.current = result.moves.length;
      keepClocks(result.moves);
      setRemoteGame(result.game);
      setServerNow(result.serverNow);
      setStatus('synced');
      setErrorMessage(null);
      return true;
    } catch (error) {
      setStatus('offline');
      setErrorMessage(error instanceof ApiError ? error.message : OFFLINE_ERROR_MESSAGE);
      return false;
    }
  }

  return {
    status,
    gameId,
    errorMessage,
    remoteGame,
    moveClocks,
    serverNow,
    startGame,
    importGame,
    resumeActiveGame,
    watchedId,
    watchGame,
    claimTimeout,
    resign,
  };
}
