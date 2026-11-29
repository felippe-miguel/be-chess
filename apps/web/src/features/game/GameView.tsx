/**
 * Composicao da tela unica do jogo: tabuleiro a esquerda, painel lateral
 * (configuracao, status, controles, historico, PGN) a direita. Em telas
 * estreitas as colunas colapsam via CSS (ver `styles.css`).
 *
 * O modo contra o computador e inteiramente opcional por cima do hot-seat
 * original: a engine so e criada quando `mode === 'vs-engine'` (ver
 * `useEngine`), e uma falha ao carrega-la rebaixa a interacao para hot-seat
 * sem travar o tabuleiro (ver `effectiveMode` abaixo).
 */
import { useEffect, useRef, useState } from 'react';

import type { Color } from '@chesslab/chess-core';
import { findLevel, STRENGTH_LEVELS } from '@chesslab/chess-engine';
import type { StrengthLevel } from '@chesslab/chess-engine';

import type { ApiClient, CreateGameBody } from '../../services/api.js';
import { readPreferences, writePreferences } from '../../services/preferences.js';
import { useEngine } from '../engine/useEngine.js';
import { useEngineOpponent } from '../engine/useEngineOpponent.js';
import { BoardPanel } from './BoardPanel.js';
import type { ApiStatus } from './bootPersistence.js';
import { decideBoot } from './bootPersistence.js';
import { GameControls } from './GameControls.js';
import { GameSetupPanel } from './GameSetupPanel.js';
import { GameStatus } from './GameStatus.js';
import type { GameMode, HumanSide } from './gameMode.js';
import { isHumanColor, resolveHumanColor } from './gameMode.js';
import type { PersistenceStatus } from './useGamePersistence.js';
import { useGamePersistence } from './useGamePersistence.js';
import { MoveList } from './MoveList.js';
import { PgnPanel } from './PgnPanel.js';
import { PromotionDialog } from './PromotionDialog.js';
import { useChessGame } from './useChessGame.js';

function useApiHealth(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>('checking');

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch('/api/v1/health', { signal: controller.signal });
        setStatus(response.ok ? 'online' : 'offline');
      } catch {
        // Abortar o fetch no cleanup do efeito NAO e a API estar offline. Em
        // StrictMode o efeito roda duas vezes e o cleanup da primeira passagem
        // aborta aquele fetch; tratar isso como 'offline' publicava um
        // 'offline' falso antes do 'online' da segunda passagem, e o efeito de
        // boot abaixo abandonava a persistencia de vez — a partida deixava de
        // ser salva com a API no ar.
        if (controller.signal.aborted) {
          return;
        }
        setStatus('offline');
      }
    })();
    return () => {
      controller.abort();
    };
  }, []);

  return status;
}

function apiStatusText(status: ApiStatus): string {
  if (status === 'checking') {
    return 'API: verificando...';
  }
  return status === 'online' ? 'API: conectada' : 'API: offline';
}

/** Mensagem em portugues sobre o estado da sincronizacao da partida com o servidor. */
function persistenceStatusText(status: PersistenceStatus): string | null {
  switch (status) {
    case 'disabled':
    case 'idle':
      return null;
    case 'syncing':
      return 'Salvando...';
    case 'synced':
      return 'Partida salva';
    case 'offline':
      return 'Sem salvar (offline)';
    default: {
      const exhaustiveCheck: never = status;
      return exhaustiveCheck;
    }
  }
}

/**
 * Referencia estavel usada apenas quando `STRENGTH_LEVELS` estiver vazio
 * (nunca deveria acontecer em producao) - evita criar um objeto literal novo
 * a cada render, o que faria os efeitos que observam o nivel disparar sem
 * necessidade.
 */
const FALLBACK_LEVEL: StrengthLevel = {
  id: 'fallback',
  label: 'Padrao',
  elo: 1500,
  movetimeMs: 500,
};

