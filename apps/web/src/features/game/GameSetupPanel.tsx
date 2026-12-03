/**
 * Selecao de modo de jogo (dois jogadores / contra o computador), lado do
 * humano, nivel de dificuldade quando o modo e contra o computador, e
 * controle de tempo da partida.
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

interface GameSetupPanelProps {
  mode: GameMode;
  humanSide: HumanSide;
  levelId: string;
  timeControlPresetId: TimeControlPresetId;
  onModeChange: (mode: GameMode) => void;
  onSideChange: (side: HumanSide) => void;
  onLevelChange: (levelId: string) => void;
  onTimeControlChange: (presetId: TimeControlPresetId) => void;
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

export function GameSetupPanel({
  mode,
  humanSide,
  levelId,
  timeControlPresetId,
  onModeChange,
  onSideChange,
  onLevelChange,
  onTimeControlChange,
}: GameSetupPanelProps) {
  return (
    <div className="game-setup">
      <label className="game-setup-field">
        <span>Modo de jogo</span>
        <select
          value={mode}
          onChange={(event) => {
            if (isGameMode(event.target.value)) {
              onModeChange(event.target.value);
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
              onTimeControlChange(event.target.value);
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
                  onSideChange(event.target.value);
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
                onLevelChange(event.target.value);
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
    </div>
  );
}
