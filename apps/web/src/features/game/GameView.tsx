/**
 * Composicao da tela unica do jogo: tabuleiro a esquerda, painel lateral a
 * direita. Em telas estreitas as colunas colapsam via CSS (ver `styles/legacy.css`).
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

import { chessRules } from '@bechess/chess-core';
import type { Color, Fen, San, Uci } from '@bechess/chess-core';
import { findLevel, STRENGTH_LEVELS } from '@bechess/chess-engine';
import type { StrengthLevel } from '@bechess/chess-engine';

import {
  ApiError,
  type ApiClient,
  type CreateGameBody,
  type TimeControlDto,
} from '../../services/api.js';
import {
  readGameRules,
  readPreferences,
  writeGameRules,
  writePreferences,
  type GameRules,
} from '../../services/preferences.js';
import { readSoundEnabled, writeSoundEnabled } from '../../services/soundPreference.js';
import { useEngine } from '../engine/useEngine.js';
import { useEngineOpponent } from '../engine/useEngineOpponent.js';
import { BoardPanel } from './BoardPanel.js';
import type { ApiStatus } from './bootPersistence.js';
import { decideBoot } from './bootPersistence.js';
import { acceptsMoveNow, describeMissingClock } from './clockDisplay.js';
import { MoveNavigation } from './MoveNavigation.js';
import { useHistoryKeys } from './useHistoryKeys.js';
import { GameSetupPanel } from './GameSetupPanel.js';
import type { GameSetup } from './GameSetupPanel.js';
import { describeEnd, endedOffBoard } from './gameResult.js';
import { choiceForTimeControl, resolveTimeControl } from './timeControl.js';
import { opensInOnlineView } from '../online/onlineSync.js';
import { routeToHash } from '../navigation/route.js';
import { describeGameSpeed, playedAt } from '../history/gameOrigin.js';
import { formatPlayedOn } from '../history/historyRows.js';
import { describeOutcome } from './moveResolution.js';
import { watchOrientation } from './watch.js';
import { GameStatus } from './GameStatus.js';
import type { GameMode, HumanSide } from './gameMode.js';
import { isHumanColor, resolveHumanColor } from './gameMode.js';
import type { PersistenceStatus } from './useGamePersistence.js';
import { useGamePersistence } from './useGamePersistence.js';
import { useGameClock } from './useGameClock.js';
import { PlayerBar } from './PlayerBar.js';
import { clockAtPly } from './material.js';
import { boardOverlay } from '../review/boardOverlay.js';
import { EvalBar } from '../review/EvalBar.js';
import { labelsByPly } from '../review/mentor.js';
import type { ClassificationMode } from '../review/moveLabel.js';
import {
  ReviewPanel,
  type HighlightAtPly,
  type MoveAtPly,
} from '../review/ReviewPanel.js';
import { evalBarReading } from '../review/reviewModel.js';
import { useGameReview } from '../review/useGameReview.js';
import { AnalysisSource } from '../review/AnalysisSource.js';
import { useSavedAnalysis } from '../review/useSavedAnalysis.js';
import { useVariation } from '../review/useVariation.js';
import { useVariationAnalysis } from '../review/useVariationAnalysis.js';
import { VariationPanel } from '../review/VariationPanel.js';
import { MoveList } from './MoveList.js';
import { PgnPanel } from './PgnPanel.js';
import { PromotionDialog } from './PromotionDialog.js';
import { ResignButton } from './ResignButton.js';
import { useChessGame, type ImportPgnResult } from './useChessGame.js';
import { soundForMove } from '../sound/moveSound.js';
import { playSound } from '../sound/soundPlayer.js';
import { useMoveSounds } from '../sound/useMoveSounds.js';
import { SidePanelSection } from '../layout/SidePanelSection.js';
import { Icon } from '../ui/Icon.js';
import { SideTabs } from '../layout/SideTabs.js';
import { BoardTools } from '../layout/BoardTools.js';
import { DEFAULT_SIDE_TAB, visibleSideTabs } from '../layout/sideTabsModel.js';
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
  label: 'Padrão',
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
  timeControl: TimeControlDto | null,
): CreateGameBody {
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

export interface GameViewProps {
  client: ApiClient;
  onSignIn(): void;
  /** Partida de outros, so leitura; `from` e o perfil de onde se veio. */
  watch?: { id: string; from: string | null };
  /** Sem conta se joga, mas nada vai para o servidor (ADR-039). */
  signedIn: boolean;
  accountId: string | null;
  /** Modo em que a analise abre, da conta ou deste navegador. */
  defaultMode: ClassificationMode;
  onOpenOnline(id: string): void;
  /** Abre em "Novo jogo"; `invite` ja escolhe convidar. */
  setupFirst?: { invite: boolean };
  /** A partida salva que esta no tabuleiro: retomada, criada ou importada. */
  onGameOpened(id: string): void;
}

