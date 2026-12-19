/**
 * Toca os sons do tabuleiro. Ha dois caminhos, e qual deles vale depende do
 * som:
 *
 * - `move` e `castle` tocam GRAVACAO (os mp3 em `assets/`), porque um estalo
 *   de madeira de verdade e melhor do que qualquer coisa que o sintetizador
 *   consiga montar — e sao os dois sons que mais se repetem numa partida;
 * - os demais (captura, promocao, xeque, fim de partida) continuam
 *   SINTETIZADOS via Web Audio, montados na hora a partir de um estalo de
 *   ruido filtrado e, quando o evento pede, de tons curtos por cima.
 *
 * Nada aqui roda na importacao: nem o `AudioContext`, nem os `Audio` das
 * gravacoes nascem antes do primeiro `playSound` — que acontece dentro do
 * gesto do usuario (clique/arrasto no tabuleiro), exatamente o que os
 * navegadores exigem para liberar o audio. Em ambiente sem Web Audio nem
 * `Audio` (o Node dos testes, navegador antigo) todas as funcoes viram no-op
 * silencioso em vez de lancar.
 */
import type { SoundId } from './moveSound.js';
import castleUrl from './assets/castle.mp3';
import moveUrl1 from './assets/move-1.mp3';
import moveUrl2 from './assets/move-2.mp3';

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

/**
 * As gravacoes, por som. `move` tem duas: um lance comum acontece dezenas de
 * vezes por partida e repetir a amostra exata soa mecanico, entao cada lance
 * sorteia qual das duas toca. Os outros `SoundId` nao aparecem aqui de
 * proposito — ausencia e o que manda o som para o sintetizador.
 */
const SAMPLE_URLS: Partial<Record<SoundId, readonly string[]>> = {
  move: [moveUrl1, moveUrl2],
  castle: [castleUrl],
};

/**
 * Um `HTMLAudioElement` por arquivo, criado na primeira vez que o som toca e
 * reaproveitado dali em diante — criar um elemento novo a cada lance deixaria
 * lixo para o coletor a cada clique. Rebobinar (`currentTime = 0`) corta a
 * execucao anterior da MESMA amostra, o que e o comportamento certo aqui: as
 * gravacoes duram ~0,2s e dois lances tao proximos assim nao existem.
 */
const elements = new Map<string, HTMLAudioElement>();

/** `false` quando nao havia gravacao para este som — quem chama sintetiza. */
function playSample(id: SoundId): boolean {
  const urls = SAMPLE_URLS[id];
  if (urls === undefined || typeof Audio === 'undefined') {
    return false;
  }
  const url = urls[Math.floor(Math.random() * urls.length)];
  if (url === undefined) {
    return false;
  }
  try {
    let element = elements.get(url);
    if (element === undefined) {
      element = new Audio(url);
      element.volume = 0.6;
      elements.set(url, element);
    }
    element.currentTime = 0;
    // `play()` rejeita quando a politica de autoplay ainda nao liberou o
    // audio; como todo som nasce de um gesto, isso e raro — e silencioso.
    void element.play().catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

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
      // So chega aqui sem `Audio` no ambiente (ver `playSample`); com
      // navegador de verdade, quem toca `move` e a gravacao.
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
      // Idem `move`: fallback sintetizado. Dois estalos, as duas pecas que
      // se mexem.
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
  if (playSample(id)) {
    return;
  }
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