// Resolvido por id, nunca por posicao (ver ADR-016): o primeiro elemento do
// ladder mudou quando os niveis `novice`/`easy` entraram no pe, e um default
// posicional teria trocado silenciosamente o nivel padrao de "Iniciante
// ~1000" para o novo degrau mais fraco.
const DEFAULT_LEVEL_ID =
  findLevel('beginner')?.id ?? STRENGTH_LEVELS[0]?.id ?? FALLBACK_LEVEL.id;

/**
 * Monta o corpo de `POST /games` a partir do modo, da cor do humano e do
 * nivel escolhidos. Extraido para ser reutilizado tanto por `startNewGame`
 * (partida iniciada pelo usuario) quanto pelo boot default, quando nao ha
 * partida ativa para retomar e a sessao nasce a partir das preferencias
 * gravadas.
 */
function buildCreateGameBody(
  gameMode: GameMode,
  humanColor: Color,
  level: StrengthLevel,
): CreateGameBody {
  if (gameMode !== 'vs-engine') {
    return { opponentType: 'human' };
  }
  return {
    opponentType: 'engine',
    playerColor: humanColor,
    engine: {
      name: 'Stockfish',
      elo: level.unlimited === true ? null : level.elo,
      level: level.id,
    },
  };
}

export interface GameViewProps {
  client: ApiClient;
  /** Navega para a tela de historico de partidas (ver `App.tsx`, ADR-015). */
  onOpenHistory(): void;
}

