/**
 * Tela de historico de partidas: lista as partidas salvas (mais recente
 * primeiro, exatamente como a API devolve — nao reordenamos), com os tres
 * estados visiveis de carregamento, e as acoes "Abrir", "Copiar PGN" e
 * "Excluir" por linha. A exclusao pede confirmacao na propria linha, em dois
 * passos, em vez de um dialogo do navegador.
 */
import { useEffect, useState } from 'react';

import { readActiveGameId } from '../../services/activeGame.js';
import type { AccountDto, ApiClient, GameDto } from '../../services/api.js';
import { GameRow } from './GameRow.js';
import { Icon, IconButton } from '../ui/Icon.js';
import { appendGames, canDeleteGame, removeGameRow } from './historyRows.js';

const PAGE_SIZE = 50;

interface GamesHistoryViewProps {
  client: ApiClient;
  account: AccountDto;
  onOpenGame(id: string): void;
  /**
   * Chamado quando a partida excluida era a partida ativa. O `App` limpa o
   * id ativo do storage e remonta o `GameView`, para a tela de jogo nao
   * continuar apontando para uma partida que nao existe mais.
   */
  onActiveGameDeleted(): void;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'loaded'; games: GameDto[] };

/** Feedback textual de "Copiar PGN", igual ao padrao de `PgnPanel.tsx`. */
interface CopyFeedback {
  gameId: string;
  text: string;
}

/** Feedback textual de erro de exclusao, mesmo padrao de `CopyFeedback`. */
interface DeleteFeedback {
  gameId: string;
  text: string;
}

export function GamesHistoryView({
  client,
  account,
  onOpenGame,
  onActiveGameDeleted,
}: GamesHistoryViewProps) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback | null>(null);
  // Linha em confirmacao de exclusao (segundo passo); nunca duas ao mesmo
  // tempo, por isso e um unico id e nao um conjunto.
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  // Linha com o DELETE em curso, para desabilitar os botoes e nao disparar
  // dois DELETE para a mesma partida.
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteFeedback, setDeleteFeedback] = useState<DeleteFeedback | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const activeGameId = readActiveGameId();

  function load(): void {
    setState({ status: 'loading' });
    client
      .listGames({ limit: PAGE_SIZE })
      .then((games) => {
        setState({ status: 'loaded', games });
        setHasMore(games.length === PAGE_SIZE);
      })
      .catch(() => {
        setState({
          status: 'error',
          message: 'Não foi possível carregar o histórico de partidas.',
        });
      });
  }

  function loadMore(offset: number): void {
    setLoadingMore(true);
    setMoreError(null);
    client
      .listGames({ limit: PAGE_SIZE, offset })
      .then(
        (page) => {
          setState((current) =>
            current.status === 'loaded'
              ? { status: 'loaded', games: appendGames(current.games, page) }
              : current,
          );
          setHasMore(page.length === PAGE_SIZE);
        },
        () => {
          setMoreError('Não foi possível carregar mais partidas.');
        },
      )
      .finally(() => {
        setLoadingMore(false);
      });
  }

  useEffect(() => {
    load();
    // `client` e criado uma unica vez pelo `App` (ver App.tsx) e nunca
    // muda de referencia; esta dependencia so documenta a intencao.
  }, [client]);

  async function handleCopyPgn(gameId: string): Promise<void> {
    try {
      const pgn = await client.exportPgn(gameId);
      if (navigator.clipboard?.writeText !== undefined) {
        await navigator.clipboard.writeText(pgn);
        setCopyFeedback({ gameId, text: 'Copiado!' });
      } else {
        setCopyFeedback({ gameId, text: 'Cópia não suportada neste navegador.' });
      }
    } catch {
      setCopyFeedback({ gameId, text: 'Não foi possível copiar.' });
    } finally {
      setTimeout(() => {
        setCopyFeedback(null);
      }, 2000);
    }
  }

  function handleRequestDelete(gameId: string): void {
    setPendingDeleteId(gameId);
  }

  function handleCancelDelete(): void {
    setPendingDeleteId(null);
  }

  async function handleConfirmDelete(game: GameDto): Promise<void> {
    setDeletingId(game.id);
    // Limpa o erro da tentativa anterior: sem isso, uma nova tentativa
    // mostraria o texto antigo enquanto o DELETE ainda esta em curso.
    setDeleteFeedback(null);
    try {
      await client.deleteGame(game.id);
      setState((current) =>
        current.status === 'loaded'
          ? { status: 'loaded', games: removeGameRow(current.games, game.id) }
          : current,
      );
      setPendingDeleteId(null);
      if (game.id === activeGameId) {
        onActiveGameDeleted();
      }
    } catch {
      setDeleteFeedback({ gameId: game.id, text: 'Não foi possível excluir a partida.' });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="history-view history-view-wide">
      <header className="page-title">
        <Icon name="layers" />
        <div>
          <h2>Partidas salvas</h2>
          <p>Suas partidas importadas e salvas no BeChess.</p>
        </div>
      </header>

      {state.status === 'loading' ? <p className="history-empty">Carregando...</p> : null}

      {state.status === 'error' ? (
        <div className="history-error">
          <p>{state.message}</p>
          <button type="button" onClick={load}>
            Tentar de novo
          </button>
        </div>
      ) : null}

      {state.status === 'loaded' && state.games.length === 0 ? (
        <p className="history-empty">Nenhuma partida salva ainda.</p>
      ) : null}

      {state.status === 'loaded' && state.games.length > 0 ? (
        <ul className="history-list history-cards">
          {state.games.map((game) => (
            <GameRow
              key={game.id}
              game={game}
              viewerId={account.id}
              owner={account}
              isActive={game.id === activeGameId}
            >
              {/* Avisos e "Excluir", que nem sempre existem, vem antes: assim
                  "Abrir" e "Copiar PGN" nao saem do lugar. */}
              {copyFeedback?.gameId === game.id ? (
                <span className="pgn-feedback">{copyFeedback.text}</span>
              ) : null}
              {deleteFeedback?.gameId === game.id ? (
                <span className="history-row-error">{deleteFeedback.text}</span>
              ) : null}
              {pendingDeleteId === game.id ? (
                <span className="history-row-confirm">
                  <button
                    type="button"
                    className="history-row-danger"
                    disabled={deletingId === game.id}
                    onClick={() => {
                      void handleConfirmDelete(game);
                    }}
                  >
                    Confirmar exclusão
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === game.id}
                    onClick={handleCancelDelete}
                  >
                    Cancelar
                  </button>
                </span>
              ) : (
                <>
                  {canDeleteGame(game) ? (
                    <IconButton
                      icon="trash"
                      label="Excluir"
                      className="history-row-danger"
                      disabled={deletingId === game.id}
                      onClick={() => handleRequestDelete(game.id)}
                    />
                  ) : null}
                  <IconButton
                    icon="open"
                    label="Abrir"
                    disabled={deletingId === game.id}
                    onClick={() => onOpenGame(game.id)}
                  />
                  <IconButton
                    icon="copy"
                    label="Copiar PGN"
                    disabled={deletingId === game.id}
                    onClick={() => {
                      void handleCopyPgn(game.id);
                    }}
                  />
                </>
              )}
            </GameRow>
          ))}
        </ul>
      ) : null}

      {moreError !== null ? <p className="history-row-error">{moreError}</p> : null}
      {state.status === 'loaded' && hasMore ? (
        <button
          type="button"
          className="history-more"
          disabled={loadingMore}
          onClick={() => loadMore(state.games.length)}
        >
          {loadingMore ? 'Carregando...' : 'Carregar mais'}
        </button>
      ) : null}
    </div>
  );
}
