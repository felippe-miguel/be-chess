/**
 * Configuracao da proxima partida. Nada aqui mexe na partida em andamento:
 * so o botao "Comecar partida" a substitui.
 */
import { STRENGTH_LEVELS } from '@chesslab/chess-engine';

import type { TimeControlDto } from '../../services/api.js';
import type { GameMode, HumanSide } from './gameMode.js';

/** Id de preset de controle de tempo - "none" e o default (sem relogio). */
export type TimeControlPresetId = 'none' | 'bullet' | 'blitz' | 'rapid';

/**
 * Presets oferecidos nesta milestone: bullet 1+0, blitz 3+2, rapida 10+0, e
 * "sem relogio" (default). Nao ha tempo customizado.
 */
export const TIME_CONTROL_PRESETS: Record<
  TimeControlPresetId,
  { label: string; timeControl: TimeControlDto | null }
> = {
  none: { label: 'Sem relogio', timeControl: null },
  bullet: { label: 'Bullet 1+0', timeControl: { initialMs: 60_000, incrementMs: 0 } },
  blitz: { label: 'Blitz 3+2', timeControl: { initialMs: 180_000, incrementMs: 2_000 } },
  rapid: { label: 'Rapida 10+0', timeControl: { initialMs: 600_000, incrementMs: 0 } },
};

export interface GameSetup {
  mode: GameMode;
  humanSide: HumanSide;
  levelId: string;
  timeControlPresetId: TimeControlPresetId;
  liveReview: boolean;
  allowUndo: boolean;
}

interface GameSetupPanelProps {
  value: GameSetup;
  onChange: (value: GameSetup) => void;
  onStart: () => void;
}

function isGameMode(value: string): value is GameMode {
  return value === 'hotseat' || value === 'vs-engine';
}

function isHumanSide(value: string): value is HumanSide {
  return value === 'white' || value === 'black' || value === 'random';
}

function isTimeControlPresetId(value: string): value is TimeControlPresetId {
  return value === 'none' || value === 'bullet' || value === 'blitz' || value === 'rapid';
}

export function GameSetupPanel({ value, onChange, onStart }: GameSetupPanelProps) {
  const { mode, humanSide, levelId, timeControlPresetId } = value;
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
            if (isGameMode(event.target.value)) {
              set({ mode: event.target.value });
            }
          }}
        >
          <option value="hotseat">Dois jogadores</option>
          <option value="vs-engine">Contra o computador</option>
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
          {Object.entries(TIME_CONTROL_PRESETS).map(([id, preset]) => (
            <option key={id} value={id}>
              {preset.label}
            </option>
          ))}
        </select>
      </label>

      {mode === 'vs-engine' ? (
        <>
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
        </>
      ) : null}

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

      <button type="button" className="game-setup-start" onClick={onStart}>
        Comecar partida
      </button>
    </div>
  );
}
