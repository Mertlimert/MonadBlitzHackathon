/**
 * Synthesized sound effects: Web Audio oscillators, filtered noise and envelopes, no audio files.
 * The AudioContext starts on the first user gesture (mobile autoplay rules).
 *
 *   import { sfx } from '../game/sfx';
 *   sfx.play('hammer');        // optional 2nd arg: volume 0..1
 *   sfx.setMuted(true);        // persisted in localStorage
 */

export type SfxName = 'hit' | 'gem' | 'hammer' | 'tick' | 'success' | 'fail' | 'burn' | 'stamp' | 'click' | 'duelWin' | 'duelLose';

const MUTE_KEY = 'demirci.muted';
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private _muted = false;
  private listeners = new Set<(muted: boolean) => void>();

  constructor() {
    try {
      this._muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      /* storage blocked: default on */
    }
    if (typeof window === 'undefined') return;
    const unlock = () => {
      this.unlock();
      if (this.ctx?.state === 'running') {
        for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.removeEventListener(ev, unlock, true);
      }
    };
    for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(ev, unlock, true);
  }

  get muted(): boolean {
    return this._muted;
  }

  setMuted(m: boolean): void {
    this._muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02);
    for (const l of this.listeners) l(m);
  }

  toggle(): boolean {
    this.setMuted(!this._muted);
    return this._muted;
  }

  /** Called with the new state whenever mute changes (for a toggle button's icon). */
  onMuteChange(fn: (muted: boolean) => void): void {
    this.listeners.add(fn);
  }

  /** Must run inside a user gesture at least once. Safe to call repeatedly. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        const ctx = new AC({ latencyHint: 'interactive' });
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 10;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.15;
        comp.connect(ctx.destination);
        const out = ctx.createGain();
        out.gain.value = this._muted ? 0 : 0.9;
        out.connect(comp);
        const len = ctx.sampleRate; // 1 s of white noise, reused by every sound
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        // iOS: a silent blip inside the gesture actually opens the output
        const blip = ctx.createBufferSource();
        blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        blip.connect(ctx.destination);
        blip.start();
        this.ctx = ctx;
        this.out = out;
        this.noiseBuf = buf;
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch (e) {
      console.warn('sfx unlock', e);
    }
  }

  play(name: SfxName, vol = 1): void {
    if (this._muted || vol <= 0.001) return;
    const ctx = this.ctx;
    if (!ctx || !this.out || ctx.state !== 'running') return;
    try {
      const bus = ctx.createGain();
      bus.gain.value = Math.min(1, vol);
      bus.connect(this.out);
      const t = ctx.currentTime + 0.005;
      SOUNDS[name](this, bus, t);
      window.setTimeout(() => bus.disconnect(), 2600);
    } catch (e) {
      console.warn('sfx', name, e);
    }
  }

  // ---- building blocks ------------------------------------------------------------

  /** A tone with a fast attack and exponential decay. */
  tone(dest: AudioNode, type: OscillatorType, f0: number, t: number, dur: number, gain: number, f1?: number, attack = 0.004): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A filtered noise burst. */
  noise(dest: AudioNode, t: number, dur: number, gain: number, type: BiquadFilterType, freq: number, q = 1, freqEnd?: number, attack = 0.003): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  /** A brassy note: two detuned saws through a lowpass that opens and closes. */
  brass(dest: AudioNode, f: number, t: number, dur: number, gain: number, bright = 2600): void {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(f * 1.2, t);
    lp.frequency.exponentialRampToValueAtTime(bright, t + 0.05);
    lp.frequency.exponentialRampToValueAtTime(f * 2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.03);
    g.gain.setValueAtTime(gain, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g).connect(dest);
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  /** Metal ringing: inharmonic partials, the higher ones dying faster. */
  ring(dest: AudioNode, base: number, t: number, dur: number, gain: number, ratios: number[]): void {
    ratios.forEach((r, i) => this.tone(dest, 'sine', base * r, t, dur / (1 + i * 0.55), gain / (1 + i * 0.6), undefined, 0.002));
  }
}

type Builder = (s: Sfx, d: AudioNode, t: number) => void;

const ANVIL = [1, 2.32, 3.86, 5.12, 6.9];
const BELL = [1, 2.76, 5.4];

