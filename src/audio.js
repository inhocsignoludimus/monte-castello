/** Procedural Web Audio. No samples, no external files. */
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let windGain = null;
  const clips = [];

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;
    master.connect(comp);
    comp.connect(ctx.destination);
    startWind();
    try {
      if (localStorage.getItem('monte-mute') === '1') setMuted(true);
    } catch { /* ignore */ }
  }

  function noiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let v = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      v = v * 0.96 + white * 0.04;
      d[i] = white * 0.65 + v * 2.2;
    }
    return buf;
  }

  function startWind() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(3);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    filter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0.11;
    src.connect(filter);
    filter.connect(windGain);
    windGain.connect(master);
    src.start();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    const gLfo = ctx.createOscillator();
    const gAmt = ctx.createGain();
    gLfo.frequency.value = 0.05;
    gAmt.gain.value = 0.03;
    gLfo.connect(gAmt);
    gAmt.connect(windGain.gain);
    lfo.start();
    gLfo.start();
  }

  function envGain(peak, attack, release) {
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
    g.connect(master);
    return { g, t, stop: attack + release + 0.02 };
  }

  function tone(freq, type, peak, attack, release, slide) {
    if (!ctx) return;
    const { g, t, stop } = envGain(peak, attack, release);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + attack + release);
    o.connect(g);
    o.start(t);
    o.stop(t + stop);
  }

  function burst(seconds, freq, q, peak, type) {
    if (!ctx) return;
    const { g, t, stop } = envGain(peak, 0.005, seconds);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(Math.min(1, seconds + 0.05));
    const filter = ctx.createBiquadFilter();
    filter.type = type || 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;
    src.connect(filter);
    filter.connect(g);
    src.start(t);
    src.stop(t + stop);
  }

  function setMuted(next) {
    muted = !!next;
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.03);
    }
    try { localStorage.setItem('monte-mute', muted ? '1' : '0'); } catch { /* ignore */ }
    return muted;
  }

  return {
    ensure,
    get muted() { return muted; },
    toggle() { ensure(); return setMuted(!muted); },
    setMuted,
    garand() {
      ensure();
      if (!ctx) return;
      burst(0.09, 180, 0.7, 0.55, 'lowpass');
      burst(0.07, 1400, 0.8, 0.22, 'bandpass');
      tone(150, 'sine', 0.28, 0.004, 0.1, 0.35);
      tone(92, 'triangle', 0.18, 0.002, 0.08, 0.4);
    },
    ping() {
      ensure();
      if (!ctx) return;
      tone(3200, 'sine', 0.16, 0.004, 0.42, 0.78);
      tone(2100, 'triangle', 0.1, 0.006, 0.38, 0.8);
      tone(1450, 'sine', 0.05, 0.01, 0.3, 0.85);
      burst(0.04, 3400, 4, 0.06, 'highpass');
    },
    thompson() {
      ensure();
      if (!ctx) return;
      burst(0.045, 900, 0.7, 0.28, 'bandpass');
      burst(0.04, 220, 0.5, 0.22, 'lowpass');
      tone(180, 'square', 0.06, 0.002, 0.04, 0.5);
    },
    mg() {
      ensure();
      if (!ctx) return;
      burst(0.035, 700, 0.6, 0.16, 'bandpass');
      tone(110, 'sawtooth', 0.04, 0.001, 0.03, 0.5);
    },
    dry() {
      ensure();
      tone(220, 'square', 0.04, 0.001, 0.03, 0.6);
    },
    explosion() {
      ensure();
      if (!ctx) return;
      burst(0.55, 120, 0.4, 0.7, 'lowpass');
      burst(0.25, 500, 0.5, 0.25, 'bandpass');
      tone(70, 'sine', 0.45, 0.01, 0.45, 0.4);
      tone(40, 'triangle', 0.3, 0.02, 0.5, 0.5);
    },
    step() {
      ensure();
      if (!ctx) return;
      burst(0.07, 900 + Math.random() * 500, 0.8, 0.045, 'lowpass');
    },
    hit() {
      ensure();
      tone(1680, 'square', 0.05, 0.001, 0.04, 0.7);
      tone(980, 'sine', 0.04, 0.002, 0.05, 1);
    },
    hurt() {
      ensure();
      if (!ctx) return;
      burst(0.12, 200, 0.6, 0.2, 'lowpass');
      tone(90, 'sine', 0.18, 0.005, 0.14, 0.6);
    },
    radio() {
      ensure();
      if (!ctx) return;
      burst(0.05, 1800, 3, 0.05, 'bandpass');
      tone(880, 'square', 0.03, 0.002, 0.04, 1);
    },
    stinger() {
      ensure();
      tone(392, 'triangle', 0.06, 0.01, 0.16, 1);
      setTimeout(() => tone(523, 'triangle', 0.06, 0.01, 0.22, 1), 120);
    },
    thud() {
      ensure();
      burst(0.1, 140, 0.5, 0.08, 'lowpass');
    },
    pickup() {
      ensure();
      tone(660, 'sine', 0.05, 0.005, 0.08, 1);
      setTimeout(() => tone(880, 'sine', 0.04, 0.004, 0.1, 1), 70);
    },
  };
}
