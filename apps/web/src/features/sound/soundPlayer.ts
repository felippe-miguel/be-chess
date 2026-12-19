/**
 * Sintetiza os sons do tabuleiro no proprio navegador, via Web Audio. Nao ha
 * nenhum arquivo de audio no repositorio: cada som e montado na hora a
 * partir de um estalo de ruido filtrado (a "madeira" da peca batendo na
 * casa) e, quando o evento pede, de tons curtos por cima.
 *
 * Nada aqui roda na importacao: o `AudioContext` so nasce no primeiro
 * `playSound`, que acontece dentro do gesto do usuario (clique/arrasto no
 * tabuleiro) — e e exatamente isso que os navegadores exigem para liberar o
 * audio. Em ambiente sem Web Audio (Node dos testes, navegador antigo) todas
 * as funcoes viram no-op silencioso em vez de lancar.
 */
import type { SoundId } from './moveSound.js';

/**
 * Fator aplicado a TODA frequencia deste modulo — o "quao grave" do timbre.
 * Existe para que afinar o conjunto inteiro seja mudar um numero, e nao
 * reescrever as seis receitas: as proporcoes entre os sons (captura mais
 * grave que lance comum, xeque mais agudo que os dois) ficam preservadas.
 *
 * 1 era a primeira versao, estridente demais. 0.55 derruba tudo quase uma
 * oitava, para um estalo de madeira em vez de um tique de plastico.
 */
const PITCH = 0.55;

let context: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function audioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const candidate =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  return candidate ?? null;
}

/** `null` quando o navegador nao tem Web Audio — quem chama nao toca nada. */
function ensureContext(): AudioContext | null {
  if (context !== null) {
    return context;
  }
  const Ctor = audioContextCtor();
  if (Ctor === null) {
    return null;
  }
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

/**
 * Ruido branco de meio segundo, gerado uma unica vez e reaproveitado por
 * todos os estalos. Cada estalo le so um trecho curto dele.
 */
function ensureNoise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer !== null) {
    return noiseBuffer;
  }
  const frames = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

interface ClickOptions {
  /** Centro do filtro passa-banda, em Hz: grave soa pesado, agudo soa seco. */
  frequency: number;
  /** Duracao do decaimento, em segundos. Estalo de peca vive em ~40-90ms. */
  duration: number;
  gain: number;
}

/** Um estalo: ruido curto por um passa-banda, com decaimento exponencial. */
function click(ctx: AudioContext, at: number, options: ClickOptions): void {
  const source = ctx.createBufferSource();
  source.buffer = ensureNoise(ctx);
  // Offset aleatorio no ruido para que dois lances seguidos nao soem como a
  // repeticao exata da mesma amostra.
  const offset = Math.random() * 0.4;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = options.frequency * PITCH;
  // Q baixo alarga a banda: deixa passar mais corpo em volta da frequencia
  // central, o que soa como madeira. Q alto soava como um apito curto.
  filter.Q.value = 0.8;

  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(options.gain, at);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + options.duration);

  source.connect(filter).connect(envelope).connect(ctx.destination);
  source.start(at, offset, options.duration);
  source.stop(at + options.duration);
}

/** Um tom curto de onda triangular — usado so pelos eventos "com aviso". */
function tone(
  ctx: AudioContext,
  at: number,
  frequency: number,
  duration: number,
  gain: number,
): void {
  const oscillator = ctx.createOscillator();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency * PITCH;

  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);

  oscillator.connect(envelope).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + duration);
}

/** Receita de cada som, em termos de estalos e tons. */
function render(ctx: AudioContext, id: SoundId, at: number): void {
  switch (id) {
    case 'move':
      click(ctx, at, { frequency: 700, duration: 0.08, gain: 0.5 });
      // O "corpo" grave, abaixo do estalo: e ele que da a sensacao de peso da
      // peca batendo na casa.
      click(ctx, at, { frequency: 170, duration: 0.07, gain: 0.45 });
      return;
    case 'capture':
      // Mais grave, mais longo e um pouco mais forte: a peca "racha" em vez
      // de so encostar.
      click(ctx, at, { frequency: 380, duration: 0.13, gain: 0.65 });
      click(ctx, at, { frequency: 120, duration: 0.11, gain: 0.6 });
      return;
    case 'castle':
      // Dois estalos: as duas pecas que se mexem.
      click(ctx, at, { frequency: 660, duration: 0.07, gain: 0.45 });
      click(ctx, at + 0.085, { frequency: 540, duration: 0.08, gain: 0.5 });
      return;
    case 'promote':
      click(ctx, at, { frequency: 700, duration: 0.06, gain: 0.35 });
      tone(ctx, at + 0.01, 392, 0.12, 0.14);
      tone(ctx, at + 0.1, 523, 0.2, 0.14);
      return;
    case 'check':
      click(ctx, at, { frequency: 700, duration: 0.07, gain: 0.4 });
      tone(ctx, at + 0.02, 587, 0.11, 0.16);
      tone(ctx, at + 0.12, 440, 0.18, 0.14);
      return;
    case 'game-end':
      // Duas notas descendo, mais longas: nada mais vai acontecer.
      tone(ctx, at, 392, 0.26, 0.16);
      tone(ctx, at + 0.2, 262, 0.5, 0.16);
      return;
    default: {
      const exhaustiveCheck: never = id;
      return exhaustiveCheck;
    }
  }
}

/**
 * Toca um som. Nunca lanca: sem Web Audio, com o contexto suspenso por
 * politica de autoplay ou com o navegador recusando o no, o lance segue
 * normalmente — audio e enfeite, nao parte das regras.
 */
export function playSound(id: SoundId): void {
  const ctx = ensureContext();
  if (ctx === null) {
    return;
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
  try {
    render(ctx, id, ctx.currentTime + 0.01);
  } catch {
    // Ignorado de proposito (ver doc-comment).
  }
}
