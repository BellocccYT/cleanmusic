'use strict';

/**
 * Ambient background sounds – the Web Audio engine (2.12).
 *
 * Everything is generated: clouds of noise through filters, slow LFOs for
 * waves/wind/rain, short random bursts for the fireplace. No audio files, no
 * downloads. It uses its OWN AudioContext, separate from the player's chain in
 * visualizer.js (that one must never be suspended); this context is suspended
 * as soon as everything is off.
 *
 * The rules (which sounds exist, levels, master curve) live in
 * renderer/core/ambient.js; this file only builds and controls the nodes.
 * Loaded before app.js as window.CMAmbientEngine.
 */
(function () {
  const TRIM = { white: 0.4, pink: 0.55, brown: 0.8, rain: 0.5, fire: 0.9, waves: 0.75, wind: 0.6 };

  let ctx = null;
  let master = null;
  let analyser = null;
  let bufferCache = null;
  const nodes = new Map(); // id → { gain, src, lfos }
  let crackleTimer = null;
  let crackleBuffer = null;
  let unlocked = false;

  function api() {
    return typeof window !== 'undefined' ? window.CMAmbient : null;
  }

  function ensure() {
    if (ctx) return true;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    try {
      ctx = new Ctx();
    } catch {
      ctx = null;
      return false;
    }
    master = ctx.createGain();
    master.gain.value = 0;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    master.connect(analyser);
    analyser.connect(ctx.destination);
    return true;
  }

  // One 4 s noise loop per flavour (white, pink, brown).
  function noiseBuffer(kind) {
    if (!bufferCache) bufferCache = {};
    const key = kind || 'white';
    if (bufferCache[key]) return bufferCache[key];
    const length = Math.max(1, Math.floor(ctx.sampleRate * 4));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = buffer.getChannelData(channel);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let last = 0;
      for (let index = 0; index < length; index += 1) {
        const white = Math.random() * 2 - 1;
        if (key === 'pink') {
          // Paul Kellet's economy pink filter.
          b0 = 0.99765 * b0 + white * 0.099046;
          b1 = 0.963 * b1 + white * 0.2965164;
          b2 = 0.57 * b2 + white * 1.0526913;
          data[index] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
        } else if (key === 'brown') {
          last = (last + 0.02 * white) / 1.02;
          data[index] = last * 3.4;
        } else {
          data[index] = white;
        }
      }
    }
    bufferCache[key] = buffer;
    return buffer;
  }

  function lfo(target, rate, depth, base) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = rate;
    amp.gain.value = depth;
    target.gain.value = base;
    osc.connect(amp);
    amp.connect(target.gain);
    osc.start();
    return osc;
  }

  function build(id) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(id === 'pink' ? 'pink' : id === 'brown' || id === 'fire' || id === 'waves' ? 'brown' : 'white');
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    let node = src;
    const filter = (type, frequency, q = 0.7) => {
      const item = ctx.createBiquadFilter();
      item.type = type;
      item.frequency.value = frequency;
      item.Q.value = q;
      node.connect(item);
      node = item;
      return item;
    };
    const lfos = [];
    if (id === 'white') filter('highpass', 140);
    if (id === 'pink') filter('lowpass', 2200);
    if (id === 'brown') filter('lowpass', 420);
    if (id === 'rain') {
      filter('bandpass', 3200, 0.5);
      filter('highpass', 900);
    }
    if (id === 'fire') filter('lowpass', 700);
    if (id === 'waves') {
      filter('lowpass', 600);
      const mod = ctx.createGain();
      node.connect(mod);
      node = mod;
      lfos.push(lfo(mod, 0.08, 0.35, 0.65));
    }
    if (id === 'wind') {
      filter('bandpass', 650, 1.2);
      const mod = ctx.createGain();
      node.connect(mod);
      node = mod;
      lfos.push(lfo(mod, 0.13, 0.4, 0.6));
    }
    node.connect(gain);
    gain.connect(master);
    src.start();
    return { gain, src, lfos };
  }

  function teardown(id) {
    const node = nodes.get(id);
    if (!node) return;
    nodes.delete(id);
    try {
      node.src.stop();
    } catch {
      /* already stopped */
    }
    node.lfos.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
    });
    try {
      node.gain.disconnect();
    } catch {
      /* nothing connected */
    }
    if (id === 'fire') stopCrackles();
  }

  function cracklesBuffer() {
    if (crackleBuffer) return crackleBuffer;
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.035));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) {
      const decay = 1 - index / length;
      data[index] = (Math.random() * 2 - 1) * decay * decay;
    }
    crackleBuffer = buffer;
    return buffer;
  }

  function scheduleCrackles() {
    if (!ctx || crackleTimer) return;
    const tick = () => {
      crackleTimer = null;
      const fire = nodes.get('fire');
      if (!fire || !ctx) return;
      if (Math.random() < 0.55) {
        try {
          const src = ctx.createBufferSource();
          src.buffer = cracklesBuffer();
          const high = ctx.createBiquadFilter();
          high.type = 'highpass';
          high.frequency.value = 1200;
          const gain = ctx.createGain();
          gain.gain.value = 0.5 + Math.random() * 0.5;
          src.connect(high);
          high.connect(gain);
          gain.connect(fire.gain);
          src.start();
        } catch {
          /* a missing crackle is fine */
        }
      }
      crackleTimer = setTimeout(tick, 90 + Math.random() * 160);
    };
    crackleTimer = setTimeout(tick, 120);
  }

  function stopCrackles() {
    if (crackleTimer) {
      clearTimeout(crackleTimer);
      crackleTimer = null;
    }
  }

  function silence() {
    for (const id of Array.from(nodes.keys())) teardown(id);
    stopCrackles();
  }

  /**
   * Apply a state from core/ambient.js. Builds only sounds with a level,
   * tears down the rest, suspends the context when nothing is on.
   * opts: { muted, fade } – mute wins, fade is the sleep-timer factor.
   */
  function apply(state, opts = {}) {
    const rules = api();
    if (!rules) return false;
    const amb = rules.normalize(state);
    const active = rules.activeSounds(amb);
    const muted = Boolean(opts.muted);
    const fade = Math.min(1, Math.max(0, Number(opts.fade) || 0));
    if (!amb.on || muted || fade === 0 || !active.length) {
      silence();
      if (ctx && ctx.state === 'running') {
        try {
          ctx.suspend();
        } catch {
          /* nothing to suspend */
        }
      }
      unlocked = false;
      return false;
    }
    if (!ensure()) return false;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    unlocked = true;
    const now = ctx.currentTime;
    master.gain.setTargetAtTime(rules.gain(amb, false, fade) * 0.9, now, 0.08);
    const wanted = new Set(active.map((row) => row.id));
    rules.SOUNDS.forEach((id) => {
      const level = amb.levels[id] || 0;
      if (level > 0) {
        if (!nodes.has(id)) {
          try {
            nodes.set(id, build(id));
          } catch {
            return;
          }
        }
        const node = nodes.get(id);
        if (node) node.gain.gain.setTargetAtTime(level * (TRIM[id] || 0.6), now, 0.1);
      } else if (nodes.has(id)) {
        teardown(id);
      }
    });
    if (wanted.has('fire')) scheduleCrackles();
    return true;
  }

  // Stop everything and suspend the context (the player chain is untouched).
  function stop() {
    silence();
    if (ctx && ctx.state === 'running') {
      try {
        ctx.suspend();
      } catch {
        /* nothing to suspend */
      }
    }
    unlocked = false;
  }

  function status() {
    return {
      running: Boolean(ctx && ctx.state === 'running' && unlocked && nodes.size > 0),
      context: ctx ? ctx.state : 'closed',
      sounds: Array.from(nodes.keys()),
    };
  }

  // RMS of the last block (0–1), 0 when nothing is running.
  function signal() {
    if (!analyser || !ctx || ctx.state !== 'running') return 0;
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (let index = 0; index < data.length; index += 1) sum += data[index] * data[index];
    return Math.sqrt(sum / data.length);
  }

  window.CMAmbientEngine = { apply, stop, status, signal };
})();
