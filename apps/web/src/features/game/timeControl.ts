/** Tipos de partida: presets, tempo customizado e ritmo (puro, ADR-008). */
import type { TimeControlDto } from '../../services/api.js';

export const TIME_CONTROL_IDS = [
  'none',
  '1+0',
  '1+1',
  '2+1',
  '3+0',
  '3+2',
  '5+0',
  '5+3',
  '10+0',
  '10+5',
  '15+10',
  '30+0',
  'custom',
] as const;

export type TimeControlPresetId = (typeof TIME_CONTROL_IDS)[number];

export interface TimeControlChoice {
  timeControlPresetId: TimeControlPresetId;
  /** Texto dos campos, so usado com `custom`. */
  customMinutes: string;
  customIncrement: string;
}

export function isTimeControlPresetId(value: string): value is TimeControlPresetId {
  return (TIME_CONTROL_IDS as readonly string[]).includes(value);
}

export type Rhythm = 'Bullet' | 'Blitz' | 'Rapid';

/** Pelo tempo estimado de um lado: inicial mais 40 incrementos. */
export function rhythmOf(timeControl: TimeControlDto | null): Rhythm | null {
  if (timeControl === null) {
    return null;
  }
  const estimatedMs = timeControl.initialMs + 40 * timeControl.incrementMs;
  if (estimatedMs < 180_000) {
    return 'Bullet';
  }
  return estimatedMs < 480_000 ? 'Blitz' : 'Rapid';
}

export function describeTimeControl(timeControl: TimeControlDto | null): string {
  if (timeControl === null) {
    return 'Sem relogio';
  }
  const minutes = Math.round((timeControl.initialMs / 60_000) * 100) / 100;
  const seconds = timeControl.incrementMs / 1000;
  return `${String(rhythmOf(timeControl))} ${String(minutes)}+${String(seconds)}`;
}

function presetTimeControl(id: string): TimeControlDto {
  const [minutes, seconds] = id.split('+').map(Number);
  return { initialMs: (minutes ?? 0) * 60_000, incrementMs: (seconds ?? 0) * 1000 };
}

export function timeControlLabel(id: TimeControlPresetId): string {
  if (id === 'custom') {
    return 'Personalizado';
  }
  return describeTimeControl(id === 'none' ? null : presetTimeControl(id));
}

function parseDecimal(text: string): number {
  return text.trim() === '' ? Number.NaN : Number(text.trim().replace(',', '.'));
}

export type ResolvedTimeControl =
  { ok: true; timeControl: TimeControlDto | null } | { ok: false; error: string };

export function resolveTimeControl(choice: TimeControlChoice): ResolvedTimeControl {
  const id = choice.timeControlPresetId;
  if (id === 'none') {
    return { ok: true, timeControl: null };
  }
  if (id !== 'custom') {
    return { ok: true, timeControl: presetTimeControl(id) };
  }
  const minutes = parseDecimal(choice.customMinutes);
  const seconds = parseDecimal(choice.customIncrement);
  if (!(minutes >= 0.25 && minutes <= 180)) {
    return { ok: false, error: 'O tempo inicial vai de 0,25 a 180 minutos.' };
  }
  if (!(seconds >= 0 && seconds <= 180)) {
    return { ok: false, error: 'O incremento vai de 0 a 180 segundos.' };
  }
  return {
    ok: true,
    timeControl: {
      initialMs: Math.round(minutes * 60_000),
      incrementMs: Math.round(seconds * 1000),
    },
  };
}

/** O caminho de volta, para o painel refletir a partida retomada. */
export function choiceForTimeControl(
  timeControl: TimeControlDto | null,
): TimeControlChoice {
  const base = { customMinutes: '10', customIncrement: '0' };
  if (timeControl === null) {
    return { ...base, timeControlPresetId: 'none' };
  }
  const match = TIME_CONTROL_IDS.find((id) => {
    if (id === 'none' || id === 'custom') {
      return false;
    }
    const preset = presetTimeControl(id);
    return (
      preset.initialMs === timeControl.initialMs &&
      preset.incrementMs === timeControl.incrementMs
    );
  });
  return match !== undefined
    ? { ...base, timeControlPresetId: match }
    : {
        timeControlPresetId: 'custom',
        customMinutes: String(timeControl.initialMs / 60_000),
        customIncrement: String(timeControl.incrementMs / 1000),
      };
}
