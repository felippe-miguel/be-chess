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
  type MoveDto,
} from '../../services/api.js';
import {
  clearActiveGameId,
  readActiveGameId,
  writeActiveGameId,
} from '../../services/activeGame.js';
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
  /** Cria a partida no servidor e passa a sincroniza-la. Chamado por `startNewGame`. */
  startGame(input: CreateGameBody): Promise<void>;
  /** Carrega a partida ativa gravada no storage para dentro do tabuleiro. */
  resumeActiveGame(): Promise<ResumedGame | null>;
}

const OFFLINE_ERROR_MESSAGE =
  'Nao foi possivel sincronizar a partida com o servidor. Continue jogando — a sincronizacao e retomada automaticamente.';

export function useGamePersistence({
  game,
  client,
  enabled,
}: UseGamePersistenceOptions): UseGamePersistence {
  const [status, setStatus] = useState<PersistenceStatus>(enabled ? 'idle' : 'disabled');
  const [gameId, setGameId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Id da partida e ply confirmado pelo servidor nao precisam renderizar
  // nada; vivem em refs para que o efeito de sincronizacao sempre leia o
  // valor mais recente sem entrar nas deps.
  const gameIdRef = useRef<string | null>(null);
  const syncedPlyRef = useRef(0);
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
          await clientRef.current.appendMove(currentGameId, move);
          syncedPlyRef.current = move.expectedPly;
        }
      } else {
        await clientRef.current.truncateMoves(currentGameId, action.fromPly);
        syncedPlyRef.current = action.fromPly - 1;
      }
      setStatus('synced');
      setErrorMessage(null);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'PLY_CONFLICT') {
        // O servidor ja tem aquele ply: recarrega a partida e realinha o
        // `syncedPly` com o que o servidor de fato possui, em vez de
        // insistir no mesmo delta.
        try {
          const refreshed = await clientRef.current.findGame(currentGameId);
          if (refreshed !== null) {
            syncedPlyRef.current = refreshed.moves.length;
          }
        } catch {
          // Falha ao recarregar: cai no tratamento de offline abaixo.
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

  async function startGame(input: CreateGameBody): Promise<void> {
    setStatus('syncing');
    setErrorMessage(null);
    try {
      const created = await clientRef.current.createGame(input);
      gameIdRef.current = created.game.id;
      syncedPlyRef.current = created.moves.length;
      setGameId(created.game.id);
      writeActiveGameId(created.game.id);
      setStatus('synced');
      // O efeito que observa o historico pulou toda mudanca ocorrida
      // enquanto a partida ainda nao existia no servidor (`gameIdRef` nulo).
      // Um sync explicito aqui recupera os lances que o usuario jogou nesse
      // intervalo, em vez de esperar o proximo lance para faze-lo.
      enqueueSync(runSync);
    } catch (error) {
      gameIdRef.current = null;
      setGameId(null);
      setStatus('offline');
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Nao foi possivel criar a partida no servidor.',
      );
    }
  }

  async function resumeActiveGame(): Promise<ResumedGame | null> {
    const activeId = readActiveGameId();
    if (activeId === null) {
      return null;
    }
    try {
      const found = await clientRef.current.findGame(activeId);
      if (found === null) {
        clearActiveGameId();
        return null;
      }
      const loaded = gameRef.current.loadHistory(
        found.game.initialFen,
        found.moves.map((move) => move.uci),
      );
      if (!loaded) {
        clearActiveGameId();
        return null;
      }
      gameIdRef.current = found.game.id;
      syncedPlyRef.current = found.moves.length;
      setGameId(found.game.id);
      setStatus('synced');
      setErrorMessage(null);
      return { game: found.game, moves: found.moves };
    } catch (error) {
      setStatus('offline');
      setErrorMessage(error instanceof ApiError ? error.message : OFFLINE_ERROR_MESSAGE);
      return null;
    }
  }

  return { status, gameId, errorMessage, startGame, resumeActiveGame };
}
