/**
 * Configuracao da proxima partida. Nada aqui mexe na partida em andamento:
 * so o botao "Comecar partida" a substitui.
 */
import { STRENGTH_LEVELS } from '@chesslab/chess-engine';

import type { GameMode, HumanSide } from './gameMode.js';
import {
  isTimeControlPresetId,
  resolveTimeControl,
  TIME_CONTROL_IDS,
  timeControlLabel,
  describeTimeControl,
  type TimeControlChoice,
} from './timeControl.js';

/** `online` so existe no painel: cria um convite e nao vira preferencia. */
export type SetupMode = GameMode | 'online';

export interface GameSetup extends TimeControlChoice {
  mode: SetupMode;
  humanSide: HumanSide;
  levelId: string;
  liveReview: boolean;
  allowUndo: boolean;
}

interface GameSetupPanelProps {
  value: GameSetup;
  onChange: (value: GameSetup) => void;
  onStart: () => void;
  /** Convidar exige conta. */
  signedIn: boolean;
  onSignIn: () => void;
  inviting: boolean;
  inviteError: string | null;
}

function isSetupMode(value: string): value is SetupMode {
  return value === 'hotseat' || value === 'vs-engine' || value === 'online';
}

function isHumanSide(value: string): value is HumanSide {
  return value === 'white' || value === 'black' || value === 'random';
}

export function GameSetupPanel({
  value,
  onChange,
  onStart,
  signedIn,
  onSignIn,
  inviting,
  inviteError,
}: GameSetupPanelProps) {
  const { mode, humanSide, levelId, timeControlPresetId } = value;
  const isOnline = mode === 'online';
  const resolved = resolveTimeControl(value);
  const set = (patch: Partial<GameSetup>): void => {
    onChange({ ...value, ...patch });
  };

  return (
    <div className="game-setup">
      <label className="game-setup-field">
        <span>Modo de jogo</span>
        <select
          value={mode}
          onChange={(event) => {
            if (isSetupMode(event.target.value)) {
              set({ mode: event.target.value });
            }
          }}
        >
          <option value="hotseat">Dois jogadores</option>
          <option value="vs-engine">Contra o computador</option>
          <option value="online">Convidar jogador</option>
        </select>
      </label>

      <label className="game-setup-field">
        <span>Controle de tempo</span>
        <select
          value={timeControlPresetId}
          onChange={(event) => {
            if (isTimeControlPresetId(event.target.value)) {
              set({ timeControlPresetId: event.target.value });
            }
          }}
        >
          {TIME_CONTROL_IDS.map((id) => (
            <option key={id} value={id}>
              {timeControlLabel(id)}
            </option>
          ))}
        </select>
      </label>

      {timeControlPresetId === 'custom' ? (
        <>
          <label className="game-setup-field">
            <span>Minutos (0,25 a 180)</span>
            <input
              inputMode="decimal"
              value={value.customMinutes}
              onChange={(event) => {
                set({ customMinutes: event.target.value });
              }}
            />
          </label>
          <label className="game-setup-field">
            <span>Incremento em segundos (0 a 180)</span>
            <input
              inputMode="numeric"
              value={value.customIncrement}
              onChange={(event) => {
                set({ customIncrement: event.target.value });
              }}
            />
          </label>
          <p className={resolved.ok ? 'panel-section-note' : 'history-row-error'}>
            {resolved.ok ? describeTimeControl(resolved.timeControl) : resolved.error}
          </p>
        </>
      ) : null}

      {mode !== 'hotseat' ? (
        <label className="game-setup-field">
          <span>Jogar de</span>
          <select
            value={humanSide}
            onChange={(event) => {
              if (isHumanSide(event.target.value)) {
                set({ humanSide: event.target.value });
              }
            }}
          >
            <option value="white">Brancas</option>
            <option value="black">Pretas</option>
            <option value="random">Aleatorio</option>
          </select>
        </label>
      ) : null}

      {mode === 'vs-engine' ? (
        <label className="game-setup-field">
          <span>Dificuldade</span>
          <select
            value={levelId}
            onChange={(event) => {
              set({ levelId: event.target.value });
            }}
          >
            {STRENGTH_LEVELS.map((level) => (
              <option key={level.id} value={level.id}>
                {level.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {isOnline ? null : (
        <>
          <label className="review-toggle game-setup-toggle">
            <input
              type="checkbox"
              checked={value.liveReview}
              onChange={(event) => {
                set({ liveReview: event.target.checked });
              }}
            />
            Liberar review durante a partida
          </label>
          <label className="review-toggle game-setup-toggle">
            <input
              type="checkbox"
              checked={value.allowUndo}
              onChange={(event) => {
                set({ allowUndo: event.target.checked });
              }}
            />
            Permitir desfazer
          </label>
        </>
      )}

      {isOnline && !signedIn ? (
        <>
          <p className="panel-section-note">Entre na sua conta para convidar alguem.</p>
          <button type="button" className="game-setup-start" onClick={onSignIn}>
            Entrar
          </button>
        </>
      ) : (
        <button
          type="button"
          className="game-setup-start"
          disabled={!resolved.ok || (isOnline && inviting)}
          onClick={onStart}
        >
          {isOnline ? 'Criar convite' : 'Comecar partida'}
        </button>
      )}
      {isOnline && inviteError !== null ? (
        <p className="history-row-error">{inviteError}</p>
      ) : null}
    </div>
  );
}