const SOUNDS: Record<SfxName, Builder> = {
  // pickaxe on stone: gritty crack, a low knock and a short metal tick
  hit(s, d, t) {
    s.noise(d, t, 0.09, 0.7, 'bandpass', rnd(1800, 2600), 1.2);
    s.noise(d, t, 0.05, 0.35, 'highpass', 5000, 0.7);
    s.tone(d, 'triangle', rnd(170, 210), t, 0.09, 0.55, 70);
    s.ring(d, rnd(2900, 3300), t, 0.07, 0.08, [1, 1.47]);
  },
  // cevher gained: short glassy chime, two notes
  gem(s, d, t) {
    s.ring(d, 1318, t, 0.55, 0.22, BELL);
    s.ring(d, 1976, t + 0.07, 0.7, 0.2, BELL);
  },
  // anvil clang
  hammer(s, d, t) {
    const b = rnd(480, 520);
    s.noise(d, t, 0.04, 0.55, 'highpass', 2500, 0.8);
    s.tone(d, 'triangle', 150, t, 0.07, 0.35, 80);
    s.ring(d, b, t, 0.9, 0.32, ANVIL);
  },
  // dice needle click
  tick(s, d, t) {
    s.tone(d, 'square', rnd(2100, 2400), t, 0.014, 0.08, undefined, 0.001);
    s.noise(d, t, 0.012, 0.12, 'highpass', 4000, 0.7, undefined, 0.001);
  },
  // short rising brass fanfare
  success(s, d, t) {
    const n = [392, 523.3, 659.3];
    n.forEach((f, i) => s.brass(d, f, t + i * 0.09, 0.14, 0.22));
    s.brass(d, 784, t + 0.27, 0.6, 0.26, 3400);
    s.brass(d, 523.3, t + 0.27, 0.6, 0.14, 2200);
    s.ring(d, 1568, t + 0.27, 0.6, 0.06, BELL);
  },
  // dull thud
  fail(s, d, t) {
    s.tone(d, 'sine', 120, t, 0.32, 0.8, 42, 0.006);
    s.noise(d, t, 0.16, 0.45, 'lowpass', 500, 0.7);
    s.tone(d, 'triangle', 233, t + 0.02, 0.35, 0.08, 196);
  },
  // whoosh of fire plus crackle
  burn(s, d, t) {
    s.noise(d, t, 0.35, 0.5, 'bandpass', 300, 0.9, 2400, 0.25);
    s.noise(d, t + 0.3, 0.7, 0.45, 'bandpass', 2400, 0.8, 350, 0.01);
    s.tone(d, 'sine', 90, t, 0.6, 0.35, 40, 0.05);
    for (let i = 0; i < 22; i++) {
      s.noise(d, t + 0.15 + Math.random() * 1.1, rnd(0.006, 0.02), rnd(0.15, 0.5), 'highpass', rnd(2500, 6000), 0.7, undefined, 0.001);
    }
  },
  // heavy rubber stamp: REDDEDİLDİ
  stamp(s, d, t) {
    s.tone(d, 'sine', 95, t, 0.4, 1.0, 34, 0.003);
    s.noise(d, t, 0.13, 0.7, 'lowpass', 1100, 0.8);
    s.tone(d, 'triangle', 320, t, 0.05, 0.3, 160, 0.001);
  },
  // soft UI click
  click(s, d, t) {
    s.tone(d, 'triangle', 950, t, 0.04, 0.16, 620, 0.002);
    s.noise(d, t, 0.015, 0.06, 'highpass', 3500, 0.7, undefined, 0.001);
  },
  // two sword clashes, then a bright rising call
  duelWin(s, d, t) {
    for (const dt of [0, 0.16]) {
      s.noise(d, t + dt, 0.05, 0.5, 'highpass', 3000, 0.8);
      s.ring(d, rnd(1150, 1300), t + dt, 0.35, 0.14, ANVIL);
    }
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => s.brass(d, f, t + 0.36 + i * 0.08, i === 3 ? 0.55 : 0.12, 0.2, 3200));
  },
  // one clash, then a slow falling dark line
  duelLose(s, d, t) {
    s.noise(d, t, 0.05, 0.5, 'highpass', 3000, 0.8);
    s.ring(d, 1100, t, 0.35, 0.14, ANVIL);
    [392, 311.1, 261.6].forEach((f, i) => s.brass(d, f, t + 0.3 + i * 0.2, i === 2 ? 0.7 : 0.22, 0.2, 900));
    s.tone(d, 'sine', 110, t + 0.7, 0.5, 0.4, 50);
  },
};

export const sfx = new Sfx();
