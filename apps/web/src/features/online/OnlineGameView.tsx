/**
 * Tela de uma partida online: convite, jogo ao vivo e fim com revanche. Sem
 * engine, review ou desfazer; a analise abre a partida no `GameView`.
 */
import { useEffect, useRef, useState } from 'react';

import type { Color, Square } from '@bechess/chess-core';

import { ApiError, type ApiClient } from '../../services/api.js';
import { readSoundEnabled, writeSoundEnabled } from '../../services/soundPreference.js';
import { BoardPanel } from '../game/BoardPanel.js';
import { describeEnd } from '../game/gameResult.js';
import { GameStatus } from '../game/GameStatus.js';
import { clockAtPly } from '../game/material.js';
import { MoveList } from '../game/MoveList.js';
import { MoveNavigation } from '../game/MoveNavigation.js';
import { PlayerBar } from '../game/PlayerBar.js';
import { premoveStep, premoveUci, type Premove } from '../game/premove.js';
import { PromotionDialog } from '../game/PromotionDialog.js';
import { ResignButton } from '../game/ResignButton.js';
import { routeToHash } from '../navigation/route.js';
import { describeTimeControl } from '../game/timeControl.js';
import { useChessGame } from '../game/useChessGame.js';
import { useGameClock } from '../game/useGameClock.js';
import { useHistoryKeys } from '../game/useHistoryKeys.js';
import { BoardTools } from '../layout/BoardTools.js';
import { useMoveSounds } from '../sound/useMoveSounds.js';
import {
  boardUcis,
  canClaimAbandonment,
  inviteUrl,
  opponentName,
  rematchState,
  sameUcis,
  type OnlineState,
  type RematchState,
} from './onlineSync.js';
import { TurnAlertButton } from './TurnAlertButton.js';
import { useGameEvents } from './useGameEvents.js';
import { useOnlineGame } from './useOnlineGame.js';
import { useTurnAlert } from './useTurnAlert.js';

export interface OnlineGameViewProps {
  client: ApiClient;
  gameId: string;
  accountId: string;
  /** Abre no `GameView`, para analisar. */
  onOpenGame(id: string): void;
  onOpenOnline(id: string): void;
}

