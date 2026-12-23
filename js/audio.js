// 療癒音景：以 Web Audio API 即時合成（無需外部音檔）與互動音效
export const TRACKS = [
  { name: '靛藍微風', icon: 'fa-wind', start: startBreeze },
  { name: '溪澗流水', icon: 'fa-water', start: startStream },
  { name: '靜室琴音', icon: 'fa-music', start: startKoto },
  { name: '簷下細雨', icon: 'fa-cloud-rain', start: startRain },
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.idx = 0;
    this.playing = false;
    this.volume = 0.6;
    this.current = null;
    this.bufs = {};
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(ctx.destination);
      this.streamDest = ctx.createMediaStreamDestination();
      this.master.connect(this.streamDest);
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.volume;
      this.musicGain.connect(this.master);
      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = 0.55;
      this.sfxGain.connect(this.master);
      // 殘響
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this._impulse(3.2);
      this.reverbIn = ctx.createGain();
      this.reverbIn.gain.value = 0.8;
      const wet = ctx.createGain(); wet.gain.value = 0.55;
      this.reverbIn.connect(this.reverb).connect(wet).connect(this.musicGain);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  _impulse(sec) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return b;
  }

  buf(type) {
    if (this.bufs[type]) return this.bufs[type];
    const ctx = this.ctx, sec = 6, len = ctx.sampleRate * sec;
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let last = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (type === 'white') d[i] = w;
        else if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
        else {
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
        }
      }
      // 頭尾交叉淡化，避免循環接縫爆音
      const fade = Math.floor(ctx.sampleRate * 0.05);
      for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * k + d[len - fade + i] * (1 - k); }
    }
    this.bufs[type] = b;
    return b;
  }

  play() {
    if (!this.ensure()) return;
    if (this.current) return;
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.5);
    g.connect(this.musicGain);
    const handle = TRACKS[this.idx].start(ctx, g, this);
    this.current = { g, handle };
    this.playing = true;
  }

  pause() {
    if (!this.current) { this.playing = false; return; }
    const { g, handle } = this.current;
    const ctx = this.ctx;
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
    g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
    setTimeout(() => { handle.stop(); g.disconnect(); }, 700);
    this.current = null;
    this.playing = false;
  }

  toggle() { this.playing ? this.pause() : this.play(); return this.playing; }

  setTrack(i) {
    this.idx = (i + TRACKS.length) % TRACKS.length;
    if (this.playing) { this.pause(); this.play(); }
  }
  next() { this.setTrack(this.idx + 1); }
  prev() { this.setTrack(this.idx - 1); }

  setVolume(v) {
    this.volume = v;
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  sfx(name) {
    if (!this.ensure()) return;
    const ctx = this.ctx, t = ctx.currentTime, out = this.sfxGain;
    const env = (g, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
    const noise = (dur) => { const s = ctx.createBufferSource(); s.buffer = this.buf('white'); s.start(t, Math.random() * 4, dur + 0.1); return s; };
    switch (name) {
      case 'place': {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(720, t); o.frequency.exponentialRampToValueAtTime(380, t + 0.09);
        const g = ctx.createGain(); env(g, 0.004, 0.35, 0.13);
        o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
        const n = noise(0.03), hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
        const g2 = ctx.createGain(); env(g2, 0.002, 0.12, 0.03);
        n.connect(hp).connect(g2).connect(out);
        break;
      }
      case 'splash': case 'splashOut': {
        const dur = name === 'splash' ? 1.3 : 1.0;
        const n = noise(dur), lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
        lp.frequency.setValueAtTime(name === 'splash' ? 3200 : 1800, t); lp.frequency.exponentialRampToValueAtTime(260, t + dur);
        const g = ctx.createGain(); env(g, 0.03, name === 'splash' ? 0.6 : 0.35, dur);
        n.connect(lp).connect(g).connect(out);
        for (let i = 0; i < 7; i++) this._bubble(t + 0.1 + Math.random() * dur * 0.8, out, 0.05);
        break;
      }
      case 'drip': this._bubble(t, out, 0.04, 1100 + Math.random() * 600); break;
      case 'pop': {
        const o = ctx.createOscillator(); o.type = 'triangle';
        o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(920, t + 0.08);
        const g = ctx.createGain(); env(g, 0.005, 0.2, 0.12);
        o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
        break;
      }
      case 'shutter': {
        for (const dt of [0, 0.07]) {
          const s = ctx.createBufferSource(); s.buffer = this.buf('white'); s.start(t + dt, Math.random() * 4, 0.05);
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.8;
          const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.5, t + dt + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.05);
          s.connect(bp).connect(g).connect(out);
        }
        break;
      }
      case 'chime': bell(ctx, out, 1568, t, 0.12); bell(ctx, out, 2093, t + 0.12, 0.08); break;
    }
  }

  _bubble(t, out, vol, f0) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sine';
    const f = f0 || (350 + Math.random() * 900);
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + 0.05);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.1);
  }
}

// ---------- 音色工具 ----------
function bell(ctx, dest, f, t, vol) {
  for (const [mul, v, d] of [[1, 1, 3.2], [2.76, 0.4, 1.6], [5.4, 0.15, 0.8]]) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.1);
  }
}

function loopSrc(ctx, buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 3); return s; }
function lfo(ctx, freq, depth, target) { const o = ctx.createOscillator(); o.frequency.value = freq; const g = ctx.createGain(); g.gain.value = depth; o.connect(g).connect(target); o.start(); return o; }
function stopAll(nodes, timers) { timers.forEach(clearTimeout); nodes.forEach(n => { try { n.stop(); } catch (e) { /* 已停止 */ } try { n.disconnect(); } catch (e) { /* 忽略 */ } }); }

