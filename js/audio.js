// Prozedurale 3D-Sounds (WebAudio): Schritte, Quietschen, Matten, Bälle, Holz, Tor-Motoren, Wagen-Rollen
export class Sound {
  constructor() {
    this.ctx = null; this.enabled = true; this.loops = {};
  }

  /** muss aus einer Nutzergeste heraus aufgerufen werden (Autoplay-Regeln, besonders iPad/Safari) */
  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.8;
    // leichter Hallenhall (kurzer Faltungshall aus Rauschen)
    this.verb = ctx.createConvolver(); this.verb.buffer = this._impulse(1.6, 2.6);
    this.verbGain = ctx.createGain(); this.verbGain.gain.value = 0.22;
    this.comp = ctx.createDynamicsCompressor();
    this.master.connect(this.comp); this.verb.connect(this.verbGain); this.verbGain.connect(this.comp); this.comp.connect(ctx.destination);
    this.noiseBuf = this._noise(2);
    this._startLoops();
  }

  _impulse(sec, decay) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  _noise(sec) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b;
  }

  setListener(pos, fwd, up) {
    if (!this.ctx) return; const l = this.ctx.listener, t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02); l.positionY.setTargetAtTime(pos.y, t, 0.02); l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.02); l.forwardY.setTargetAtTime(fwd.y, t, 0.02); l.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      l.upX.setTargetAtTime(up.x, t, 0.02); l.upY.setTargetAtTime(up.y, t, 0.02); l.upZ.setTargetAtTime(up.z, t, 0.02);
    } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  }

  _panner(pos) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.5; p.rolloffFactor = 1.1; p.maxDistance = 80;
    if (pos) { if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); }
    return p;
  }
  _out(pos, gain = 1) {
    const g = this.ctx.createGain(); g.gain.value = gain;
    if (pos) { const p = this._panner(pos); g.connect(p); p.connect(this.master); p.connect(this.verb); }
    else { g.connect(this.master); g.connect(this.verb); }
    return g;
  }
  _burst({ pos, dur = 0.1, type = 'bandpass', f = 600, q = 1, gain = 0.5, attack = 0.002, sweepTo = null, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f, t); flt.Q.value = q;
    if (sweepTo) flt.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const env = ctx.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(gain, t + attack); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt); flt.connect(env); env.connect(this._out(pos));
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  // ----------------------------------------------------------------- Einzelklänge
  step(pos, { run = false, soft = false, left = true } = {}) {
    if (!this.ctx) return;
    const v = 0.75 + Math.random() * 0.5;
    if (soft) { this._burst({ pos, dur: 0.12, type: 'lowpass', f: 380, gain: 0.35 * v, attack: 0.008 }); this._tone2(pos, 90, 55, 0.12, 0.22 * v); return; }
    this._burst({ pos, dur: run ? 0.07 : 0.09, type: 'bandpass', f: (run ? 1500 : 1100) * (0.85 + Math.random() * 0.3), q: 0.9, gain: (run ? 0.42 : 0.28) * v });
    this._tone2(pos, run ? 140 : 110, 60, 0.09, (run ? 0.35 : 0.24) * v);   // dumpfer Auftritt (Schwingboden)
    if (Math.random() < (run ? 0.25 : 0.1)) this.squeak(pos, 0.35);
  }
  _tone2(pos, f0, f1, dur, gain, type = 'sine', delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const env = ctx.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(gain, t + 0.003); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(env); env.connect(this._out(pos)); o.start(t); o.stop(t + dur + 0.05);
  }
  squeak(pos, vol = 0.5) { // quietschende Hallenschuhe (Gummi auf Boden)
    if (!this.ctx) return;
    const f = 1800 + Math.random() * 1600, dur = 0.12 + Math.random() * 0.16;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (0.8 + Math.random() * 0.5), t + dur);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 1.3; bp.Q.value = 7;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 38 + Math.random() * 30; const lg = ctx.createGain(); lg.gain.value = 0.35; lfo.connect(lg);
    const env = ctx.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.14 * vol, t + 0.015); env.gain.linearRampToValueAtTime(0.0001, t + dur);
    lg.connect(env.gain); o.connect(bp); bp.connect(env); env.connect(this._out(pos));
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  }
  matThud(pos, v = 3) { // dumpfes Aufschlagen schwerer Matten
    if (!this.ctx) return; const g = Math.min(1, v / 5);
    this._tone2(pos, 95, 38, 0.32, 0.8 * g, 'sine');
    this._burst({ pos, dur: 0.22, type: 'lowpass', f: 420, gain: 0.5 * g, attack: 0.004 });
    this._burst({ pos, dur: 0.06, type: 'highpass', f: 2500, gain: 0.08 * g });
  }
  matLand(pos, v = 4) { this.matThud(pos, v * 0.9); this._burst({ pos, dur: 0.35, type: 'lowpass', f: 250, gain: 0.25, delay: 0.04 }); }
  land(pos, v = 4, soft = false) {
    if (!this.ctx) return; if (soft) return this.matLand(pos, v);
    const g = Math.min(1, v / 6);
    this._tone2(pos, 120, 50, 0.16, 0.5 * g); this._burst({ pos, dur: 0.1, type: 'bandpass', f: 900, gain: 0.35 * g }); if (v > 3) this.squeak(pos, 0.5);
  }
  jump(pos, soft = false) { if (!this.ctx) return; this._burst({ pos, dur: 0.07, type: 'bandpass', f: soft ? 500 : 1300, gain: 0.2 }); this._tone2(pos, 150, 90, 0.07, 0.14); }
  bounce(pos, type, v = 4) { // Prellen je nach Ball
    if (!this.ctx) return; const g = Math.min(1, v / 7);
    const base = { handball: 165, volleyball: 135, basketball: 120, football: 150, medizinball: 70, gymnastikball: 85 }[type] || 150;
    this._tone2(pos, base * 1.5, base * 0.9, 0.16, 0.7 * g, 'sine');
    this._burst({ pos, dur: type === 'basketball' ? 0.05 : 0.04, type: 'highpass', f: 1800, gain: (type === 'volleyball' ? 0.1 : 0.22) * g });
    if (type !== 'volleyball') this._burst({ pos, dur: 0.1, type: 'lowpass', f: 600, gain: 0.3 * g });
  }
  wood(pos, v = 3) { if (!this.ctx) return; const g = Math.min(1, v / 5); this._tone2(pos, 320, 180, 0.12, 0.5 * g, 'triangle'); this._burst({ pos, dur: 0.08, type: 'bandpass', f: 800, q: 2, gain: 0.4 * g }); }
  metal(pos, v = 3) { if (!this.ctx) return; const g = Math.min(1, v / 5); this._tone2(pos, 880, 700, 0.35, 0.18 * g, 'triangle'); this._tone2(pos, 1320, 1250, 0.25, 0.1 * g, 'sine'); this._burst({ pos, dur: 0.05, type: 'highpass', f: 3000, gain: 0.25 * g }); }
  swish(pos) { if (!this.ctx) return; this._burst({ pos, dur: 0.3, type: 'highpass', f: 2500, sweepTo: 5000, gain: 0.25, attack: 0.03 }); }
  netHit(pos, v = 3) { if (!this.ctx) return; this._burst({ pos, dur: 0.22, type: 'lowpass', f: 1800, gain: Math.min(0.3, v * 0.06) }); }
  grab(pos) { if (!this.ctx) return; this._burst({ pos, dur: 0.09, type: 'bandpass', f: 2200, q: 2, gain: 0.12 }); this._tone2(pos, 220, 160, 0.06, 0.15); }
  throwBall(pos) { if (!this.ctx) return; this._burst({ pos, dur: 0.18, type: 'bandpass', f: 900, sweepTo: 2600, q: 1, gain: 0.25 }); }
  roll(pos) { if (!this.ctx) return; this._burst({ pos, dur: 0.6, type: 'lowpass', f: 300, sweepTo: 800, gain: 0.3, attack: 0.1 }); }

  /** Dispatcher für Aufprall-Ereignisse der Physik */
  impact(item, v, other, pos) {
    if (!this.ctx) return;
    const ot = other?.userData?.sfx || 'floor';
    switch (item.kind) {
      case 'ball': this.bounce(pos, item.ballType, v); if (ot === 'mat') this.matThud(pos, v * 0.3); break;
      case 'mat': case 'roll': case 'runner': this.matThud(pos, v); break;
      case 'boxpart': case 'smallbox': case 'bigbox': case 'bbtrolley': case 'beam': case 'parallel': case 'bench': this.wood(pos, v); break;
      case 'post': case 'bar': this.metal(pos, v); break;
      case 'bigmat': case 'netroll': this.matThud(pos, v); break;
      case 'goal': this.metal(pos, v); break;
      case 'cart': this.metal(pos, v * 0.8); break;
      case 'cone': this.wood(pos, v * 0.5); break;
      default: if (item.gear) (item.snd === 'metal' ? this.metal(pos, v * 0.6) : item.snd === 'mat' ? this.matThud(pos, v * 0.3) : this.wood(pos, v * 0.7));
    }
  }

  // ----------------------------------------------------------------- Dauerklänge
  _startLoops() {
    const ctx = this.ctx;
    // Wagen-Rollen: gefiltertes Rauschen, Lautstärke nach Geschwindigkeit
    const cartSrc = ctx.createBufferSource(); cartSrc.buffer = this.noiseBuf; cartSrc.loop = true;
    const cartF = ctx.createBiquadFilter(); cartF.type = 'bandpass'; cartF.frequency.value = 220; cartF.Q.value = 0.8;
    const cartG = ctx.createGain(); cartG.gain.value = 0;
    const cartP = this._panner({ x: 0, y: 0.3, z: 0 });
    cartSrc.connect(cartF); cartF.connect(cartG); cartG.connect(cartP); cartP.connect(this.master); cartSrc.start();
    // Schleifen (Matte über Boden)
    const dragSrc = ctx.createBufferSource(); dragSrc.buffer = this.noiseBuf; dragSrc.loop = true;
    const dragF = ctx.createBiquadFilter(); dragF.type = 'lowpass'; dragF.frequency.value = 500;
    const dragG = ctx.createGain(); dragG.gain.value = 0;
    const dragP = this._panner({ x: 0, y: 0.1, z: 0 });
    dragSrc.connect(dragF); dragF.connect(dragG); dragG.connect(dragP); dragP.connect(this.master); dragSrc.start();
    // Tormotoren (je Tor)
    this.motors = [];
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 58;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 117;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      const n = ctx.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true; const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1100; nf.Q.value = 2; const ng = ctx.createGain(); ng.gain.value = 0.08;
      const g = ctx.createGain(); g.gain.value = 0; const p = this._panner({ x: 0, y: 3, z: -13 });
      o.connect(lp); o2.connect(lp); lp.connect(g); n.connect(nf); nf.connect(ng); ng.connect(g); g.connect(p); p.connect(this.master); p.connect(this.verb);
      o.start(); o2.start(); n.start();
      this.motors.push({ g, p, o, o2 });
    }
    this.loops = { cartG, cartF, cartP, dragG, dragF, dragP };
  }
  _setPanner(p, pos) { if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); }
  setCartRoll(speed, pos) { if (!this.ctx) return; const t = this.ctx.currentTime, g = Math.min(0.5, speed * 0.2); this.loops.cartG.gain.setTargetAtTime(g, t, 0.08); this.loops.cartF.frequency.setTargetAtTime(150 + speed * 130, t, 0.1); if (pos) this._setPanner(this.loops.cartP, pos); }
  setDrag(speed, pos) { if (!this.ctx) return; const t = this.ctx.currentTime; this.loops.dragG.gain.setTargetAtTime(Math.min(0.45, speed * 0.25), t, 0.06); this.loops.dragF.frequency.setTargetAtTime(300 + speed * 250, t, 0.1); if (pos) this._setPanner(this.loops.dragP, pos); }
  setMotor(i, active, pos, rate = 1) {
    if (!this.ctx) return; const m = this.motors[i], t = this.ctx.currentTime;
    m.g.gain.setTargetAtTime(active ? 0.16 : 0, t, 0.12); m.o.frequency.setTargetAtTime(58 * rate, t, 0.1); m.o2.frequency.setTargetAtTime(117 * rate, t, 0.1); if (pos) this._setPanner(m.p, pos);
  }
}
