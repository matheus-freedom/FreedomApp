// ════════════════════════════════════════════════════════════════
// SONS DA FREEDOM — efeitos do app (fora dos Games)
// ────────────────────────────────────────────────────────────────
// Acertar, errar, terminar um exercício, fechar a meta do dia,
// concluir um Step, ganhar um selo. Tudo SINTETIZADO na hora pelo
// navegador (Web Audio API): nada de arquivo para baixar, sem direito
// autoral de terceiros, e o som sai no milissegundo do clique.
//
// Três "kits" com a mesma lista de eventos. O Matheus ouviu os três na
// página "Sons da Freedom" e escolheu a MARIMBA (29/12) — é o que o app
// usa. Vidro e arcade ficam no código só para comparação futura; o app
// nunca chama setKit.
//   • marimba — madeira, quente (o escolhido);
//   • vidro   — sinos de vidro, mais "mágico";
//   • arcade  — 8 bits suave.
// O acerto sobe de tom a cada resposta certa seguida (acompanha a
// empolgação do Fred); o erro é grave e curto, sem buzina.
// Um compressor no fim evita estouro quando dois sons se encostam, e
// um pouco de reverberação (gerada por código) dá acabamento.
// ════════════════════════════════════════════════════════════════

import { todayKey } from '../dailyLimit';

export type KitSom = 'marimba' | 'vidro' | 'arcade';
export type EventoSom = 'acerto' | 'erro' | 'fim' | 'perfeito' | 'meta' | 'step' | 'selo';

const PREFS = 'freedom_sons_v1';
// Dia (mesma data da cota diária, dailyLimit.todayKey) em que o som da
// meta do dia já tocou neste aparelho. A meta é "1 exercício por dia".
const META_DIA = 'freedom_sons_meta_dia';
const lerPrefs = (): { ligado: boolean; kit: KitSom } => {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) || '{}');
    const kit: KitSom = p.kit === 'vidro' || p.kit === 'arcade' ? p.kit : 'marimba';
    return { ligado: p.ligado !== false, kit };
  } catch { return { ligado: true, kit: 'marimba' }; }
};

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
// Pentatônica maior a partir de Dó 5: soa bem em qualquer ordem.
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96];

class Sons {
  private ctx: AudioContext | null = null;
  private saida: GainNode | null = null;
  private reverb: GainNode | null = null;
  private prefs = lerPrefs();

  get ligado() { return this.prefs.ligado; }
  get kit() { return this.prefs.kit; }
  setLigado(v: boolean) { this.prefs.ligado = v; this.salvar(); }
  setKit(k: KitSom) { this.prefs.kit = k; this.salvar(); }
  private salvar() { try { localStorage.setItem(PREFS, JSON.stringify(this.prefs)); } catch { /* aba anônima */ } }

