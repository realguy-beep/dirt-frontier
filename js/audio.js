'use strict';
// ---------- Synthesised engine / tyre / wind audio (no asset files needed) ----------

class GameAudio {
  constructor() { this.ctx = null; this.muted = false; this.pitch = 1; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    let ctx;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(ctx.destination);

    // engine: two detuned oscillators + sub through a resonant low-pass
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.Q.value = 3;
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'sawtooth'; this.osc2.detune.value = 14;
    this.osc3 = ctx.createOscillator(); this.osc3.type = 'square';
    const g3 = ctx.createGain(); g3.gain.value = 0.5;
    this.osc1.connect(this.engFilter); this.osc2.connect(this.engFilter);
    this.osc3.connect(g3); g3.connect(this.engFilter);
    this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
    // amplitude "lumpiness" for cylinder firing feel
    this.lfo = ctx.createOscillator(); this.lfo.type = 'square';
    this.lfoGain = ctx.createGain(); this.lfoGain.gain.value = 0.02;
    this.lfo.connect(this.lfoGain); this.lfoGain.connect(this.engGain.gain);
    for (const o of [this.osc1, this.osc2, this.osc3, this.lfo]) o.start();

    // noise for gravel/skid and wind
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const mkNoise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    this.skidFilter = ctx.createBiquadFilter(); this.skidFilter.type = 'bandpass'; this.skidFilter.frequency.value = 700; this.skidFilter.Q.value = 0.7;
    this.skidGain = ctx.createGain(); this.skidGain.gain.value = 0;
    mkNoise().connect(this.skidFilter); this.skidFilter.connect(this.skidGain); this.skidGain.connect(this.master);
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    mkNoise().connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);

    // ambience bus: everything outdoors (breeze bed, birdsong, crickets) goes through one gain,
    // so it can be faded and ducked under the radio as a group
    this.amb = ctx.createGain(); this.amb.gain.value = 0; this.amb.connect(this.master);
    this.bedFilter = ctx.createBiquadFilter(); this.bedFilter.type = 'lowpass'; this.bedFilter.frequency.value = 340;
    this.bedGain = ctx.createGain(); this.bedGain.gain.value = 0;
    mkNoise().connect(this.bedFilter); this.bedFilter.connect(this.bedGain); this.bedGain.connect(this.amb);
    this.nextChirp = 0; this.nextCricket = 0; this.lastSong = -1;
  }

  // cfg: { birds 0..1, crickets 0..1, wind 0..1 } for the current map
  setAmbience(cfg) { this.ambCfg = cfg; }

  updateAmbience(level, duck) {
    if (!this.ctx || !this.ambCfg) return;
    const t = this.ctx.currentTime, c = this.ambCfg;
    // about -5 dB while music is on, so the radio stays clear
    this.amb.gain.setTargetAtTime(level * (duck ? 0.55 : 1), t, 0.6);
    this.bedGain.gain.setTargetAtTime(c.wind * (0.05 + 0.035 * Math.sin(t * 0.23) * Math.sin(t * 0.071 + 1)), t, 1.2);
    if (level <= 0) return;
    if (c.birds > 0 && t > this.nextChirp) { this.birdSong(); this.nextChirp = t + (1.5 + Math.random() * 5) / c.birds; }
    if (c.crickets > 0 && t > this.nextCricket) { this.cricket(); this.nextCricket = t + 0.35 + Math.random() * 1.1; }
  }

  // a short synthesised bird call, panned somewhere around you
  birdSong() {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    let song = Math.floor(Math.random() * 4);
    if (song === this.lastSong) song = (song + 1) % 4;   // never the same call twice in a row
    this.lastSong = song;
    const base = 2300 * (0.94 + Math.random() * 0.12) * [1, 1.25, 0.85, 1.4][song];
    const vol = 0.03 * (0.8 + Math.random() * 0.4);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const out = ctx.createGain(); out.gain.value = vol;
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; out.connect(pan); pan.connect(this.amb); } else out.connect(this.amb);
    // note shapes: [count, length, gap, sweep]
    const [count, len, gap, sweep] = [[3, 0.09, 0.07, 1.35], [5, 0.05, 0.04, 0.8], [2, 0.16, 0.1, 1.5], [4, 0.07, 0.05, 1.2]][song];
    let t = t0;
    for (let i = 0; i < count; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = base * (1 + (i % 2) * 0.12);
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * sweep, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + len + 0.02);
      t += len + gap * (0.8 + Math.random() * 0.4);
    }
  }

  cricket() {
    const ctx = this.ctx, f = 4300 + Math.random() * 500;
    const out = ctx.createGain(); out.gain.value = 0.012;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) { pan.pan.value = Math.random() * 1.8 - 0.9; out.connect(pan); pan.connect(this.amb); } else out.connect(this.amb);
    let t = ctx.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.04);
      t += 0.05;
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }

  update(rpm, throttle, slip, speed, active, nitro, pitchMul = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = (38 + rpm * 150) * pitchMul;
    this.osc1.frequency.setTargetAtTime(base, t, 0.04);
    this.osc2.frequency.setTargetAtTime(base, t, 0.04);
    this.osc3.frequency.setTargetAtTime(base * 0.5, t, 0.04);
    this.lfo.frequency.setTargetAtTime(base * 0.25, t, 0.04);
    this.engFilter.frequency.setTargetAtTime(220 + rpm * 1400 + Math.abs(throttle) * 700 + (nitro ? 900 : 0), t, 0.05);
    this.engGain.gain.setTargetAtTime(active ? 0.05 + Math.abs(throttle) * 0.07 + rpm * 0.03 : 0, t, 0.08);
    this.skidGain.gain.setTargetAtTime(active ? Math.min(0.35, slip * 0.35) : 0, t, 0.06);
    this.skidFilter.frequency.setTargetAtTime(500 + Math.min(speed, 30) * 25, t, 0.1);
    this.windGain.gain.setTargetAtTime(active ? Math.min(0.16, (speed / 45) * 0.16) : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(250 + speed * 18, t, 0.2);
  }

  blip(freq, dur = 0.15, type = 'sine', vol = 0.25, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  chime() { this.blip(880, 0.18, 'triangle', 0.25); setTimeout(() => this.blip(1320, 0.3, 'triangle', 0.22), 90); }

  thud(strength) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180 + strength * 20;
    const g = ctx.createGain();
    const v = Math.min(0.6, 0.08 + strength * 0.05);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random()); s.stop(t + 0.4);
    this.blip(70, 0.25, 'sine', Math.min(0.5, v), 40);
  }
}
