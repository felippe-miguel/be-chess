/**
 * Composicao da tela unica do jogo: tabuleiro a esquerda, painel lateral a
 * direita. Em telas estreitas as colunas colapsam via CSS (ver `styles.css`).
 *
 * A barra lateral e organizada em abas (`sideTabsModel.ts`) e cada bloco e um
 * acordeao (`SidePanelSection`). Fora das abas ficam o status da partida, o
 * banner da engine e o rodape de API: sao o estado corrente do jogo e nao
 * devem depender da aba aberta.
 *
 * O modo contra o computador e inteiramente opcional por cima do hot-seat
 * original: a engine so e criada quando `mode === 'vs-engine'` (ver
 * `useEngine`), e uma falha ao carrega-la rebaixa a interacao para hot-seat
 * sem travar o tabuleiro (ver `effectiveMode` abaixo).
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { chessRules } from '@chesslab/chess-core';
import type { Color, Fen, Uci } from '@chesslab/chess-core';
import { findLevel, STRENGTH_LEVELS } from '@chesslab/chess-engine';
import type { StrengthLevel } from '@chesslab/chess-engine';

import type { ApiClient, CreateGameBody, PlayerColor } from '../../services/api.js';
import { readPreferences, writePreferences } from '../../services/preferences.js';
import { readSoundEnabled, writeSoundEnabled } from '../../services/soundPreference.js';
import { useEngine } from '../engine/useEngine.js';
import { useEngineOpponent } from '../engine/useEngineOpponent.js';
import { BoardPanel } from './BoardPanel.js';
import type { ApiStatus } from './bootPersistence.js';
import { decideBoot } from './bootPersistence.js';
import { ClockPanel } from './ClockPanel.js';
import {
  acceptsMoveNow,
  describeMissingClock,
  describeTimeout,
  flaggedColorFromResult,
} from './clockDisplay.js';
import { GameControls } from './GameControls.js';
import { MoveNavigation } from './MoveNavigation.js';
import { useHistoryKeys } from './useHistoryKeys.js';
import { GameSetupPanel, TIME_CONTROL_PRESETS } from './GameSetupPanel.js';
import type { TimeControlPresetId } from './GameSetupPanel.js';
import { GameStatus } from './GameStatus.js';
import type { GameMode, HumanSide } from './gameMode.js';
import { isHumanColor, resolveHumanColor } from './gameMode.js';
import type { PersistenceStatus } from './useGamePersistence.js';
import { useGamePersistence } from './useGamePersistence.js';
import { useGameClock } from './useGameClock.js';
import { describeDeclaredResult } from '../history/historyRows.js';
import { PlayerBar } from './PlayerBar.js';
import { clockAtPly } from './material.js';
import { boardOverlay } from '../review/boardOverlay.js';
import { ClassificationBreakdown } from '../review/ClassificationBreakdown.js';
import { EvalBar } from '../review/EvalBar.js';
import { ReviewPanel, type MoveAtPly } from '../review/ReviewPanel.js';
import { evalBarReading } from '../review/reviewModel.js';
import { useGameReview } from '../review/useGameReview.js';
import { useSavedAnalysis } from '../review/useSavedAnalysis.js';
import { useVariation } from '../review/useVariation.js';
import { useVariationAnalysis } from '../review/useVariationAnalysis.js';
import { VariationPanel } from '../review/VariationPanel.js';
import { MoveList } from './MoveList.js';
import { PgnPanel } from './PgnPanel.js';
import { PromotionDialog } from './PromotionDialog.js';
import { useChessGame, type ImportPgnResult } from './useChessGame.js';
import { SoundPanel } from '../sound/SoundPanel.js';
import { soundForMove } from '../sound/moveSound.js';
import { playSound } from '../sound/soundPlayer.js';
import { useMoveSounds } from '../sound/useMoveSounds.js';
import { SidePanelSection } from '../layout/SidePanelSection.js';
import { SideTabs } from '../layout/SideTabs.js';
import { DEFAULT_SIDE_TAB } from '../layout/sideTabsModel.js';
import type { SideTabId } from '../layout/sideTabsModel.js';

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
  timeControlPresetId: TimeControlPresetId,
): CreateGameBody {
  const timeControl = TIME_CONTROL_PRESETS[timeControlPresetId].timeControl;
  if (gameMode !== 'vs-engine') {
    return { opponentType: 'human', timeControl };
  }
  return {
    opponentType: 'engine',
    playerColor: humanColor,
    engine: {
      name: 'Stockfish',
      elo: level.unlimited === true ? null : level.elo,
      level: level.id,
    },
    timeControl,
  };
}

/**
 * Preset cujo `timeControl` bate exatamente com o da partida retomada, para
 * a selecao do `GameSetupPanel` refletir o que o servidor diz - ou `'none'`
 * quando nao ha relogio ou o controle de tempo nao corresponde a nenhum dos
 * quatro presets (nao ha tempo customizado nesta milestone; se isso
 * acontecer e porque a partida veio de outro caminho, ex. import de PGN).
 */