  // O navegador só libera áudio depois de um toque; chamar no clique.
  private motor(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
      comp.connect(ctx.destination);
      const saida = ctx.createGain(); saida.gain.value = 0.9; saida.connect(comp);
      // Reverberação curta: ruído que decai, usado como "sala".
      const conv = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 1.4);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      }
      conv.buffer = ir;
      const molhado = ctx.createGain(); molhado.gain.value = 0.22;
      conv.connect(molhado); molhado.connect(comp);
      this.ctx = ctx; this.saida = saida; this.reverb = ctx.createGain();
      this.reverb.gain.value = 1; this.reverb.connect(conv);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  // ── Instrumentos ─────────────────────────────────────────────
  // Uma nota com envelope; manda um pouco para a reverberação.
  private osc(f: number, t: number, dur: number, tipo: OscillatorType, vol: number, ataque = 0.004, rev = 0.6, glissTo?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = tipo; o.frequency.setValueAtTime(f, t);
    if (glissTo) o.frequency.exponentialRampToValueAtTime(glissTo, t + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.saida!);
    if (rev > 0) { const r = ctx.createGain(); r.gain.value = rev; g.connect(r); r.connect(this.reverb!); }
    o.start(t); o.stop(t + dur + 0.05);
  }
  // Marimba: fundamental + parcial ~4x que some rápido + "toque" de baqueta.
  private marimba(m: number, t: number, vol = 0.32, dur = 0.55) {
    const f = hz(m);
    this.osc(f, t, dur, 'sine', vol, 0.003, 0.5);
    this.osc(f * 3.98, t, 0.09, 'sine', vol * 0.35, 0.002, 0.2);
    this.osc(f * 2, t, dur * 0.4, 'sine', vol * 0.12, 0.003, 0.3);
  }
  // Sino de vidro: FM com razão inarmônica; o brilho cai com o tempo.
  private vidro(m: number, t: number, vol = 0.2, dur = 1.3) {
    const ctx = this.ctx!;
    const f = hz(m);
    const car = ctx.createOscillator(); const mod = ctx.createOscillator();
    const modG = ctx.createGain(); const g = ctx.createGain();
    car.frequency.value = f; mod.frequency.value = f * 3.5;
    modG.gain.setValueAtTime(f * 2.2, t); modG.gain.exponentialRampToValueAtTime(f * 0.05, t + dur * 0.7);
    mod.connect(modG); modG.connect(car.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(g); g.connect(this.saida!);
    const r = ctx.createGain(); r.gain.value = 0.8; g.connect(r); r.connect(this.reverb!);
    car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  }
  // 8 bits suave: triângulo com um fio de quadrada.
  private arcade(m: number, t: number, vol = 0.22, dur = 0.22) {
    const f = hz(m);
    this.osc(f, t, dur, 'triangle', vol, 0.003, 0.25);
    this.osc(f, t, dur * 0.6, 'square', vol * 0.18, 0.003, 0.1);
  }
  private nota(m: number, t: number, vol?: number, dur?: number) {
    if (this.prefs.kit === 'vidro') this.vidro(m, t, vol ? vol * 0.65 : undefined, dur ? dur * 2.2 : undefined);
    else if (this.prefs.kit === 'arcade') this.arcade(m, t, vol ? vol * 0.7 : undefined, dur ? dur * 0.45 : undefined);
    else this.marimba(m, t, vol, dur);
  }
  // Ruído filtrado subindo: o "vuuush" antes de uma conquista.
  private brilho(t: number, dur = 0.5, vol = 0.07) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(1, len, ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b;
    const fil = ctx.createBiquadFilter(); fil.type = 'bandpass'; fil.Q.value = 6;
    fil.frequency.setValueAtTime(800, t); fil.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fil); fil.connect(g); g.connect(this.saida!);
    const r = this.ctx!.createGain(); r.gain.value = 0.6; g.connect(r); r.connect(this.reverb!);
    s.start(t); s.stop(t + dur + 0.02);
  }
  // Acorde "almofada" que cresce devagar (meta do dia, selo).
  private acorde(ms: number[], t: number, dur = 1.4, vol = 0.06) {
    for (const m of ms) for (const det of [-6, 6]) {
      const ctx = this.ctx!;
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = this.prefs.kit === 'arcade' ? 'square' : 'triangle';
      o.frequency.value = hz(m); o.detune.value = det;
      const v = this.prefs.kit === 'arcade' ? vol * 0.35 : vol;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.saida!);
      const r = ctx.createGain(); r.gain.value = 0.7; g.connect(r); r.connect(this.reverb!);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }

  // ── Eventos ──────────────────────────────────────────────────
  /** Resposta certa. `seguidas` (1, 2, 3...) sobe o tom a cada acerto seguido. */
  acerto(seguidas = 1) {
    const ctx = this.motor(); if (!ctx || !this.prefs.ligado) return;
    const t = ctx.currentTime + 0.01;
    const i = Math.min(Math.max(0, seguidas - 1), PENTA.length - 3);
    this.nota(PENTA[i], t, 0.28, 0.4);
    this.nota(PENTA[i + 2], t + 0.085, 0.3, 0.6);
    if (seguidas >= 5) this.nota(PENTA[i + 2] + 12, t + 0.17, 0.12, 0.5);
  }
  /** Resposta errada: grave, curta e gentil. */
  erro() {
    const ctx = this.motor(); if (!ctx || !this.prefs.ligado) return;
    const t = ctx.currentTime + 0.01;
    if (this.prefs.kit === 'arcade') {
      this.osc(hz(55), t, 0.16, 'triangle', 0.22, 0.003, 0.1);
      this.osc(hz(51), t + 0.14, 0.26, 'triangle', 0.2, 0.003, 0.1);
    } else if (this.prefs.kit === 'vidro') {
      this.vidro(57, t, 0.11, 0.6); this.vidro(53, t + 0.13, 0.11, 0.8);
    } else {
      // "tum-tum" de madeira grave, descendo meio tom.
      this.marimba(52, t, 0.36, 0.3); this.marimba(51, t + 0.13, 0.34, 0.42);
    }
  }
  /** Fim de exercício, pela nota (0-100). */
  fim(pct: number) {
    if (pct >= 100) { this.perfeito(); return; }
    const ctx = this.motor(); if (!ctx || !this.prefs.ligado) return;
    const t = ctx.currentTime + 0.02;
    if (pct < 60) { this.nota(67, t, 0.26, 0.4); this.nota(72, t + 0.16, 0.28, 0.8); return; }
    [72, 76, 79, 84].forEach((m, k) => this.nota(m, t + k * 0.09, 0.26, k === 3 ? 1.0 : 0.4));
    if (pct >= 90) [96, 100].forEach((m, k) => this.nota(m, t + 0.42 + k * 0.07, 0.08, 0.6));
  }
  /** 100%: arpejo, acorde e brilho. */
  perfeito() {
    const ctx = this.motor(); if (!ctx || !this.prefs.ligado) return;
    const t = ctx.currentTime + 0.02;
    [72, 76, 79, 84, 88].forEach((m, k) => this.nota(m, t + k * 0.075, 0.26, 0.45));
    [72, 76, 79, 84].forEach((m) => this.nota(m, t + 0.48, 0.16, 1.4));
    this.acorde([60, 64, 67], t + 0.46, 1.6, 0.05);
    [96, 100, 103, 108].forEach((m, k) => this.nota(m, t + 0.62 + k * 0.06, 0.06, 0.7));
  }
  /** Meta do dia concluída. */
  meta() {
    const ctx = this.motor(); if (!ctx || !this.prefs.ligado) return;
    const t = ctx.currentTime + 0.02;
    this.brilho(t, 0.45, 0.06);
    this.acorde([65, 69, 72, 76], t + 0.35, 1.8, 0.05);
    [77, 81, 84, 89].forEach((m, k) => this.nota(m, t + 0.35 + k * 0.11, 0.24, k === 3 ? 1.2 : 0.5));
  }
  /** Step da Jornada concluído: escala subindo e acorde final. */
  step() {
    const ctx = this.motor(); if (!ctx || !this.prefs.ligado) return;
    const t = ctx.currentTime + 0.02;
    [67, 69, 72, 74, 76, 79, 81, 84].forEach((m, k) => this.nota(m, t + k * 0.055, 0.2, 0.3));
    this.acorde([60, 64, 67, 72], t + 0.46, 1.5, 0.055);
    this.nota(84, t + 0.46, 0.3, 1.2); this.nota(88, t + 0.46, 0.18, 1.2);
  }
  /** Selo conquistado: brilho e sinos caindo. */
  selo() {
    const ctx = this.motor(); if (!ctx || !this.prefs.ligado) return;
    const t = ctx.currentTime + 0.02;
    this.brilho(t, 0.6, 0.07);
    [96, 91, 93, 88, 91, 84].forEach((m, k) => this.nota(m, t + 0.35 + k * 0.07, 0.1, 0.8));
    this.acorde([67, 71, 74, 79], t + 0.4, 2.0, 0.045);
    this.nota(79, t + 0.85, 0.24, 1.4);
  }

  /** O som da meta do dia já tocou hoje neste aparelho? (só consulta) */
  metaJaTocouHoje(): boolean {
    try { return localStorage.getItem(META_DIA) === todayKey(); } catch { return true; }
  }
  /** Toca a meta do dia uma vez por dia. Marca só quando toca de verdade. */
  metaDoDia() {
    if (this.metaJaTocouHoje()) return;
    try { localStorage.setItem(META_DIA, todayKey()); } catch { /* aba anônima */ }
    this.meta();
  }

  /** Atalho por nome (usado na página de escuta). */
  tocar(e: EventoSom, n = 1) {
    if (e === 'acerto') this.acerto(n); else if (e === 'erro') this.erro(); else if (e === 'fim') this.fim(n);
    else if (e === 'perfeito') this.perfeito(); else if (e === 'meta') this.meta(); else if (e === 'step') this.step(); else this.selo();
  }
}

export const sons = new Sons();
