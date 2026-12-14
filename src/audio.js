/** Sample playback for the original mission sounds. */
export function createAudio() {
  let ctx = null;
  let master = null;
  let wind = null;
  let muted = false;
  const buffers = {};

  const files = {
    garand: 'sfx/garand.wav',
    ping: 'sfx/ping.wav',
    thompson: 'sfx/thompson.wav',
    kar98: 'sfx/kar98.wav',
    mg: 'sfx/mp40.wav',
    explode: 'sfx/explode.wav',
    throw: 'sfx/throw.wav',
    pain: 'sfx/pain.wav',
    death: 'sfx/death.wav',
    gdeath: 'sfx/gdeath.wav',
    gpain: 'sfx/gpain.wav',
    radio: 'sfx/radio.wav',
    clipin: 'sfx/clipin.wav',
    victory: 'sfx/victory.wav',
    wind: 'sfx/wind.wav',
    step1: 'sfx/step1.wav',
    step2: 'sfx/step2.wav',
    step3: 'sfx/step3.wav',
    step4: 'sfx/step4.wav',
  };

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
  }

  async function loadAll() {
    ensure();
    if (!ctx) return;
    await Promise.all(Object.entries(files).map(async ([name, url]) => {
      const res = await fetch(url);
      const raw = await res.arrayBuffer();
      buffers[name] = await ctx.decodeAudioData(raw.slice(0));
    }));
    startWind();
  }

  function startWind() {
    if (!buffers.wind || wind) return;
    const src = ctx.createBufferSource();
    src.buffer = buffers.wind;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = 0.28;
    src.connect(g);
    g.connect(master);
    src.start();
    wind = g;
  }

  function play(name, volume = 1, rate = 1) {
    if (!ctx || !buffers[name] || muted) return;
    const src = ctx.createBufferSource();
    src.buffer = buffers[name];
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(master);
    src.start();
  }

  let stepN = 0;
  return {
    ensure,
    loadAll,
    play,
    step() {
      stepN = (stepN % 4) + 1;
      play('step' + stepN, 0.45, 0.92 + Math.random() * 0.16);
    },
    setMuted(next) {
      muted = !!next;
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.03);
      try { localStorage.setItem('monte-mute', muted ? '1' : '0'); } catch { /* ignore */ }
      return muted;
    },
    get muted() { return muted; },
    toggle() {
      ensure();
      return this.setMuted(!muted);
    },
  };
}
