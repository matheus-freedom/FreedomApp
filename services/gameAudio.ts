// ============================================================
// Som da aba Games: efeitos (acerto, erro, contagem, fanfarra...).
// A trilha de fundo que tocava ao entrar foi retirada a pedido do
// Matheus (29/12/2026): incomodava. Só os efeitos continuam.
// ------------------------------------------------------------
// Nada de arquivo de música: tudo é SINTETIZADO na hora pelo próprio
// navegador (Web Audio API), no estilo dos videogames de 8 bits.
// Por que assim?
//   • Direitos autorais: os sons são nossos, gerados por código.
//   • Peso zero: não há arquivo de áudio para baixar no 4G do aluno.
//   • Controle fino: o efeito de acerto sai no milissegundo certo.
//
// Os navegadores só deixam tocar som depois que a pessoa toca na
// tela (regra contra sites que gritam sozinhos). Por isso o motor
// "destrava" no primeiro toque e, até lá, fica em silêncio.
//
// A escolha de efeitos ligados/desligados fica salva no aparelho.
// ============================================================

type Sfx =
  | 'click' | 'pop' | 'join' | 'tick' | 'tock' | 'correct' | 'wrong' | 'whoosh' | 'countdown' | 'go'
  | 'fanfare' | 'coin' | 'reveal' | 'guess' | 'close' | 'timeup' | 'start' | 'react';

const PREFS_KEY = 'freedom_games_audio_v1';
const loadPrefs = (): { sfx: boolean } => {
  try { const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); return { sfx: p.sfx !== false }; }
  catch { return { sfx: true }; }
};

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private prefs = loadPrefs();
  private listeners = new Set<() => void>();
  private unlockBound = false;

  get sfx() { return this.prefs.sfx; }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.listeners.forEach((f) => f()); }
  private save() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch { /* aba anônima */ } }

  // Prepara o motor e destrava no primeiro toque na tela.
  init() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => { this.ensure(); this.ctx?.resume().catch(() => {}); };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
  }

  private ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(ctx.destination);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.prefs.sfx ? 0.8 : 0; this.sfxBus.connect(this.master);
    // Ruído branco (base de chimbal, caixa e "whoosh").
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    return ctx;
  }

  setSfx(on: boolean) {
    this.prefs.sfx = on; this.save();
    if (this.sfxBus && this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
    this.emit();
  }
  // ── Instrumentos ───────────────────────────────────────────
  private tone(freq: number, t: number, dur: number, wave: OscillatorType, vol: number, bus: GainNode, slideTo?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = wave; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  private noiseHit(t: number, dur: number, vol: number, freq: number, type: BiquadFilterType, bus: GainNode) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + 0.02);
  }
  // ── Efeitos ────────────────────────────────────────────────
  fx(name: Sfx) {
    const ctx = this.ensure();
    if (!ctx || !this.prefs.sfx || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.005;
    const bus = this.sfxBus!;
    const seq = (notes: number[], step: number, wave: OscillatorType, vol: number, dur = step * 1.5) =>
      notes.forEach((n, i) => this.tone(midi(n), t + i * step, dur, wave, vol, bus));
    switch (name) {
      case 'click': this.tone(1200, t, 0.04, 'square', 0.05, bus); break;
      case 'pop': this.tone(600, t, 0.09, 'sine', 0.2, bus, 1200); break;
      case 'join': seq([76, 83], 0.07, 'square', 0.07); break;
      case 'react': this.tone(900, t, 0.08, 'sine', 0.12, bus, 1500); break;
      case 'tick': this.tone(1000, t, 0.03, 'square', 0.05, bus); break;
      case 'tock': this.tone(700, t, 0.06, 'square', 0.09, bus); break;
      case 'correct': seq([72, 76, 79, 84], 0.07, 'square', 0.09); this.tone(midi(88), t + 0.28, 0.35, 'triangle', 0.12, bus); break;
      case 'wrong': this.tone(220, t, 0.18, 'sawtooth', 0.09, bus, 160); this.tone(160, t + 0.18, 0.3, 'sawtooth', 0.09, bus, 90); break;
      case 'whoosh': this.noiseHit(t, 0.35, 0.18, 1200, 'bandpass', bus); break;
      case 'countdown': this.tone(midi(72), t, 0.15, 'square', 0.1, bus); break;
      case 'go': this.tone(midi(84), t, 0.35, 'square', 0.12, bus); break;
      case 'start': seq([60, 64, 67, 72, 76, 79, 84], 0.05, 'square', 0.08); break;
      case 'reveal': seq([67, 74], 0.09, 'triangle', 0.14, 0.3); break;
      case 'guess': seq([79, 84, 88, 91], 0.06, 'triangle', 0.14); break;
      case 'close': seq([70, 72], 0.08, 'sine', 0.12); break;
      case 'coin': this.tone(midi(83), t, 0.08, 'square', 0.08, bus); this.tone(midi(88), t + 0.08, 0.3, 'square', 0.08, bus); break;
      case 'timeup': this.tone(330, t, 0.5, 'sawtooth', 0.08, bus, 110); break;
      case 'fanfare':
        seq([67, 67, 67, 72], 0.12, 'square', 0.09, 0.14);
        this.tone(midi(76), t + 0.5, 0.25, 'square', 0.09, bus);
        this.tone(midi(79), t + 0.75, 0.6, 'square', 0.1, bus);
        this.tone(midi(84), t + 0.75, 0.6, 'triangle', 0.1, bus);
        break;
    }
  }
}

export const gameAudio = new GameAudio();
export type { Sfx };