export function GameView({
  client,
  onSignIn,
  watch,
  signedIn,
  accountId,
  defaultMode,
  onOpenOnline,
  setupFirst,
  onGameOpened,
}: GameViewProps) {
  const watching = watch !== undefined;
  const [watchError, setWatchError] = useState<string | null>(null);
  const game = useChessGame();
  const apiStatus = useApiHealth();

  // Som das pecas: preferencia do usuario, lida uma vez do storage e valida
  // para qualquer partida (ver `soundPreference.ts`).
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readSoundEnabled());

  // Aba aberta da barra lateral. Trocar de aba nao mexe em nada do jogo —
  // e so qual grupo de blocos esta na tela.
  const [sideTab, setSideTab] = useState<SideTabId>(
    setupFirst === undefined ? DEFAULT_SIDE_TAB : 'new-game',
  );

  // Preferencias gravadas (modo/lado/nivel da ultima partida) sao o estado
  // *inicial* destes tres estados — lidas uma unica vez, na primeira
  // renderizacao, via `useRef`. Se a retomada de uma partida ativa
  // acontecer (ver efeito de boot abaixo), ela sobrescreve estes valores;
  // a inicializacao por preferencia nunca roda de novo depois disso.
  const preferencesRef = useRef(readPreferences());
  const initialPreferences = preferencesRef.current;

  const [mode, setMode] = useState<GameMode>(
    watching ? 'hotseat' : (initialPreferences?.mode ?? 'hotseat'),
  );
  const [humanSide, setHumanSide] = useState<HumanSide>(
    initialPreferences?.humanSide ?? 'white',
  );
  const [humanColor, setHumanColor] = useState<Color>('w');
  const [levelId, setLevelId] = useState<string>(
    initialPreferences?.levelId ?? DEFAULT_LEVEL_ID,
  );
  // Regras da partida em andamento; `setup` e o rascunho da proxima (ADR-047).
  const [rules, setRules] = useState<GameRules>(() => readGameRules());
  const [setup, setSetup] = useState<GameSetup>(() => ({
    mode: setupFirst?.invite ? 'online' : (initialPreferences?.mode ?? 'hotseat'),
    humanSide: initialPreferences?.humanSide ?? 'white',
    levelId: initialPreferences?.levelId ?? DEFAULT_LEVEL_ID,
    ...choiceForTimeControl(null),
    liveReview: initialPreferences?.liveReview ?? false,
    allowUndo: initialPreferences?.allowUndo ?? true,
  }));
  // "Sem relogio" e o default desta milestone - nao ha preferencia gravada
  // para controle de tempo (ver `GameSetupPanel.tsx`).
  const [wantsClock, setWantsClock] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  // Desistencia vivida nesta sessao; depois do F5 ela volta do servidor, e sem
  // partida salva so existe aqui.
  const [resignedColor, setResignedColor] = useState<Color | null>(null);
  // Incrementado em toda operacao que invalida uma busca em andamento, para
  // que o resultado de uma busca superada nunca seja aplicado por engano
  // (ver comentario em `useEngineOpponent`).
  const [generation, setGeneration] = useState(0);
  // Verdadeiro enquanto a tentativa de retomar a partida ativa esta em
  // curso: nesse intervalo a engine nao pode pensar nem aplicar lance,
  // porque o tabuleiro ainda pode estar na posicao anterior (hot-seat
  // default) e nao na posicao retomada.
  const [resuming, setResuming] = useState(!watching);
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

  useEffect(() => {
    if (persistence.gameId !== null) {
      onGameOpened(persistence.gameId);
    }
  }, [persistence.gameId]);

  // Fim que so o servidor conhece: tempo, desistencia, acordo, abandono ou o
  // resultado declarado num PGN importado. A posicao ainda tem lances, mas a
  // partida ja tem resultado.
  const { remoteGame } = persistence;
  const serverEnded = endedOffBoard(remoteGame);
  // Partida online so chega aqui encerrada, para analise.
  const isOnline = remoteGame?.opponentType === 'online';

  // Se a engine falhou ao carregar, a interacao se comporta como hot-seat
  // (tabuleiro nao trava).
  const effectiveMode: GameMode = engineStatus === 'failed' ? 'hotseat' : mode;

  // Enquanto a retomada esta em curso, a engine fica desligada (modo
  // hot-seat efetivo) para nao pensar nem jogar sobre uma posicao que ainda
  // vai ser substituida por `loadHistory`.
  const engineOpponentMode: GameMode =
    resuming || resignedColor !== null || serverEnded ? 'hotseat' : effectiveMode;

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

  async function handleClockFlag(): Promise<boolean> {
    const confirmed = await persistenceRef.current.claimTimeout();
    if (confirmed) {
      stopSearchRef.current();
    }
    return confirmed;
  }

  // Review da partida (M5): roda no navegador, sob demanda, e sobrevive a
  // lances novos — so recomeca de onde o historico divergiu.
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
  const saved = useSavedAnalysis(
    client,
    watching ? persistence.watchedId : persistence.gameId,
    accountId,
    review,
    { readOnly: watching },
  );
  const viewingOther = saved.source !== 'mine';

  // Modo desta tela: nasce do padrao do perfil, e trocar aqui nao o grava. So
  // muda rotulos, nunca roda a engine (ADR-058).
  const [classificationMode, setClassificationMode] = useState(defaultMode);
  const labels = useMemo(
    () => labelsByPly(classificationMode, review.reviews, review.analyses),
    [classificationMode, review.reviews, review.analyses],
  );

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
  // Casas da etiqueta em foco no painel; `boardOverlay` confere o ply.
  const [highlight, setHighlight] = useState<HighlightAtPly | null>(null);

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

  // No fim de uma partida em andamento o lance e de verdade; em qualquer outra
  // posicao do review, ele abre uma linha alternativa.
  const resignOutcome =
    resignedColor === null
      ? null
      : resignedColor === 'w'
        ? 'As brancas desistiram. Vitória das pretas.'
        : 'As pretas desistiram. Vitória das brancas.';
  const serverOutcome =
    serverEnded && remoteGame !== null
      ? describeEnd(remoteGame.result, remoteGame.resultReason)
      : null;
  // Fim que o tabuleiro nao mostra: nem lance novo nem desfazer.
  const offBoard = serverEnded || resignOutcome !== null;
  const isFinished = game.snapshot.isGameOver || offBoard || isOnline || watching;
  const reviewUnlocked = rules.liveReview || isFinished;
  const activeTab: SideTabId = sideTab === 'review' && !reviewUnlocked ? 'game' : sideTab;

  // A analise ao vivo da partida anterior nao pode seguir numa bloqueada.
  useEffect(() => {
    if (!reviewUnlocked && review.isLive) {
      review.setLive(false);
    }
  }, [reviewUnlocked, review.isLive]);

  // No ramo nao ha selo: so a seta, lida da analise da posicao explorada.
  const isBranch = branch !== null;
  const overlay = useMemo(
    () =>
      boardOverlay(
        !reviewUnlocked
          ? {
              reviews: [],
              analyses: [],
              viewPly: 0,
              showBestMove: false,
              previewMove: null,
            }
          : isBranch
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
                labels,
                highlight,
              },
      ),
    [
      reviewUnlocked,
      isBranch,
      branchAnalysis,
      review.reviews,
      review.bestAnalyses,
      game.viewPly,
      showBestMove,
      arrowMove,
      labels,
      highlight,
    ],
  );

  function showLine(ply: number, line: readonly San[]): void {
    const fen = ply === 0 ? game.initialFen : game.history[ply - 1]?.fenAfter;
    if (fen !== undefined) {
      variation.open(ply, fen, line);
    }
  }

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
    if (watching) {
      return;
    }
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
        applyRules(setup);
        void persistenceRef.current.startGame(
          buildCreateGameBody(mode, nextHumanColor, level, null),
        );
      } else if (opensInOnlineView(resumed.game)) {
        onOpenOnline(resumed.game.id);
        return;
      } else if (resumed.game.opponentType === 'online') {
        setMode('hotseat');
        game.setOrientation(resumed.game.playerColor === 'b' ? 'black' : 'white');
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
        setWantsClock(resumed.game.timeControl !== null);
        const { playerColor } = resumed.game;
        setSetup((current) => ({
          ...current,
          ...readGameRules(),
          // O convite pedido no endereco vence o modo da partida retomada.
          mode: current.mode === 'online' ? current.mode : resumedMode,
          humanSide:
            playerColor === null
              ? current.humanSide
              : playerColor === 'w'
                ? 'white'
                : 'black',
          levelId: findLevel(resumed.game.engine?.level ?? '')?.id ?? current.levelId,
          ...choiceForTimeControl(resumed.game.timeControl),
        }));
      }
      setResuming(false);
      setGeneration((value) => value + 1);
    })();
  }, [apiStatus]);

  useEffect(() => {
    if (watch === undefined) {
      return;
    }
    persistenceRef.current.watchGame(watch.id).then(
      (found) => {
        if (found === null) {
          setWatchError('Partida não encontrada.');
        } else {
          game.setOrientation(watchOrientation(found, watch.from));
        }
      },
      () => {
        setWatchError('Não foi possível carregar a partida.');
      },
    );
  }, []);

  function applyRules({ liveReview, allowUndo }: GameRules): void {
    const next = { liveReview, allowUndo };
    setRules(next);
    writeGameRules(next);
  }

  /** Nao mexe no tabuleiro nem na partida ativa: a local continua retomavel. */
  function createInvite(timeControl: TimeControlDto | null): void {
    setInviting(true);
    setInviteError(null);
    client
      .createGame({
        opponentType: 'online',
        playerColor: resolveHumanColor(setup.humanSide),
        engine: null,
        timeControl,
      })
      .then(
        (created) => {
          onOpenOnline(created.game.id);
        },
        (failure: unknown) => {
          setInviting(false);
          setInviteError(
            failure instanceof ApiError
              ? failure.message
              : 'Não foi possível criar o convite.',
          );
        },
      );
  }

  function startNewGame(): void {
    const resolved = resolveTimeControl(setup);
    if (!resolved.ok) {
      return;
    }
    if (setup.mode === 'online') {
      createInvite(resolved.timeControl);
      return;
    }
    if (isOnline) {
      game.setOrientation('white');
    }
    bootHandledRef.current = true;
    userStartedRef.current = true;
    setResuming(false);
    stopSearch();
    variation.exit();
    game.reset();
    setMode(setup.mode);
    setHumanSide(setup.humanSide);
    setLevelId(setup.levelId);
    setWantsClock(resolved.timeControl !== null);
    applyRules(setup);
    setResignedColor(null);
    setClassificationMode(defaultMode);
    const nextHumanColor = resolveHumanColor(setup.humanSide);
    setHumanColor(nextHumanColor);
    setGeneration((value) => value + 1);
    setSideTab('game');
    // Preferencia gravada: o LADO escolhido ('random' incluso), nunca a cor
    // sorteada - ver doc-comment de `resolveHumanColor`. O controle de
    // tempo nao e gravado como preferencia: "sem relogio" e o default desta
    // milestone e cada partida nova escolhe de novo.
    writePreferences({
      mode: setup.mode,
      humanSide: setup.humanSide,
      levelId: setup.levelId,
      liveReview: setup.liveReview,
      allowUndo: setup.allowUndo,
    });

    void persistenceRef.current.startGame(
      buildCreateGameBody(
        setup.mode,
        nextHumanColor,
        findLevel(setup.levelId) ?? level,
        resolved.timeControl,
      ),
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
    setWantsClock(false);
    // Partida importada e para estudar: review e desfazer liberados.
    applyRules({ liveReview: true, allowUndo: true });
    setResignedColor(null);
    setClassificationMode(defaultMode);
    setGeneration((value) => value + 1);
    void persistenceRef.current.importGame(pgn);
    return result;
  }

  function handleSoundEnabledChange(enabled: boolean): void {
    setSoundEnabled(enabled);
    writeSoundEnabled(enabled);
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

  function handleResign(): void {
    stopSearch();
    setResignedColor(effectiveMode === 'vs-engine' ? humanColor : game.snapshot.turn);
    setGeneration((value) => value + 1);
    persistenceRef.current.resign();
  }

  function canHumanMove(color: Color): boolean {
    if (resuming) {
      return false;
    }
    // Fim decidido no servidor vale mesmo que o tabuleiro local nao ache a
    // partida terminada: nenhum lance novo depois dele.
    if (offBoard || isOnline || watching) {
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

  const canExplore = activeTab === 'review' && !resuming && (!game.isLive || isFinished);
  const isExploring = branch !== null || canExplore;
  const board = isExploring ? variation.board : game;
  const promotion = isExploring ? variation : game;

  const topColor: Color = game.orientation === 'white' ? 'b' : 'w';

  const liveClock = remoteClock === null ? null : clockDisplayed;
  const timeControl = persistence.remoteGame?.timeControl ?? null;
  const atLastPly = game.viewPly === game.history.length;

  /** No ultimo lance o relogio vivo; antes dele, o que sobrava naquele ponto. */
  function clockMsFor(color: Color): number | null {
    if (liveClock === null) {
      return clockAtPly(game.pgnInfo.clocks, game.history, game.viewPly, color);
    }
    if (atLastPly) {
      return color === 'w' ? liveClock.whiteMs : liveClock.blackMs;
    }
    return (
      clockAtPly(persistence.moveClocks, game.history, game.viewPly, color) ??
      timeControl?.initialMs ??
      null
    );
  }

  const exportResult = serverEnded
    ? (remoteGame?.result ?? null)
    : resignedColor === null
      ? null
      : resignedColor === 'w'
        ? '0-1'
        : '1-0';
  // Memorizado porque o relogio renderiza a tela dez vezes por segundo.
  const pgnText = useMemo(() => {
    const engineSide = mode === 'vs-engine' ? (humanColor === 'w' ? 'b' : 'w') : null;
    const engineElo = level.unlimited === true ? null : level.elo;
    const createdAt = persistence.remoteGame?.createdAt;
    const { pgnInfo } = game;
    return game.exportPgn({
      date: createdAt === undefined ? new Date() : new Date(createdAt),
      white: pgnInfo.whiteName ?? (engineSide === 'w' ? 'Stockfish' : null),
      black: pgnInfo.blackName ?? (engineSide === 'b' ? 'Stockfish' : null),
      whiteElo: pgnInfo.whiteElo ?? (engineSide === 'w' ? engineElo : null),
      blackElo: pgnInfo.blackElo ?? (engineSide === 'b' ? engineElo : null),
      result: exportResult,
      timeControl,
      clocks: timeControl === null ? [] : persistence.moveClocks,
    });
  }, [
    game.history,
    game.pgnInfo,
    mode,
    humanColor,
    level,
    persistence.remoteGame,
    persistence.moveClocks,
    exportResult,
  ]);

  function playerBar(color: Color) {
    const { pgnInfo } = game;
    const isEngine = effectiveMode === 'vs-engine' && color !== humanColor;
    const name = color === 'w' ? pgnInfo.whiteName : pgnInfo.blackName;
    const player = color === 'w' ? remoteGame?.whitePlayer : remoteGame?.blackPlayer;
    return (
      <PlayerBar
        color={color}
        href={player ? routeToHash({ name: 'player', id: player.id }) : undefined}
        avatarUrl={player?.avatarUrl}
        name={name ?? (isEngine ? 'Computador' : color === 'w' ? 'Brancas' : 'Pretas')}
        elo={color === 'w' ? pgnInfo.whiteElo : pgnInfo.blackElo}
        clockMs={clockMsFor(color)}
        isRunning={atLastPly && remoteClock?.running === color}
        fen={board.displayedFen}
      />
    );
  }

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

  // A analise toma o lugar das duas colunas da direita; o tabuleiro nao muda de
  // tamanho nem de lugar (ADR-022).
  const isAnalysis = activeTab === 'review';

  // De que lado jogou quem esta vendo. Com partida no servidor, a API ja
  // responde na perspectiva do leitor; hot-seat e partida alheia nao tem lado.
  let playerColor: Color | null = null;
  if (remoteGame !== null) {
    playerColor = remoteGame.viewerRole === 'participant' ? remoteGame.playerColor : null;
  } else if (mode === 'vs-engine' && !watching) {
    playerColor = humanColor;
  }

  const humanCanMove = game.isLive && !isFinished && canHumanMove(game.snapshot.turn);
  const banners = (mascot: boolean) => (
    <>
      {!mascot &&
      branch === null &&
      (serverOutcome ?? resignOutcome ?? describeOutcome(game.snapshot)) !==
        null ? null : (
        <GameStatus
          move={
            branch === null && humanCanMove
              ? {
                  title: effectiveMode === 'vs-engine' ? 'Sua vez' : null,
                  hint: 'Jogue seu lance.',
                }
              : null
          }
          mascot={mascot ? (thinking ? 'thinking' : 'calm') : null}
          snapshot={branch === null ? game.snapshot : variation.board.snapshot}
          onExitVariation={branch === null ? null : variation.exit}
          remoteOutcome={branch !== null ? null : (serverOutcome ?? resignOutcome)}
        />
      )}
      {engineEnabled ? (
        <EngineBanner
          status={engineStatus}
          thinking={thinking}
          errorMessage={engineError}
        />
      ) : null}

      {wantsClock && remoteClock === null ? (
        <p className="engine-banner">
          {describeMissingClock(apiStatus === 'online', signedIn)}
        </p>
      ) : null}

      {watching ? (
        <p className="engine-banner">
          {watchError ?? 'Você está assistindo. A sua análise fica só nesta aba.'}
        </p>
      ) : null}
    </>
  );

  const moveList = (
    <MoveList
      history={game.history}
      viewPly={game.viewPly}
      goToPly={goToPly}
      {...(reviewUnlocked ? { classifications: labels } : {})}
    />
  );

  const footer = (
    <footer className="api-status">
      <span>
        {[apiStatusText(apiStatus), persistenceStatusText(persistence.status)]
          .filter((text): text is string => text !== null)
          .join(' · ')}
      </span>
    </footer>
  );

  function onPreviewMoveChange(uci: Uci | null): void {
    setPreview(uci === null ? null : { fen: variation.board.displayedFen, uci });
  }

  function analysisHeader() {
    return {
      onBack: () => {
        variation.exit();
        setSideTab('game');
      },
      outcome: serverOutcome ?? resignOutcome ?? describeOutcome(game.snapshot),
      details:
        remoteGame === null
          ? []
          : [describeGameSpeed(remoteGame), formatPlayedOn(playedAt(remoteGame))].filter(
              (text): text is string => Boolean(text),
            ),
      pgn: pgnText,
      shareUrl:
        remoteGame?.status === 'finished'
          ? `${window.location.origin}${window.location.pathname}${routeToHash({ name: 'watch', id: remoteGame.id, from: null })}`
          : null,
    };
  }

  return (
    <div className="game-view">
      <div className="board-column">
        <EvalBar
          cpWhitePov={reviewUnlocked ? evalBar.cpWhitePov : null}
          isStale={evalBar.isStale}
          orientation={game.orientation}
          showValue={classificationMode === 'classic'}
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
        <BoardTools
          onFlip={game.flip}
          soundEnabled={soundEnabled}
          onSoundEnabledChange={handleSoundEnabledChange}
        />
      </div>
      {isAnalysis ? (
        <div className="analysis">
          <ReviewPanel
            header={analysisHeader()}
            banners={banners(false)}
            source={<AnalysisSource saved={saved} busy={review.status === 'running'} />}
            navigation={<MoveNavigation {...nav} />}
            moveList={moveList}
            variation={
              branch === null ? null : (
                <VariationPanel
                  variation={branch}
                  analysis={branchAnalysis}
                  failed={explored.failed}
                  showBestMove={showBestMove}
                  onShowBestMoveChange={setShowBestMove}
                  previewMove={previewMove}
                  onPreviewMoveChange={onPreviewMoveChange}
                  onPlayMove={variation.playUci}
                  goTo={variation.goTo}
                  showEvaluation={classificationMode === 'classic'}
                />
              )
            }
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
            start={viewingOther ? saved.runOwn : review.start}
            cancel={review.cancel}
            isLive={review.isLive}
            onLiveChange={(live) => {
              if (live && viewingOther) {
                saved.runOwn();
              }
              review.setLive(live);
            }}
            showBestMove={showBestMove}
            onShowBestMoveChange={setShowBestMove}
            previewMove={previewMove}
            onPreviewMoveChange={onPreviewMoveChange}
            onHoverMoveChange={setHover}
            onHighlightChange={setHighlight}
            onPlayMove={variation.playUci}
            mode={classificationMode}
            onModeChange={setClassificationMode}
            labels={labels}
            playerColor={playerColor}
            onShowLine={showLine}
          />
          {footer}
        </div>
      ) : (
        <div className="side-panel">
          {banners(true)}

          <SideTabs
            tabs={visibleSideTabs(reviewUnlocked, watching)}
            active={activeTab}
            onSelect={(tab) => {
              variation.exit();
              setSideTab(tab);
            }}
          />

          {activeTab === 'game' ? (
            <>
              {moveList}
              <MoveNavigation {...nav} />
              <div className="game-actions">
                {rules.allowUndo && !isOnline && !watching ? (
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={!game.isLive || game.history.length === 0 || offBoard}
                    aria-label="Desfazer o último lance"
                  >
                    <Icon name="undo" />
                    Desfazer
                  </button>
                ) : null}
                {!isFinished && !resuming && game.history.length > 0 ? (
                  <ResignButton onResign={handleResign} />
                ) : null}
              </div>

              <SidePanelSection title="PGN" defaultOpen={false}>
                <PgnPanel
                  pgn={pgnText}
                  importPgn={watching ? undefined : handleImportPgn}
                />
              </SidePanelSection>
            </>
          ) : null}

          {activeTab === 'new-game' ? (
            <SidePanelSection title="Configuração da partida">
              <GameSetupPanel
                value={setup}
                onChange={setSetup}
                onStart={startNewGame}
                signedIn={signedIn}
                onSignIn={onSignIn}
                inviting={inviting}
                inviteError={inviteError}
              />
            </SidePanelSection>
          ) : null}

          {footer}
        </div>
      )}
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
        O computador está pensando...
      </p>
    );
  }
  return null;
}