export function OnlineGameView({
  client,
  gameId,
  accountId,
  onOpenGame,
  onOpenOnline,
}: OnlineGameViewProps) {
  const online = useOnlineGame(client, gameId);
  const { state, stateRef } = online;
  const game = useChessGame();
  const [soundEnabled, setSoundEnabled] = useState(() => readSoundEnabled());
  const [premove, setPremove] = useState<Premove | null>(null);
  const turnAlert = useTurnAlert(state);

  useMoveSounds({
    history: game.history,
    viewPly: game.viewPly,
    isGameOver: game.snapshot.isGameOver,
    enabled: soundEnabled,
  });
  useHistoryKeys(game);

  function localUcis(): string[] {
    return game.history.map((move) => move.uci);
  }

  function loadBoard(current: OnlineState): void {
    game.loadHistory(current.game.initialFen, boardUcis(current));
  }

  // Lance feito no tabuleiro: envia. Vem antes do efeito abaixo de proposito,
  // para o lance ja estar em voo quando ele comparar.
  useEffect(() => {
    const current = stateRef.current;
    if (current === null) {
      return;
    }
    const local = localUcis();
    const expected = boardUcis(current);
    if (sameUcis(local, expected)) {
      return;
    }
    const uci = local.at(-1);
    const myTurn =
      current.game.playerColor === (expected.length % 2 === 0 ? 'w' : 'b') &&
      current.game.status === 'in_progress' &&
      current.pending === null;
    if (uci !== undefined && myTurn && sameUcis(local.slice(0, -1), expected)) {
      online.sendMove(uci);
    } else {
      loadBoard(current);
    }
  }, [game.history]);

  // O servidor mudou (ou o envio falhou): o tabuleiro acompanha.
  useEffect(() => {
    const current = stateRef.current;
    if (
      current !== null &&
      (game.initialFen !== current.game.initialFen ||
        !sameUcis(localUcis(), boardUcis(current)))
    ) {
      loadBoard(current);
    }
  }, [state]);

  // Pre-move: dispara quando o adversario jogou e a vez virou minha. So age
  // com o tabuleiro ja sincronizado com o servidor (os dois efeitos acima ja
  // rodaram) para nao disparar sobre uma posicao que ainda vai mudar.
  useEffect(() => {
    if (premove === null) {
      return;
    }
    const current = stateRef.current;
    if (current === null || !sameUcis(localUcis(), boardUcis(current))) {
      return;
    }
    const step = premoveStep(premove, game.history.length);
    if (step === 'wait') {
      return;
    }
    if (step === 'discard' || current.game.status !== 'in_progress') {
      setPremove(null);
      return;
    }
    // step === 'play'
    setPremove(null);
    if (current.pending === null) {
      const uci = premoveUci(game.displayedFen, premove);
      if (uci !== null) {
        // O efeito que ja existe (acima) envia esse lance ao servidor.
        game.applyUci(uci);
      }
    }
  }, [game.history, state]);

  const myColor = state?.game.playerColor ?? null;
  useEffect(() => {
    if (myColor !== null) {
      game.setOrientation(myColor === 'w' ? 'white' : 'black');
    }
  }, [myColor]);

  // Partida que nao e online, ou de outros: vai para a tela de sempre.
  const isOtherKind =
    state !== null &&
    (state.game.opponentType !== 'online' || state.game.viewerRole === 'spectator');
  useEffect(() => {
    if (isOtherKind) {
      onOpenGame(gameId);
    }
  }, [isOtherKind]);

  const { displayed: liveClock } = useGameClock({
    clock: state?.game.clock ?? null,
    serverNow: state?.serverNow ?? null,
    onClaimTimeout: online.claimTimeout,
  });

  // Revanche. `requestedId` cobre o intervalo ate o evento trazer o campo.
  const [requestedId, setRequestedId] = useState<string | null>(null);
  const [rematch, setRematch] = useState<RematchState | null>(null);
  const rematchId = state?.game.rematchGameId ?? requestedId;
  useEffect(() => {
    if (rematchId === null) {
      return;
    }
    let active = true;
    client.findGame(rematchId).then(
      (found) => {
        if (active) {
          setRematch(rematchState(found?.game ?? null, accountId));
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [rematchId, state?.serverNow]);

  // Quem pediu escuta a partida nova para saber do aceite.
  useGameEvents(rematch === 'requested-by-me' ? rematchId : null, {
    onSnapshot: (snapshot) => {
      if (snapshot.game.status === 'in_progress') {
        setRematch('started');
      }
    },
  });

  useEffect(() => {
    if (rematch === 'started' && rematchId !== null) {
      onOpenOnline(rematchId);
    }
  }, [rematch, rematchId]);

  const [rematchBusy, setRematchBusy] = useState(false);
  const [rematchError, setRematchError] = useState<string | null>(null);
  function askRematch(): void {
    setRematchBusy(true);
    setRematchError(null);
    client
      .rematch(gameId)
      .then(
        (next) => {
          if (next.game.status === 'in_progress') {
            onOpenOnline(next.game.id);
          } else {
            setRequestedId(next.game.id);
            setRematch('requested-by-me');
          }
        },
        (failure: unknown) => {
          setRematchError(
            failure instanceof ApiError ? failure.message : 'Não foi possível pedir.',
          );
        },
      )
      .finally(() => {
        setRematchBusy(false);
      });
  }

  if (online.notFound || state === null) {
    return (
      <div className="history-view">
        <p className="history-empty">
          {online.notFound
            ? 'Partida não encontrada.'
            : (online.error ?? 'Carregando...')}
        </p>
      </div>
    );
  }

  const remote = state.game;
  const { status } = remote;
  const inProgress = status === 'in_progress';
  const opponent = opponentName(remote) ?? 'Adversário';
  const moveCount = boardUcis(state).length;
  const turn: Color = moveCount % 2 === 0 ? 'w' : 'b';
  const opponentAway =
    inProgress &&
    online.connection === 'open' &&
    online.presence !== null &&
    !online.presence[myColor === 'w' ? 'black' : 'white'];

  function canHumanMove(color: Color): boolean {
    return inProgress && state?.pending === null && color === myColor;
  }

  // Pre-move: so enquanto e a vez do adversario (meu lance pending ja conta,
  // `turn` ja reflete isso) e o tabuleiro ao vivo, sem fim de jogo.
  const premoveProp =
    inProgress &&
    myColor !== null &&
    turn !== myColor &&
    game.isLive &&
    !game.snapshot.isGameOver
      ? {
          color: myColor,
          current: premove === null ? null : { from: premove.from, to: premove.to },
          onSet(from: Square, to: Square) {
            setPremove({ from, to, ply: game.history.length });
          },
          onClear() {
            setPremove(null);
          },
        }
      : undefined;

  function outcome(): string | null {
    if (status === 'waiting') {
      return 'Aguardando adversário';
    }
    if (status === 'abandoned') {
      return 'Partida cancelada.';
    }
    if (status !== 'finished') {
      return null;
    }
    const yours =
      remote.result === '1/2-1/2' || myColor === null
        ? ''
        : (remote.result === '1-0') === (myColor === 'w')
          ? 'Você venceu! '
          : 'Você perdeu. ';
    return `${yours}${describeEnd(remote.result, remote.resultReason)}`;
  }

  const atLastPly = game.viewPly === game.history.length;
  const moveClocks = state.moves.map((move) => move.clockRemainingMs);

  function playerBar(color: Color) {
    const player = color === 'w' ? remote.whitePlayer : remote.blackPlayer;
    const clockMs =
      liveClock === null
        ? null
        : atLastPly
          ? color === 'w'
            ? liveClock.whiteMs
            : liveClock.blackMs
          : (clockAtPly(moveClocks, game.history, game.viewPly, color) ??
            remote.timeControl?.initialMs ??
            null);
    return (
      <PlayerBar
        color={color}
        avatarUrl={player?.avatarUrl}
        name={player?.name ?? 'Aguardando...'}
        href={player ? routeToHash({ name: 'player', id: player.id }) : undefined}
        elo={null}
        clockMs={clockMs}
        isRunning={atLastPly && remote.clock?.running === color}
        fen={game.displayedFen}
      />
    );
  }

  const topColor: Color = game.orientation === 'white' ? 'b' : 'w';

  return (
    <div className="game-view game-view-no-eval">
      <div className="board-column">
        <div className="board-stack">
          {playerBar(topColor)}
          <BoardPanel
            game={game}
            canHumanMove={canHumanMove}
            {...(premoveProp === undefined ? {} : { premove: premoveProp })}
          />
          {playerBar(topColor === 'w' ? 'b' : 'w')}
        </div>
        <BoardTools
          onFlip={game.flip}
          soundEnabled={soundEnabled}
          onSoundEnabledChange={(enabled) => {
            setSoundEnabled(enabled);
            writeSoundEnabled(enabled);
          }}
        />
      </div>
      <div className="side-panel">
        <GameStatus
          snapshot={game.snapshot}
          remoteOutcome={outcome()}
          move={
            inProgress && turn === myColor && game.isLive
              ? { title: 'Sua vez', hint: 'Jogue seu lance.' }
              : null
          }
          mascot={inProgress && turn !== myColor ? 'thinking' : 'calm'}
        />

        {online.connection === 'reconnecting' ? (
          <p className="engine-banner">Reconectando...</p>
        ) : null}
        {opponentAway ? (
          <p className="engine-banner">{opponent} está desconectado.</p>
        ) : null}
        {online.error !== null ? (
          <p className="engine-banner engine-banner-error">{online.error}</p>
        ) : null}

        {status === 'waiting' ? (
          <WaitingCard
            code={remote.inviteCode}
            color={myColor}
            timeControl={describeTimeControl(remote.timeControl)}
            busy={online.busy}
            onCancel={() => {
              online.run(() => client.abort(gameId));
            }}
          />
        ) : null}

        {inProgress && remote.drawOfferedBy !== null ? (
          remote.drawOfferedBy === myColor ? (
            <p className="engine-banner">Empate oferecido. Aguardando resposta.</p>
          ) : (
            <div className="online-card">
              <p>{opponent} oferece empate.</p>
              <div className="history-actions">
                <button
                  type="button"
                  disabled={online.busy}
                  onClick={() => {
                    online.run(() => client.draw(gameId, 'accept'));
                  }}
                >
                  Aceitar
                </button>
                <button
                  type="button"
                  disabled={online.busy}
                  onClick={() => {
                    online.run(() => client.draw(gameId, 'decline'));
                  }}
                >
                  Recusar
                </button>
              </div>
            </div>
          )
        ) : null}

        <MoveList history={game.history} viewPly={game.viewPly} goToPly={game.goToPly} />
        <MoveNavigation
          historyLength={game.history.length}
          viewPly={game.viewPly}
          first={game.first}
          prev={game.prev}
          next={game.next}
          last={game.last}
        />
        {inProgress ? (
          <div className="game-actions">
            {remote.drawOfferedBy === null ? (
              <button
                type="button"
                disabled={online.busy}
                onClick={() => {
                  online.run(() => client.draw(gameId, 'offer'));
                }}
              >
                Oferecer empate
              </button>
            ) : null}
            {moveCount < 2 ? (
              <button
                type="button"
                disabled={online.busy}
                onClick={() => {
                  online.run(() => client.abort(gameId));
                }}
              >
                Abortar
              </button>
            ) : null}
            <ResignButton
              onResign={() => {
                online.run(() => client.resign(gameId));
              }}
            />
            {canClaimAbandonment(remote, turn, state.serverNow) ? (
              <button
                type="button"
                disabled={online.busy}
                onClick={() => {
                  online.run(() => client.claimAbandonment(gameId));
                }}
              >
                Reivindicar abandono
              </button>
            ) : null}
          </div>
        ) : null}

        {status === 'finished' ? (
          <div className="online-card">
            {rematch === 'requested-by-them' ? <p>{opponent} quer revanche.</p> : null}
            {rematch === 'requested-by-me' ? (
              <p>Revanche pedida. Aguardando {opponent}.</p>
            ) : null}
            {rematchError !== null ? (
              <p className="history-row-error">{rematchError}</p>
            ) : null}
            <div className="history-actions">
              {rematch === null || rematch === 'requested-by-them' ? (
                <button type="button" disabled={rematchBusy} onClick={askRematch}>
                  {rematch === null ? 'Revanche' : 'Aceitar revanche'}
                </button>
              ) : null}
              {rematch === 'over' && rematchId !== null ? (
                <button
                  type="button"
                  onClick={() => {
                    onOpenOnline(rematchId);
                  }}
                >
                  Ver a revanche
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  onOpenGame(gameId);
                }}
              >
                Analisar
              </button>
            </div>
          </div>
        ) : null}

        {inProgress || status === 'waiting' ? (
          <TurnAlertButton status={turnAlert.status} onToggle={turnAlert.toggle} />
        ) : null}

        <footer className="api-status">
          <span>{describeTimeControl(remote.timeControl)}</span>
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

interface WaitingCardProps {
  code: string | null;
  color: Color | null;
  timeControl: string;
  busy: boolean;
  onCancel(): void;
}

function WaitingCard({ code, color, timeControl, busy, onCancel }: WaitingCardProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const url = code === null ? null : inviteUrl(window.location.origin, code);

  function copy(): void {
    // Sem HTTPS nao ha `clipboard`: o link fica selecionado para copiar a mao.
    inputRef.current?.select();
    if (url === null || navigator.clipboard === undefined) {
      setCopied('Copie o link selecionado.');
      return;
    }
    navigator.clipboard.writeText(url).then(
      () => setCopied('Copiado!'),
      () => setCopied('Copie o link selecionado.'),
    );
  }

  return (
    <div className="online-card">
      <p>
        Você joga de {color === 'b' ? 'pretas' : 'brancas'} · {timeControl}
      </p>
      {url === null ? (
        <p>Revanche pedida. Aguardando o adversário aceitar.</p>
      ) : (
        <>
          <label className="online-invite">
            <span>Envie este link para quem vai jogar</span>
            <input ref={inputRef} readOnly value={url} />
          </label>
          {copied !== null ? <p className="pgn-feedback">{copied}</p> : null}
        </>
      )}
      <div className="history-actions">
        {url === null ? null : (
          <button type="button" onClick={copy}>
            Copiar link
          </button>
        )}
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancelar convite
        </button>
      </div>
    </div>
  );
}