function presetIdForTimeControl(
  timeControl: CreateGameBody['timeControl'],
): TimeControlPresetId {
  if (timeControl === null || timeControl === undefined) {
    return 'none';
  }
  const match = Object.entries(TIME_CONTROL_PRESETS).find(
    ([, preset]) =>
      preset.timeControl?.initialMs === timeControl.initialMs &&
      preset.timeControl?.incrementMs === timeControl.incrementMs,
  );
  return (match?.[0] as TimeControlPresetId | undefined) ?? 'none';
}

export interface GameViewProps {
  client: ApiClient;
  /** Navega para a tela de historico de partidas (ver `App.tsx`, ADR-015). */
  onOpenHistory(): void;
  onOpenProfile(): void;
  /** Sem conta se joga, mas nada vai para o servidor (ADR-039). */
  signedIn: boolean;
}

export function GameView({
  client,
  onOpenHistory,
  onOpenProfile,
  signedIn,
}: GameViewProps) {
  const game = useChessGame();
  const apiStatus = useApiHealth();

  // Som das pecas: preferencia do usuario, lida uma vez do storage e valida
  // para qualquer partida (ver `soundPreference.ts`).
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readSoundEnabled());

  // Aba aberta da barra lateral. Trocar de aba nao mexe em nada do jogo —
  // e so qual grupo de blocos esta na tela.
  const [sideTab, setSideTab] = useState<SideTabId>(DEFAULT_SIDE_TAB);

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
  // "Sem relogio" e o default desta milestone - nao ha preferencia gravada
  // para controle de tempo (ver `GameSetupPanel.tsx`).
  const [timeControlPresetId, setTimeControlPresetId] =
    useState<TimeControlPresetId>('none');
  // Cor que ficou sem tempo, confirmada pelo servidor (`POST
  // .../timeout`). So preenchido pelo fim de partida por tempo - um fim por
  // xeque-mate/afogamento continua vindo do `snapshot` local de sempre (ver
  // `GameStatus.tsx`).
  const [timedOutColor, setTimedOutColor] = useState<PlayerColor | null>(null);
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

  const persistence = useGamePersistence({
    game,
    client,
    enabled: apiStatus === 'online' && signedIn,
  });
  const persistenceRef = useRef(persistence);
  persistenceRef.current = persistence;

  // Verdadeiro tambem ao retomar (F5) uma partida que ja tinha acabado por
  // tempo antes do boot - nao so na queda de bandeira vivida nesta sessao.
  const remotelyFinishedByTimeout =
    persistence.remoteGame?.status === 'finished' &&
    persistence.remoteGame.resultReason === 'timeout';

  // PGN importado de partida que acabou por abandono, acordo ou tempo: a posicao
  // ainda tem lances, mas a partida ja tem resultado.
  const declaredResult =
    persistence.remoteGame?.status === 'finished' &&
    persistence.remoteGame.resultReason === null
      ? persistence.remoteGame.result
      : null;

  // Se a engine falhou ao carregar, ou a partida acabou por tempo, a
  // interacao se comporta como hot-seat (tabuleiro nao trava, mas tambem
  // nao joga mais nada) em vez de travar - mesmo mecanismo de robustez para
  // os dois casos.
  const effectiveMode: GameMode =
    engineStatus === 'failed' || remotelyFinishedByTimeout ? 'hotseat' : mode;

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
  // Referencia "ao vivo" para `stopSearch`, lida por `handleClockFlag` sem
  // precisar reordenar os hooks (mesmo padrao de `persistenceRef` acima).
  const stopSearchRef = useRef(stopSearch);
  stopSearchRef.current = stopSearch;

  async function handleClockFlag(flaggedColor: PlayerColor): Promise<boolean> {
    const confirmed = await persistenceRef.current.claimTimeout();
    if (confirmed) {
      stopSearchRef.current();
      setTimedOutColor(flaggedColor);
    }
    return confirmed;
  }

  // Review da partida (M5): roda no navegador, sob demanda, e sobrevive a
  // lances novos — so recomeca de onde o historico divergiu. Passar para o
  // servidor e a M6.
  // O som acompanha o historico do jogo, entao vale para os dois lados: lance
  // do humano e resposta da engine soam igual. Navegar a partida tambem soa:
  // toca o lance que produziu a posicao exibida — ver `useMoveSounds`.
  useMoveSounds({
    history: game.history,
    viewPly: game.viewPly,
    isGameOver: game.snapshot.isGameOver,
    enabled: soundEnabled,
  });

  const review = useGameReview({
    initialFen: game.initialFen,
    history: game.history,
    viewPly: game.viewPly,
  });
  useSavedAnalysis(client, persistence.gameId, review);

  // Preview do melhor lance no tabuleiro. Ligado por default: quem roda o
  // review quer justamente ver a alternativa. O estado mora aqui porque o
  // checkbox esta no painel de review e a seta, no tabuleiro.
  const [showBestMove, setShowBestMove] = useState(true);

  // Linha alternativa (M11). O som dela sai daqui porque o historico da
  // partida nao muda.
  const variation = useVariation(game, (move) => {
    if (soundEnabled) {
      const after = chessRules.createGame({ fen: move.fenAfter }).snapshot();
      playSound(soundForMove(move, after.isGameOver));
    }
  });
  const branch = variation.current;

  // Candidato escolhido na lista de melhores lances, preso a posicao em que foi
  // escolhido: navegar descarta a selecao sozinho, sem effect de limpeza — a
  // seta de "Cf3" do lance 10 nao faz sentido no lance 11.
  const [preview, setPreview] = useState<{ fen: Fen; uci: Uci } | null>(null);
  const previewMove =
    preview !== null && preview.fen === variation.board.displayedFen ? preview.uci : null;

  // Lance do resumo sob o mouse. Separado do candidato clicado, que volta a
  // aparecer quando o mouse sai. O ply e o do lance do resumo: ao vivo, o
  // painel congelado ainda fala do lance anterior, e a seta dele nao vale aqui.
  const [hover, setHover] = useState<MoveAtPly | null>(null);
  const hoverMove =
    branch === null && hover !== null && hover.ply === game.viewPly ? hover.uci : null;
  const arrowMove = hoverMove ?? previewMove;

  // No inicio do ramo a posicao ainda e a da partida, e o review pode ja ter
  // a analise dela.
  const trunkAnalysis =
    branch?.cursor === 0
      ? review.bestAnalyses.find((analysis) => analysis.ply === game.viewPly)
      : undefined;
  const explored = useVariationAnalysis(
    branch === null || trunkAnalysis !== undefined
      ? null
      : {
          ply: game.viewPly + branch.cursor,
          fen: variation.board.displayedFen,
          mateDelivered: variation.board.snapshot.reason === 'checkmate',
        },
  );
  const branchAnalysis = trunkAnalysis ?? explored.analysis;

  // No ramo nao ha selo: so a seta, lida da analise da posicao explorada.
  const isBranch = branch !== null;
  const overlay = useMemo(
    () =>
      boardOverlay(
        isBranch
          ? {
              reviews: [],
              analyses: branchAnalysis === undefined ? [] : [branchAnalysis],
              viewPly: branchAnalysis?.ply ?? 0,
              showBestMove,
              previewMove: arrowMove,
            }
          : {
              reviews: review.reviews,
              analyses: review.bestAnalyses,
              viewPly: game.viewPly,
              showBestMove,
              previewMove: arrowMove,
            },
      ),
    [
      isBranch,
      branchAnalysis,
      review.reviews,
      review.bestAnalyses,
      game.viewPly,
      showBestMove,
      arrowMove,
    ],
  );

  // Navegar pela partida larga o ramo; com ele aberto, as setas andam nele.
  function goToPly(ply: number): void {
    variation.exit();
    game.goToPly(ply);
  }
  const nav =
    branch === null
      ? {
          historyLength: game.history.length,
          viewPly: game.viewPly,
          first: game.first,
          prev: game.prev,
          next: game.next,
          last: game.last,
        }
      : {
          historyLength: game.viewPly + branch.moves.length,
          viewPly: game.viewPly + branch.cursor,
          first: () => {
            goToPly(0);
          },
          prev: () => {
            if (branch.cursor > 0) {
              variation.goTo(branch.cursor - 1);
            } else {
              goToPly(game.viewPly - 1);
            }
          },
          next: () => {
            variation.goTo(branch.cursor + 1);
          },
          last: () => {
            variation.goTo(branch.moves.length);
          },
        };

  // Montado aqui, e nao no bloco de navegacao: as setas tem de funcionar com
  // qualquer aba da barra lateral aberta.
  useHistoryKeys(nav);

  const remoteClock = persistence.remoteGame?.clock ?? null;
  const { displayed: clockDisplayed } = useGameClock({
    clock: remoteClock,
    serverNow: persistence.serverNow,
    onClaimTimeout: handleClockFlag,
  });

  // Tenta retomar a partida ativa uma unica vez, quando a API fica online.
  // Se a API nunca ficar online (fica offline) a retomada e abandonada e o
  // tabuleiro segue jogavel do zero (ADR-004). A decisao em si (esperar,
  // retomar ou desistir por agora) vive em `decideBoot` (`bootPersistence.ts`,
  // ADR-008) - extraida de proposito para ser testavel fora do React.
  useEffect(() => {
    const bootDecision = decideBoot(
      signedIn ? apiStatus : 'offline',
      bootHandledRef.current,
    );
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
          buildCreateGameBody(mode, nextHumanColor, level, timeControlPresetId),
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
        setTimeControlPresetId(presetIdForTimeControl(resumed.game.timeControl));
      }
      setResuming(false);
      setGeneration((value) => value + 1);
    })();
  }, [apiStatus]);

  function startNewGame(
    nextMode: GameMode,
    nextSide: HumanSide,
    nextTimeControlPresetId: TimeControlPresetId,
  ): void {
    bootHandledRef.current = true;
    userStartedRef.current = true;
    setResuming(false);
    stopSearch();
    game.reset();
    setMode(nextMode);
    setHumanSide(nextSide);
    setTimeControlPresetId(nextTimeControlPresetId);
    setTimedOutColor(null);
    const nextHumanColor = resolveHumanColor(nextSide);
    setHumanColor(nextHumanColor);
    setGeneration((value) => value + 1);
    // Preferencia gravada: o LADO escolhido ('random' incluso), nunca a cor
    // sorteada - ver doc-comment de `resolveHumanColor`. O controle de
    // tempo nao e gravado como preferencia: "sem relogio" e o default desta
    // milestone e cada partida nova escolhe de novo.
    writePreferences({ mode: nextMode, humanSide: nextSide, levelId });

    void persistenceRef.current.startGame(
      buildCreateGameBody(nextMode, nextHumanColor, level, nextTimeControlPresetId),
    );
  }

  function handleImportPgn(pgn: string): ImportPgnResult {
    const result = game.importPgn(pgn);
    if (!result.ok) {
      return result;
    }
    bootHandledRef.current = true;
    userStartedRef.current = true;
    setResuming(false);
    stopSearch();
    // Sem o hot-seat a engine responderia ao ultimo lance da partida importada.
    setMode('hotseat');
    setTimeControlPresetId('none');
    setTimedOutColor(null);
    setGeneration((value) => value + 1);
    void persistenceRef.current.importGame(pgn);
    return result;
  }

  function handleSoundEnabledChange(enabled: boolean): void {
    setSoundEnabled(enabled);
    writeSoundEnabled(enabled);
  }

  function handleModeChange(nextMode: GameMode): void {
    startNewGame(nextMode, humanSide, timeControlPresetId);
  }

  function handleSideChange(nextSide: HumanSide): void {
    startNewGame(mode, nextSide, timeControlPresetId);
  }

  function handleLevelChange(nextLevelId: string): void {
    // Mudanca de nivel no meio da partida e permitida e nao reseta nada;
    // `useEngine` observa `level` e chama `setStrength`.
    setLevelId(nextLevelId);
    writePreferences({ mode, humanSide, levelId: nextLevelId });
  }

  function handleTimeControlChange(nextTimeControlPresetId: TimeControlPresetId): void {
    // Controle de tempo so pode ser escolhido no inicio de uma partida nova
    // - trocar no meio do jogo invalidaria o relogio que o servidor ja
    // mantem, entao isto reinicia a partida como "Novo jogo" faria.
    startNewGame(mode, humanSide, nextTimeControlPresetId);
  }

  function handleNewGame(): void {
    startNewGame(mode, humanSide, timeControlPresetId);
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
    // Fim por tempo ou declarado no PGN e autoridade do servidor: mesmo que o tabuleiro local
    // nao ache a partida terminada (sem xeque-mate/afogamento), nenhum
    // lance novo e aceito depois dele.
    if (timedOutColor !== null || remotelyFinishedByTimeout || declaredResult !== null) {
      return false;
    }
    // Partida cronometrada nao joga offline nem adiantada: ver
    // `acceptsMoveNow`.
    if (!acceptsMoveNow(remoteClock !== null, persistence.status)) {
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

  // `describeTimeout` precisa de uma cor concreta. Na queda vivida nesta
  // sessao ela vem de `handleClockFlag`; ao retomar (F5) uma partida ja
  // encerrada por tempo, vem do `result` que o servidor persistiu.
  const flaggedColor =
    timedOutColor ??
    (remotelyFinishedByTimeout
      ? flaggedColorFromResult(persistence.remoteGame?.result ?? null)
      : null);

  const timeoutOutcome =
    flaggedColor !== null
      ? describeTimeout(flaggedColor)
      : remotelyFinishedByTimeout
        ? 'Tempo esgotado! Partida encerrada por tempo.'
        : null;

  // No fim de uma partida em andamento o lance e de verdade; em qualquer outra
  // posicao do review, ele abre uma linha alternativa.
  const isFinished =
    game.snapshot.isGameOver || timeoutOutcome !== null || declaredResult !== null;
  const canExplore = sideTab === 'review' && !resuming && (!game.isLive || isFinished);
  const isExploring = branch !== null || canExplore;
  const board = isExploring ? variation.board : game;
  const promotion = isExploring ? variation : game;

  const topColor: Color = game.orientation === 'white' ? 'b' : 'w';

  function playerBar(color: Color) {
    const { pgnInfo } = game;
    const isEngine = effectiveMode === 'vs-engine' && color !== humanColor;
    const name = color === 'w' ? pgnInfo.whiteName : pgnInfo.blackName;
    return (
      <PlayerBar
        color={color}
        name={name ?? (isEngine ? 'Computador' : color === 'w' ? 'Brancas' : 'Pretas')}
        elo={color === 'w' ? pgnInfo.whiteElo : pgnInfo.blackElo}
        clockMs={clockAtPly(pgnInfo.clocks, game.history, game.viewPly, color)}
        fen={board.displayedFen}
      />
    );
  }

  const moveCountHint =
    game.history.length === 0 ? null : `${String(game.history.length)} lances`;

  // A barra de vantagem le a MESMA analise do grafico do review, no ply que
  // esta na tela. Enquanto a analise daquele ply nao chega, segura a anterior
  // atenuada em vez de esvaziar — ver `evalBarReading`.
  // Ao vivo a barra nao se atenua entre um lance e a avaliacao dele: seria um
  // pisca-pisca por lance. Ela so espera, e anda quando o numero chega.
  const trunkBar = evalBarReading(review.bestAnalyses, game.viewPly);
  const evalBar =
    branch === null
      ? { ...trunkBar, isStale: trunkBar.isStale && !review.isLive }
      : branchAnalysis === undefined
        ? { cpWhitePov: trunkBar.cpWhitePov, isStale: true }
        : { cpWhitePov: branchAnalysis.cpWhitePov, isStale: false };

  // Na aba de review a barra lateral vira DUAS colunas: a de sempre, com
  // status, navegacao e lances, e uma so para o review. Sem isso o bloco de
  // review empurra a navegacao para baixo da dobra, e ou se ve uma ou o
  // tabuleiro (ADR-022).
  const hasReviewColumn = sideTab === 'review';

  return (
    <div className={hasReviewColumn ? 'game-view game-view-wide' : 'game-view'}>
      <div className="board-column">
        <EvalBar
          cpWhitePov={evalBar.cpWhitePov}
          isStale={evalBar.isStale}
          orientation={game.orientation}
        />
        <div className="board-stack">
          {playerBar(topColor)}
          <BoardPanel
            game={board}
            {...(isExploring ? {} : { canHumanMove })}
            overlay={overlay}
          />
          {playerBar(topColor === 'w' ? 'b' : 'w')}
        </div>
      </div>
      <div className="side-panel">
        <GameStatus
          snapshot={branch === null ? game.snapshot : variation.board.snapshot}
          viewPly={game.viewPly}
          historyLength={game.history.length}
          isLive={game.isLive}
          goToLive={game.last}
          canExplore={canExplore}
          onExitVariation={branch === null ? null : variation.exit}
          remoteOutcome={
            branch !== null
              ? null
              : (timeoutOutcome ??
                (declaredResult === null
                  ? null
                  : `${describeDeclaredResult(declaredResult)}.`))
          }
        />
        {engineEnabled ? (
          <EngineBanner
            status={engineStatus}
            thinking={thinking}
            errorMessage={engineError}
          />
        ) : null}

        <SideTabs
          active={sideTab}
          onSelect={(tab) => {
            variation.exit();
            setSideTab(tab);
          }}
        />

        {sideTab === 'game' ? (
          <>
            {/* Renderizado mesmo sem relogio: ver `describeMissingClock`. */}
            <SidePanelSection title="Relogio">
              {remoteClock !== null && clockDisplayed !== null ? (
                <ClockPanel
                  whiteMs={clockDisplayed.whiteMs}
                  blackMs={clockDisplayed.blackMs}
                  running={remoteClock.running}
                />
              ) : (
                <p className="panel-section-note">
                  {describeMissingClock(
                    timeControlPresetId !== 'none',
                    apiStatus === 'online',
                    signedIn,
                  )}
                </p>
              )}
            </SidePanelSection>
            <SidePanelSection title="Controles">
              <div className="game-controls">
                <GameControls
                  isLive={game.isLive}
                  historyLength={game.history.length}
                  reset={handleNewGame}
                  undo={handleUndo}
                  flip={game.flip}
                />
                <MoveNavigation
                  historyLength={game.history.length}
                  viewPly={game.viewPly}
                  first={game.first}
                  prev={game.prev}
                  next={game.next}
                  last={game.last}
                />
              </div>
            </SidePanelSection>
            <SidePanelSection title="Lances" hint={moveCountHint} defaultOpen={false}>
              <MoveList
                history={game.history}
                viewPly={game.viewPly}
                goToPly={game.goToPly}
                classifications={review.classificationByPly}
              />
            </SidePanelSection>
            <SidePanelSection title="Som" defaultOpen={false}>
              <SoundPanel
                soundEnabled={soundEnabled}
                onSoundEnabledChange={handleSoundEnabledChange}
              />
            </SidePanelSection>
            <SidePanelSection title="PGN" defaultOpen={false}>
              <PgnPanel exportPgn={game.exportPgn} importPgn={handleImportPgn} />
            </SidePanelSection>
          </>
        ) : null}

        {sideTab === 'review' ? (
          <>
            <SidePanelSection title="Navegacao">
              <MoveNavigation {...nav} />
            </SidePanelSection>
            <SidePanelSection title="Lances" hint={moveCountHint} defaultOpen={false}>
              <MoveList
                history={game.history}
                viewPly={game.viewPly}
                goToPly={goToPly}
                classifications={review.classificationByPly}
              />
            </SidePanelSection>
            {/* So na aba de review, e logo abaixo dos lances: e o resumo da
                mesma lista, e nao muda com a posicao exibida. */}
            <SidePanelSection title="Lances por categoria">
              <ClassificationBreakdown summary={review.summary} />
            </SidePanelSection>
          </>
        ) : null}

        {sideTab === 'new-game' ? (
          <>
            <SidePanelSection title="Configuracao da partida">
              <GameSetupPanel
                mode={mode}
                humanSide={humanSide}
                levelId={levelId}
                timeControlPresetId={timeControlPresetId}
                onModeChange={handleModeChange}
                onSideChange={handleSideChange}
                onLevelChange={handleLevelChange}
                onTimeControlChange={handleTimeControlChange}
              />
            </SidePanelSection>
            <SidePanelSection title="Acoes">
              <div className="game-controls">
                <GameControls
                  isLive={game.isLive}
                  historyLength={game.history.length}
                  reset={handleNewGame}
                  undo={handleUndo}
                  flip={game.flip}
                />
              </div>
            </SidePanelSection>
          </>
        ) : null}

        <footer className="api-status">
          <button type="button" className="history-link" onClick={onOpenHistory}>
            Partidas salvas
          </button>
          <button type="button" className="history-link" onClick={onOpenProfile}>
            {signedIn ? 'Perfil' : 'Entrar para salvar'}
          </button>
          <span>
            {[apiStatusText(apiStatus), persistenceStatusText(persistence.status)]
              .filter((text): text is string => text !== null)
              .join(' · ')}
          </span>
        </footer>
      </div>
      {hasReviewColumn ? (
        <div className="side-panel side-panel-review">
          <SidePanelSection title="Review da partida">
            {branch !== null ? (
              <VariationPanel
                variation={branch}
                analysis={branchAnalysis}
                failed={explored.failed}
                showBestMove={showBestMove}
                onShowBestMoveChange={setShowBestMove}
                previewMove={previewMove}
                onPreviewMoveChange={(uci) => {
                  setPreview(
                    uci === null ? null : { fen: variation.board.displayedFen, uci },
                  );
                }}
                onPlayMove={variation.playUci}
                goTo={variation.goTo}
              />
            ) : (
              <ReviewPanel
                status={review.status}
                analyses={review.analyses}
                bestAnalyses={review.bestAnalyses}
                reviews={review.reviews}
                openings={review.openings}
                summary={review.summary}
                progress={review.progress}
                errorMessage={review.errorMessage}
                historyLength={game.history.length}
                viewPly={game.viewPly}
                goToPly={goToPly}
                start={review.start}
                cancel={review.cancel}
                isLive={review.isLive}
                onLiveChange={review.setLive}
                showBestMove={showBestMove}
                onShowBestMoveChange={setShowBestMove}
                previewMove={previewMove}
                onPreviewMoveChange={(uci) => {
                  setPreview(
                    uci === null ? null : { fen: variation.board.displayedFen, uci },
                  );
                }}
                onHoverMoveChange={setHover}
                onPlayMove={variation.playUci}
              />
            )}
          </SidePanelSection>
        </div>
      ) : null}
      {promotion.pendingPromotion !== null ? (
        <PromotionDialog
          color={board.snapshot.turn}
          onSelect={promotion.confirmPromotion}
          onCancel={promotion.cancelPromotion}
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