function startBreeze(ctx, out, eng) {
  const src = loopSrc(ctx, eng.buf('pink'));
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.6;
  const g = ctx.createGain(); g.gain.value = 0.55;
  const l1 = lfo(ctx, 0.05, 300, bp.frequency);
  const l2 = lfo(ctx, 0.11, 0.25, g.gain);
  src.connect(bp).connect(g).connect(out);
  const notes = [1174.7, 1318.5, 1568, 1760, 2093, 2349.3];
  const timers = []; let alive = true;
  const chime = () => {
    if (!alive) return;
    const t = ctx.currentTime;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) bell(ctx, eng.reverbIn, notes[Math.floor(Math.random() * notes.length)], t + i * 0.18, 0.035);
    (timers[0] = setTimeout(chime, 3500 + Math.random() * 6500));
  };
  (timers[0] = setTimeout(chime, 1800));
  return { stop() { alive = false; stopAll([src, l1, l2, g], timers); } };
}

function startStream(ctx, out, eng) {
  const s1 = loopSrc(ctx, eng.buf('brown'));
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const g1 = ctx.createGain(); g1.gain.value = 0.6;
  s1.connect(lp).connect(g1).connect(out);
  const s2 = loopSrc(ctx, eng.buf('pink'));
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.9;
  const g2 = ctx.createGain(); g2.gain.value = 0.12;
  const l1 = lfo(ctx, 0.17, 600, bp.frequency);
  s2.connect(bp).connect(g2).connect(out);
  const timers = []; let alive = true;
  const bubble = () => {
    if (!alive) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    const f = 380 + Math.random() * 1000;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.8, t + 0.045);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035 * Math.random() + 0.01, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = Math.random() * 1.6 - 0.8; o.connect(g).connect(p).connect(out); } else o.connect(g).connect(out);
    o.start(t); o.stop(t + 0.08);
    (timers[0] = setTimeout(bubble, 70 + Math.random() * 260));
  };
  bubble();
  return { stop() { alive = false; stopAll([s1, s2, l1, g1, g2], timers); } };
}

function startKoto(ctx, out, eng) {
  // 低音持續音
  const pad = ctx.createGain(); pad.gain.value = 0.05;
  const plp = ctx.createBiquadFilter(); plp.type = 'lowpass'; plp.frequency.value = 420;
  const d1 = ctx.createOscillator(); d1.type = 'sine'; d1.frequency.value = 73.42;
  const d2 = ctx.createOscillator(); d2.type = 'sine'; d2.frequency.value = 110.0;
  const d3 = ctx.createOscillator(); d3.type = 'triangle'; d3.frequency.value = 146.83;
  const d3g = ctx.createGain(); d3g.gain.value = 0.3;
  d1.connect(plp); d2.connect(plp); d3.connect(d3g).connect(plp);
  plp.connect(pad).connect(out);
  [d1, d2, d3].forEach(o => o.start());
  const l1 = lfo(ctx, 0.07, 0.025, pad.gain);
  // 五聲音階撥弦
  const scale = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 698.46, 783.99, 880.0];
  let pos = 3;
  const timers = []; let alive = true;
  const pluck = (f, t, vol) => {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.003;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(700, t + 1.2);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o.connect(lp); o2.connect(g2).connect(lp);
    lp.connect(g); g.connect(out); g.connect(eng.reverbIn);
    o.start(t); o2.start(t); o.stop(t + 3.4); o2.stop(t + 3.4);
  };
  const phrase = () => {
    if (!alive) return;
    const t = ctx.currentTime + 0.02;
    pos = Math.max(0, Math.min(scale.length - 1, pos + Math.floor(Math.random() * 5) - 2));
    pluck(scale[pos], t, 0.12 + Math.random() * 0.06);
    if (Math.random() < 0.3) pluck(scale[Math.max(0, pos - 2)], t + 0.11, 0.08);
    if (Math.random() < 0.15) pluck(scale[Math.min(scale.length - 1, pos + 2)] / 2, t + 0.3, 0.07);
    (timers[0] = setTimeout(phrase, 650 + Math.random() * 1900));
  };
  (timers[0] = setTimeout(phrase, 600));
  return { stop() { alive = false; stopAll([d1, d2, d3, l1, pad], timers); } };
}

function startRain(ctx, out, eng) {
  const s1 = loopSrc(ctx, eng.buf('white'));
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1100;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7500;
  const g1 = ctx.createGain(); g1.gain.value = 0.13;
  s1.connect(hp).connect(lp).connect(g1).connect(out);
  const s2 = loopSrc(ctx, eng.buf('brown'));
  const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 320;
  const g2 = ctx.createGain(); g2.gain.value = 0.3;
  s2.connect(lp2).connect(g2).connect(out);
  const l1 = lfo(ctx, 0.08, 0.04, g1.gain);
  const timers = []; let alive = true;
  const drop = () => {
    if (!alive) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = eng.buf('white'); s.start(t, Math.random() * 5, 0.03);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800 + Math.random() * 4200; bp.Q.value = 2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.02 + Math.random() * 0.07, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = Math.random() * 2 - 1; s.connect(bp).connect(g).connect(p).connect(out); } else s.connect(bp).connect(g).connect(out);
    (timers[0] = setTimeout(drop, 20 + Math.random() * 110));
  };
  drop();
  return { stop() { alive = false; stopAll([s1, s2, l1, g1, g2], timers); } };
}