export function GameView({ client, onOpenHistory }: GameViewProps) {
  const game = useChessGame();
  const apiStatus = useApiHealth();

  // Preferencias gravadas (modo/lado/nivel da ultima partida) sao o estado
  // *inicial* destes tres estados — lidas uma unica vez, na primeira
  // renderizacao, via `useRef`. Se a retomada de uma partida ativa
  // acontecer (ver efeito de boot abaixo), ela sobrescreve estes valores;
  // a inicializacao por preferencia nunca roda de novo depois disso.
  const preferencesRef = useRef(readPreferences());
  const initialPreferences = preferencesRef.current;

  const [mode, setMode] = useState<GameMode>(initialPreferences?.mode ?? 'hotseat');
  const [humanSide, setHumanSide] = useState<HumanSide>(
    initialPreferences?.humanSide ?? 'white',
  );
  const [humanColor, setHumanColor] = useState<Color>('w');
  const [levelId, setLevelId] = useState<string>(
    initialPreferences?.levelId ?? DEFAULT_LEVEL_ID,
  );
  // Incrementado em toda operacao que invalida uma busca em andamento, para
  // que o resultado de uma busca superada nunca seja aplicado por engano
  // (ver comentario em `useEngineOpponent`).
  const [generation, setGeneration] = useState(0);
  // Verdadeiro enquanto a tentativa de retomar a partida ativa esta em
  // curso: nesse intervalo a engine nao pode pensar nem aplicar lance,
  // porque o tabuleiro ainda pode estar na posicao anterior (hot-seat
  // default) e nao na posicao retomada.
  const [resuming, setResuming] = useState(true);
  // Marca que a retomada ja foi tentada com a API online (com sucesso ou sem
  // partida ativa para retomar) - garante que o efeito de boot roda uma unica
  // vez e nunca sobrescreve uma partida iniciada pelo usuario. A passagem com
  // a API offline nao marca nada: ali nada foi tentado.
  const bootHandledRef = useRef(false);
  // A retomada e assincrona: se o usuario comecar uma partida antes dela
  // terminar, o resultado da retomada precisa ser descartado em vez de
  // sobrescrever a partida que ele acabou de criar.
  const userStartedRef = useRef(false);

  const level: StrengthLevel =
    findLevel(levelId) ?? findLevel('beginner') ?? STRENGTH_LEVELS[0] ?? FALLBACK_LEVEL;
  const engineEnabled = mode === 'vs-engine';
  const {
    engine,
    status: engineStatus,
    errorMessage: engineError,
  } = useEngine(engineEnabled, level);

  // Se a engine falhou ao carregar, a interacao se comporta como hot-seat
  // em vez de travar o tabuleiro - ver requisito de robustez do milestone.
  const effectiveMode: GameMode = engineStatus === 'failed' ? 'hotseat' : mode;

  const persistence = useGamePersistence({
    game,
    client,
    enabled: apiStatus === 'online',
  });
  const persistenceRef = useRef(persistence);
  persistenceRef.current = persistence;

  // Enquanto a retomada esta em curso, a engine fica desligada (modo
  // hot-seat efetivo) para nao pensar nem jogar sobre uma posicao que ainda
  // vai ser substituida por `loadHistory`.
  const engineOpponentMode: GameMode = resuming ? 'hotseat' : effectiveMode;

  const { thinking, stopSearch } = useEngineOpponent({
    mode: engineOpponentMode,
    humanColor,
    engine,
    level,
    game,
    generation,
  });

  // Tenta retomar a partida ativa uma unica vez, quando a API fica online.
  // Se a API nunca ficar online (fica offline) a retomada e abandonada e o
  // tabuleiro segue jogavel do zero (ADR-004). A decisao em si (esperar,
  // retomar ou desistir por agora) vive em `decideBoot` (`bootPersistence.ts`,
  // ADR-008) - extraida de proposito para ser testavel fora do React.
  useEffect(() => {
    const bootDecision = decideBoot(apiStatus, bootHandledRef.current);
    if (bootDecision === 'wait') {
      return;
    }
    if (bootDecision === 'give-up') {
      // Ainda nao houve retomada: nada foi tentado, entao `bootHandledRef`
      // continua falso de proposito. Se a API ficar online mais tarde, este
      // efeito roda de novo e retoma; marcar como tratado aqui tornava um
      // 'offline' transitorio definitivo.
      setResuming(false);
      return;
    }
    bootHandledRef.current = true;
    (async () => {
      const resumed = await persistenceRef.current.resumeActiveGame();
      if (userStartedRef.current) {
        // O usuario iniciou uma partida enquanto a retomada corria: a
        // partida dele vence, e o resultado da retomada e descartado.
        setResuming(false);
        return;
      }
      if (resumed === null) {
        // Nada para retomar (primeira visita, ou a partida ativa nao existe
        // mais no servidor): cria ja uma partida default, para que a sessao
        // que o usuario comecar a jogar agora esteja persistida sem ele
        // precisar clicar em "novo jogo" primeiro. O modo/lado/nivel vem das
        // preferencias gravadas (que ja sao o estado inicial de `mode`,
        // `humanSide` e `levelId` acima) - "random" sorteia a cor aqui,
        // uma unica vez para esta partida.
        const nextHumanColor = resolveHumanColor(humanSide);
        setHumanColor(nextHumanColor);
        void persistenceRef.current.startGame(
          buildCreateGameBody(mode, nextHumanColor, level),
        );
      } else {
        const resumedMode: GameMode =
          resumed.game.opponentType === 'engine' ? 'vs-engine' : 'hotseat';
        setMode(resumedMode);
        if (resumed.game.playerColor !== null) {
          setHumanColor(resumed.game.playerColor);
          setHumanSide(resumed.game.playerColor === 'w' ? 'white' : 'black');
        }
        if (resumed.game.engine !== null) {
          const resumedLevel = findLevel(resumed.game.engine.level);
          if (resumedLevel !== undefined) {
            setLevelId(resumedLevel.id);
          }
        }
      }
      setResuming(false);
      setGeneration((value) => value + 1);
    })();
  }, [apiStatus]);

  function startNewGame(nextMode: GameMode, nextSide: HumanSide): void {
    bootHandledRef.current = true;
    userStartedRef.current = true;
    setResuming(false);
    stopSearch();
    game.reset();
    setMode(nextMode);
    setHumanSide(nextSide);
    const nextHumanColor = resolveHumanColor(nextSide);
    setHumanColor(nextHumanColor);
    setGeneration((value) => value + 1);
    // Preferencia gravada: o LADO escolhido ('random' incluso), nunca a cor
    // sorteada - ver doc-comment de `resolveHumanColor`.
    writePreferences({ mode: nextMode, humanSide: nextSide, levelId });

    void persistenceRef.current.startGame(
      buildCreateGameBody(nextMode, nextHumanColor, level),
    );
  }

  function handleModeChange(nextMode: GameMode): void {
    startNewGame(nextMode, humanSide);
  }

  function handleSideChange(nextSide: HumanSide): void {
    startNewGame(mode, nextSide);
  }

  function handleLevelChange(nextLevelId: string): void {
    // Mudanca de nivel no meio da partida e permitida e nao reseta nada;
    // `useEngine` observa `level` e chama `setStrength`.
    setLevelId(nextLevelId);
    writePreferences({ mode, humanSide, levelId: nextLevelId });
  }

  function handleNewGame(): void {
    startNewGame(mode, humanSide);
  }

  function handleUndo(): void {
    if (effectiveMode === 'vs-engine') {
      stopSearch();
      game.undoPlies(2);
      setGeneration((value) => value + 1);
      return;
    }
    game.undo();
  }

  function canHumanMove(color: Color): boolean {
    if (resuming) {
      return false;
    }
    if (!isHumanColor(effectiveMode, humanColor, color)) {
      return false;
    }
    if (effectiveMode === 'vs-engine' && thinking) {
      return false;
    }
    return true;
  }

  return (
    <div className="game-view">
      <BoardPanel game={game} canHumanMove={canHumanMove} />
      <div className="side-panel">
        <GameSetupPanel
          mode={mode}
          humanSide={humanSide}
          levelId={levelId}
          onModeChange={handleModeChange}
          onSideChange={handleSideChange}
          onLevelChange={handleLevelChange}
        />
        {engineEnabled ? (
          <EngineBanner
            status={engineStatus}
            thinking={thinking}
            errorMessage={engineError}
          />
        ) : null}
        <GameStatus
          snapshot={game.snapshot}
          viewPly={game.viewPly}
          historyLength={game.history.length}
          isLive={game.isLive}
          goToLive={game.last}
        />
        <GameControls
          isLive={game.isLive}
          historyLength={game.history.length}
          viewPly={game.viewPly}
          reset={handleNewGame}
          undo={handleUndo}
          flip={game.flip}
          first={game.first}
          prev={game.prev}
          next={game.next}
          last={game.last}
        />
        <MoveList history={game.history} viewPly={game.viewPly} goToPly={game.goToPly} />
        <PgnPanel exportPgn={game.exportPgn} importPgn={game.importPgn} />
        <footer className="api-status">
          <button type="button" className="history-link" onClick={onOpenHistory}>
            Partidas salvas
          </button>
          <span>
            {[apiStatusText(apiStatus), persistenceStatusText(persistence.status)]
              .filter((text): text is string => text !== null)
              .join(' · ')}
          </span>
        </footer>
      </div>
      {game.pendingPromotion !== null ? (
        <PromotionDialog
          color={game.snapshot.turn}
          onSelect={game.confirmPromotion}
          onCancel={game.cancelPromotion}
        />
      ) : null}
    </div>
  );
}

interface EngineBannerProps {
  status: ReturnType<typeof useEngine>['status'];
  thinking: boolean;
  errorMessage: string | null;
}

/** Mensagens em portugues sobre o estado da engine: carregando, pensando ou falha. */
function EngineBanner({ status, thinking, errorMessage }: EngineBannerProps) {
  if (status === 'failed' && errorMessage !== null) {
    return <p className="engine-banner engine-banner-error">{errorMessage}</p>;
  }
  if (status === 'loading') {
    return <p className="engine-banner">Carregando motor...</p>;
  }
  if (status === 'ready' && thinking) {
    return (
      <p className="engine-banner engine-banner-thinking">
        O computador esta pensando...
      </p>
    );
  }
  return null;
}
