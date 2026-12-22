'use strict';

/**
 * CleanMusic visualizer.
 *
 * Analyses whatever the <audio> element plays via captureStream() – the
 * element keeps playing normally, nothing is re-routed, so a source that
 * cannot be analysed never goes silent; the visualizer just idles.
 *
 * Styles: 'bars' (spectrum), 'radial' (ring around an anchor element,
 * e.g. the cover), 'wave' (oscilloscope), 'mini' (player bar).
 *
 * Optional output engine (volume boost above 100 % and loudness levelling):
 * only built once the user turns one of those on. It routes the element
 * through Web Audio (source → leveller → make-up → volume → limiter) for the
 * rest of the session; the visualizer then taps that source directly and the
 * AudioContext is never suspended again.
 */

window.CMVisualizer = (function () {
  let audioEl = null;
  let ctx = null;
  let analyser = null;
  let source = null; // MediaStreamSource from captureStream() – owned here
  let captureStream = null;
  let captureAddTrackHandler = null;
  let tapped = false; // analyser hangs on the engine source instead
  let engine = null; // { source, level, makeup, gain, limiter }
  const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const output = { gain: 1, normalize: false, bass: 0, treble: 0, eqEnabled: false, eq: Array(10).fill(0), karaoke: false, karaokeAmount: 0.75 };
  // Fullscreen drawing is deliberately capped: 60 fps at device pixel ratio 2
  // with large blur shadows was by far the biggest GPU cost of the player.
  const performance = { maxFps: 24, maxPixelRatio: 1, detail: 0.8, shadow: 0.55, idleMotion: true };
  // 2.15: the window is not the active one and the user wants nothing drawn then.
  let suspended = false;
  let freq = null;
  let wave = null;
  let enabled = false;
  // A plugin (e.g. the OBS visualizer) can ask for the spectrum while the
  // on-screen visualizer is switched off. It then owns the analyser tap.
  let watching = false;
  const watchers = new Set(); // 'plugin' (OBS etc.), 'silence' (silence guard)
  let raf = 0; // > 0 = animation frame, -1 = waiting on frameTimer
  let frameTimer = 0;
  let restSince = 0;
  let lastDraw = 0;
  let lastDrawDelta = 0;
  let energy = 0;
  let bassLevel = 0;
  let peak = 0;
  let colorA = [91, 140, 255];
  let colorB = [53, 224, 192];
  const targets = new Map(); // canvas -> { style, anchor, bars }
  const frameListeners = new Set();

  function ensureContext() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      // Keep the spectrum responsive enough to read in the small player bar.
      analyser.smoothingTimeConstant = 0.65;
      analyser.minDecibels = -90;
      analyser.maxDecibels = -18;
      freq = new Uint8Array(analyser.frequencyBinCount);
      wave = new Uint8Array(analyser.fftSize);
      // Windows may suspend/interrupt the context (output device changed, e.g.
      // Wave Link or Bluetooth) – wake it up again while music plays.
      ctx.addEventListener('statechange', () => {
        // Only wake up while something really needs the context. A deliberate
        // suspend (visualizer and plugins off, no audio chain) must stick.
        if (ctx.state !== 'running' && (enabled || watching || engine) && audioEl && !audioEl.paused) {
          ctx.resume().catch(() => {});
        }
      });
    }
    // "suspended" and Windows' "interrupted" both need a nudge; a deliberate
    // suspend only happens while nothing needs the context (setEnabled/setWatching).
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  function disconnectSource() {
    if (captureStream && captureAddTrackHandler) {
      captureStream.removeEventListener('addtrack', captureAddTrackHandler);
    }
    captureStream = null;
    captureAddTrackHandler = null;
    if (tapped && engine) {
      try {
        engine.source.disconnect(analyser);
      } catch {
        /* ignore */
      }
    }
    tapped = false;
    if (!source) return;
    try {
      source.disconnect();
    } catch {
      /* ignore */
    }
    source = null;
  }

  function connect() {
    if (!(enabled || watching) || !audioEl) return;
    if (engine) {
      ensureContext();
      if (tapped) return;
      disconnectSource();
      try {
        engine.source.connect(analyser);
        tapped = true;
      } catch {
        tapped = false;
      }
      return;
    }
    if (!audioEl.getAttribute('src')) return;
    ensureContext();
    disconnectSource();

    let stream = null;
    try {
      stream = audioEl.captureStream ? audioEl.captureStream() : null;
    } catch (error) {
      stream = null;
      // "Cannot capture from element with cross-origin data": the stream was
      // redirected to another server. app.js then loads the target directly.
      if (error && error.name === 'SecurityError') notifyRestricted();
    }
    if (!stream) return;
    captureStream = stream;

    const hook = () => {
      if (!stream.getAudioTracks().some((track) => track.readyState === 'live')) return false;
      try {
        source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);
      } catch {
        source = null;
        return false;
      }
      return true;
    };

    if (!hook()) {
      captureAddTrackHandler = () => {
        if (!hook()) return;
        stream.removeEventListener('addtrack', captureAddTrackHandler);
        captureAddTrackHandler = null;
      };
      stream.addEventListener('addtrack', captureAddTrackHandler);
    }
  }

  // Analysis refused because of cross-origin data (count for the diagnosis).
  let restrictedCount = 0;
  const restrictedListeners = new Set();
  function notifyRestricted() {
    restrictedCount += 1;
    restrictedListeners.forEach((listener) => {
      try {
        listener();
      } catch {
        /* ignore */
      }
    });
  }

  function attach(audio) {
    audioEl = audio;
    audio.addEventListener('playing', connect);
    audio.addEventListener('emptied', () => {
      if (!engine) disconnectSource();
    });
    // With the engine the sound itself runs through the context – keep it awake.
    audio.addEventListener('play', () => {
      if (engine && ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
      // The loop may sleep while paused (no idle motion): start it again.
      wake();
    });
  }

  /* ---------------------------------------------------------------- *
   * Output engine
   * ---------------------------------------------------------------- */

  function buildEngine() {
    if (engine || !audioEl) return engine;
    ensureContext();
    try {
      const src = ctx.createMediaElementSource(audioEl);
      const level = ctx.createDynamicsCompressor();
      const makeup = ctx.createGain();
      const gain = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      // Tone: low shelf (bass) and high shelf (treble), flat at 0 dB.
      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 120;
      const treble = ctx.createBiquadFilter();
      treble.type = 'highshelf';
      treble.frequency.value = 7500;
      const eqFilters = EQ_FREQUENCIES.map((frequency) => {
        const filter = ctx.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = frequency;
        filter.Q.value = 1.1;
        filter.gain.value = 0;
        return filter;
      });
      // Karaoke (2.12): channel splitter, right channel inverted, L − R removes
      // whatever both channels share (the voice in the middle). A lowpass on
      // the original keeps the bass below ~150 Hz, and a dry/wet crossfade
      // blends smoothly. Off = dry at 1, wet at 0 (nothing is rewired).
      const karaokeDry = ctx.createGain();
      const karaokeWet = ctx.createGain();
      karaokeWet.gain.value = 0;
      const karaokeBass = ctx.createGain();
      karaokeBass.gain.value = 0;
      const splitter = ctx.createChannelSplitter(2);
      const left = ctx.createGain();
      const right = ctx.createGain();
      right.gain.value = -1;
      const karaokeSum = ctx.createGain();
      const karaokeLow = ctx.createBiquadFilter();
      karaokeLow.type = 'lowpass';
      karaokeLow.frequency.value = 150;
      karaokeLow.Q.value = 0.7;
      const dryAnalyser = ctx.createAnalyser();
      dryAnalyser.fftSize = 1024;
      const wetAnalyser = ctx.createAnalyser();
      wetAnalyser.fftSize = 1024;
      src.connect(karaokeDry);
      src.connect(splitter);
      splitter.connect(left, 0);
      splitter.connect(right, 1);
      left.connect(karaokeSum);
      right.connect(karaokeSum);
      src.connect(karaokeLow);
      karaokeLow.connect(karaokeBass);
      karaokeBass.connect(karaokeSum);
      karaokeSum.connect(karaokeWet);
      karaokeDry.connect(dryAnalyser);
      karaokeWet.connect(wetAnalyser);
      karaokeDry.connect(bass);
      karaokeWet.connect(bass);
      bass.connect(treble);
      let previous = treble;
      eqFilters.forEach((filter) => {
        previous.connect(filter);
        previous = filter;
      });
      previous.connect(level);
      level.connect(makeup);
      makeup.connect(gain);
      gain.connect(limiter);
      // Output meter after the limiter (karaoke smoke + mono hint).
      const outAnalyser = ctx.createAnalyser();
      outAnalyser.fftSize = 1024;
      limiter.connect(outAnalyser);
      outAnalyser.connect(ctx.destination);
      engine = {
        source: src,
        bass,
        treble,
        eqFilters,
        level,
        makeup,
        gain,
        limiter,
        outAnalyser,
        karaoke: { dry: karaokeDry, wet: karaokeWet, bass: karaokeBass, sum: karaokeSum, low: karaokeLow, dryAnalyser, wetAnalyser },
      };
      applyKaraoke();
    } catch {
      engine = null;
      return null;
    }
    // The captureStream tap is no longer needed – analyse the engine source.
    disconnectSource();
    if (enabled || watching) connect();
    return engine;
  }

  function applyKaraoke() {
    if (!engine || !engine.karaoke || !ctx) return;
    const rules = typeof window !== 'undefined' ? window.CMKaraoke : null;
    const amount = output.karaoke
      ? rules
        ? rules.clampAmount(output.karaokeAmount)
        : Math.min(1, Math.max(0, Number(output.karaokeAmount) || 0.75))
      : 0;
    const blend = rules ? rules.blend(amount) : { dry: 1 - amount, wet: amount, bass: amount * 0.9 };
    const now = ctx.currentTime;
    const stage = engine.karaoke;
    stage.dry.gain.setTargetAtTime(blend.dry, now, 0.08);
    stage.wet.gain.setTargetAtTime(blend.wet, now, 0.08);
    stage.bass.gain.setTargetAtTime(blend.bass, now, 0.08);
  }

  /**
   * Karaoke mode (2.12): builds the audio chain when it does not exist yet
   * (like the EQ), then crossfades to the L − R signal. Returns true when the
   * engine carries the sound.
   */
  function setKaraoke(on, amount) {
    output.karaoke = Boolean(on);
    if (amount !== undefined && Number.isFinite(Number(amount))) {
      output.karaokeAmount = Math.min(1, Math.max(0, Number(amount)));
    }
    if (output.karaoke && !engine) buildEngine();
    applyKaraoke();
    return Boolean(engine);
  }

  function rmsOf(node) {
    if (!node) return 0;
    const buffer = new Float32Array(node.fftSize);
    node.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let index = 0; index < buffer.length; index += 1) sum += buffer[index] * buffer[index];
    return Math.sqrt(sum / buffer.length);
  }

  // What the karaoke stage sees right now (for the mono hint and the smoke).
  function karaokeLevels() {
    if (!engine || !engine.karaoke) return { dry: 0, wet: 0, out: 0 };
    return {
      dry: Number(rmsOf(engine.karaoke.dryAnalyser).toFixed(4)),
      wet: Number(rmsOf(engine.karaoke.wetAnalyser).toFixed(4)),
      out: Number(rmsOf(engine.outAnalyser).toFixed(4)),
    };
  }

  function outputSignal() {
    if (!engine || !engine.outAnalyser) return 0;
    return Number(rmsOf(engine.outAnalyser).toFixed(4));
  }

  function applyOutput() {
    if (!engine) return;
    const now = ctx.currentTime;
    engine.bass.gain.setTargetAtTime(output.bass, now, 0.05);
    engine.treble.gain.setTargetAtTime(output.treble, now, 0.05);
    engine.eqFilters.forEach((filter, index) => {
      filter.gain.setTargetAtTime(output.eqEnabled ? output.eq[index] : 0, now, 0.04);
    });
    engine.gain.gain.setTargetAtTime(output.gain, now, 0.02);
    const { level, makeup } = engine;
    if (output.normalize) {
      // Gentle levelling: loud masters come down a little, quiet ones up.
      level.threshold.value = -26;
      level.knee.value = 12;
      level.ratio.value = 3;
      level.attack.value = 0.012;
      level.release.value = 0.35;
      makeup.gain.setTargetAtTime(1.9, now, 0.05);
    } else {
      level.threshold.value = 0;
      level.knee.value = 0;
      level.ratio.value = 1;
      makeup.gain.setTargetAtTime(1, now, 0.05);
    }
  }

  /**
   * gain: linear output gain (may be > 1), normalize: levelling on/off,
   * want: build the engine if it does not exist yet.
   * Returns true when the engine carries the sound (element volume must
   * then stay at 1 – the gain is applied here).
   */
  function setOutput(options = {}) {
    if (Number.isFinite(options.gain)) output.gain = Math.max(0, Math.min(3, options.gain));
    if (typeof options.normalize === 'boolean') output.normalize = options.normalize;
    if (Number.isFinite(options.bass)) output.bass = Math.max(-12, Math.min(12, options.bass));
    if (Number.isFinite(options.treble)) output.treble = Math.max(-12, Math.min(12, options.treble));
    if (typeof options.eqEnabled === 'boolean') output.eqEnabled = options.eqEnabled;
    if (Array.isArray(options.eq)) output.eq = normalizeEq(options.eq);
    if (options.want && !engine) buildEngine();
    applyOutput();
    return Boolean(engine);
  }

  function normalizeEq(gains) {
    return EQ_FREQUENCIES.map((_frequency, index) => {
      const value = Number(gains[index]);
      return Number.isFinite(value) ? Math.max(-12, Math.min(12, value)) : 0;
    });
  }

  function setEq(gains) {
    if (!Array.isArray(gains) || gains.length !== EQ_FREQUENCIES.length) return false;
    output.eq = normalizeEq(gains);
    if (output.eqEnabled && !engine) buildEngine();
    applyOutput();
    return Boolean(engine);
  }

  function setPerformance(options = {}) {
    if (Number.isFinite(options.maxFps)) performance.maxFps = Math.max(5, Math.min(60, options.maxFps));
    if (Number.isFinite(options.maxPixelRatio)) performance.maxPixelRatio = Math.max(0.3, Math.min(2, options.maxPixelRatio));
    if (typeof options.idleMotion === 'boolean') performance.idleMotion = options.idleMotion;
    if (Number.isFinite(options.detail)) performance.detail = Math.max(0.25, Math.min(1, options.detail));
    if (Number.isFinite(options.shadow)) performance.shadow = Math.max(0, Math.min(1, options.shadow));
    // Force the next frame to re-fit (and apply a lower internal resolution).
    targets.forEach((target, canvas) => {
      canvas.width = 0;
      canvas.height = 0;
      targetDots(target);
    });
    return { ...performance };
  }

  function targetDots(target) {
    if (target && Array.isArray(target.dots)) target.dots.length = Math.min(target.dots.length, Math.round(120 * performance.detail));
  }

  function setEnabled(on) {
    enabled = Boolean(on);
    if (enabled) {
      connect();
      // A pending frame may never fire (background throttling, returned from
      // sleep). Reset it so the loop really starts again.
      cancelFrame();
      loop();
    } else {
      // Keep the analyser alive while a plugin is reading the spectrum.
      if (!watching) {
        disconnectSource();
        if (ctx && ctx.state === 'running' && !engine) ctx.suspend().catch(() => {});
      }
      cancelFrame();
      targets.forEach((_target, canvas) => clearCanvas(canvas));
    }
  }

  // Analyse without drawing anything on screen – for plugins and the silence
  // guard. Each reason switches itself on/off; the tap stays while any needs it.
  function setWatching(on, reason = 'plugin') {
    if (on) watchers.add(String(reason));
    else watchers.delete(String(reason));
    const next = watchers.size > 0;
    if (next === watching) return;
    watching = next;
    if (watching) {
      connect();
    } else if (!enabled) {
      disconnectSource();
      if (ctx && ctx.state === 'running' && !engine) ctx.suspend().catch(() => {});
    }
  }

  // Log-spaced spectrum for plugins, normalised to 0..1.
  function spectrum(count) {
    const size = Math.max(8, Math.min(64, Math.round(Number(count)) || 32));
    // The FFT buffer must be fresh even when the drawing loop is throttled in
    // the background or its pending frame never fires (OBS overlay, plugins).
    // A stale timestamp is as good as no loop at all.
    const now = window.performance.now();
    if (!raf || !analyserAt || now - analyserAt > 250) sampleNow();
    return bands(size);
  }

  // Reads the analyser once and updates the smoothed bass level (used when
  // no animation loop is running).
  function sampleNow() {
    const now = window.performance.now();
    if (!analyser || !(source || tapped)) {
      // The overlay/plugin path has no drawing loop – recover a lost tap here.
      watchdog(now);
      return false;
    }
    analyser.getByteFrequencyData(freq);
    analyser.getByteTimeDomainData(wave);
    // Keep the same timestamps the drawing loop maintains, so spectrum() can
    // tell stale samples from fresh ones without a running rAF.
    noteSilence(now);
    watchdog(now);
    let bass = 0;
    for (let k = 1; k < 10; k += 1) bass += freq[k];
    const level = bass / 9 / 255;
    bassLevel += (level - bassLevel) * (level > bassLevel ? 0.24 : 0.08);
    return true;
  }

  function register(canvas, options = {}) {
    if (!canvas) return;
    targets.set(canvas, {
      style: options.style || 'bars',
      anchor: options.anchor || null,
      mini: Boolean(options.mini),
      reach: Math.max(0, Math.min(0.4, Number(options.reach) || 0)),
      simulate: Boolean(options.simulate),
      levels: [],
    });
    if (enabled) wake();
  }

  function setStyle(canvas, style) {
    const target = targets.get(canvas);
    if (target) target.style = style;
  }

  function setColors(a, b) {
    if (Array.isArray(a) && a.length === 3) colorA = a;
    if (Array.isArray(b) && b.length === 3) colorB = b;
  }

  // `when` (optional) says whether the listener needs frames right now – a
  // listener that is always registered must not keep the loop awake forever.
  const listenerWhen = new Map();
  function onFrame(listener, when) {
    frameListeners.add(listener);
    if (typeof when === 'function') listenerWhen.set(listener, when);
    return () => {
      frameListeners.delete(listener);
      listenerWhen.delete(listener);
    };
  }

  function listenersAwake() {
    for (const listener of frameListeners) {
      const when = listenerWhen.get(listener);
      try {
        if (!when || when()) return true;
      } catch {
        /* a broken predicate counts as "not needed" */
      }
    }
    return false;
  }

  function clearCanvas(canvas) {
    const g = canvas.getContext('2d');
    if (g) g.clearRect(0, 0, canvas.width, canvas.height);
  }

  function visible(canvas) {
    if (!canvas.isConnected || canvas.offsetParent === null || canvas.clientWidth <= 0) return false;
    // Hidden window: the canvas does not need new frames. The audio analysis
    // (spectrum/level for lyrics and plugins) keeps working without drawing.
    if (document.hidden || suspended) return false;
    // The fullscreen lyric stage covers the visualizer with opacity 0; that
    // canvas is still in layout, so stop drawing it until the stage closes.
    if (canvas.closest('.lyrics-stage')) return false;
    return true;
  }

  function fit(canvas) {
    const ratio = Math.max(0.5, Math.min(performance.maxPixelRatio, window.devicePixelRatio || 1));
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return ratio;
  }

  const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

  // Large shadow blurs are expensive to redraw every frame; the performance
  // profile scales them down (or removes them completely in saver mode).
  function shadow(radius, ratio) {
    return Math.max(0, radius * ratio * performance.shadow);
  }

  // Log-spaced band levels (0..1) from the FFT, 30 Hz – 16 kHz.
  function bands(count) {
    const out = new Array(count).fill(0);
    if (!(source || tapped) || !freq) return out;

    const nyquist = ctx.sampleRate / 2;
    const binHz = nyquist / freq.length;
    const lo = Math.log(30);
    const hi = Math.log(16000);

    for (let i = 0; i < count; i += 1) {
      const from = Math.exp(lo + ((hi - lo) * i) / count);
      const to = Math.exp(lo + ((hi - lo) * (i + 1)) / count);
      const a = Math.max(1, Math.floor(from / binHz));
      const b = Math.max(a + 1, Math.ceil(to / binHz));
      let sum = 0;
      for (let k = a; k < b && k < freq.length; k += 1) sum += freq[k];
      const value = sum / (b - a) / 255;
      // gentle lift for the highs, which are naturally quieter
      // A perceptual lift makes quieter masters visibly react without clipping
      // the high-energy bands.
      out[i] = Math.min(1, Math.pow(value, 0.8) * (0.9 + (i / count) * 0.55));
    }
    return out;
  }

  function smooth(target, levels) {
    const prev = target.levels;
    target.levels = levels.map((value, i) => {
      const old = prev[i] || 0;
      return value > old ? old + (value - old) * 0.6 : old + (value - old) * 0.18;
    });
    return target.levels;
  }

  function idleLevels(count, t) {
    // Keep the idle motion visible if a remote stream restricts audio capture.
    return Array.from({ length: count }, (_, i) => 0.09 + 0.08 * Math.sin(t / 600 + i * 0.45));
  }

  // Etwas lebendigere Ersatzdarstellung für den großen TV-Ring, wenn Android
  // keine Tonspur zum Analysieren freigibt (captureStream). Rein visuell.
  function stagedIdle(count, t) {
    return Array.from({ length: count }, (_, i) => {
      const low = Math.max(0, 1 - i / (count * 0.62));
      const beat = 0.5 + 0.5 * Math.sin(t / 1300);
      const wave = 0.5 + 0.5 * Math.sin(t / 430 + i * 0.62);
      const shimmer = 0.5 + 0.5 * Math.sin(t / 190 + i * 2.1);
      const value =
        0.1 +
        low * 0.5 * (0.35 + 0.65 * beat) +
        wave * (0.12 + low * 0.22) +
        shimmer * 0.09;
      return Math.max(0.04, Math.min(1, value));
    });
  }

  // Mirror: the spectrum grows from the middle line up and down, low tones in the centre.
  function drawMirror(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    const half = target.mini ? 9 : Math.max(16, Math.min(48, Math.floor(width / (28 * ratio))));
    const levels = smooth(target, source || tapped ? bands(half) : idleLevels(half, t));
    g.clearRect(0, 0, width, height);
    const mid = target.mini ? height / 2 : height * 0.5;
    const gap = (target.mini ? 2 : 4) * ratio;
    const barWidth = (width / 2 - gap * half) / half;
    const maxHeight = target.mini ? height / 2 : height * 0.22;
    if (!target.mini) {
      g.shadowColor = rgba(colorA, 0.5);
      g.shadowBlur = shadow(22, ratio);
    }
    levels.forEach((level, i) => {
      const h = Math.max(1.5 * ratio, level * maxHeight);
      const gradient = g.createLinearGradient(0, mid - h, 0, mid + h);
      gradient.addColorStop(0, rgba(colorB, 0.15));
      gradient.addColorStop(0.5, rgba(colorA, target.mini ? 0.95 : 0.8));
      gradient.addColorStop(1, rgba(colorB, 0.15));
      g.fillStyle = gradient;
      [width / 2 + gap / 2 + i * (barWidth + gap), width / 2 - gap / 2 - (i + 1) * (barWidth + gap) + gap].forEach((x) => {
        g.beginPath();
        const r = Math.min(barWidth / 2, 5 * ratio);
        if (g.roundRect) g.roundRect(x, mid - h, barWidth, h * 2, r);
        else g.rect(x, mid - h, barWidth, h * 2);
        g.fill();
      });
    });
    g.shadowBlur = 0;
  }

  // Particles: glowing dots rise with the music – more and faster on loud parts.
  function drawParticles(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    const levels = smooth(target, source || tapped ? bands(24) : idleLevels(24, t));
    const loud = levels.reduce((sum, value) => sum + value, 0) / levels.length;
    const dots = target.dots || (target.dots = []);
    const now = t / 1000;
    const dt = Math.min(0.05, target.lastT ? now - target.lastT : 0.016);
    target.lastT = now;
    const spawn = (target.mini ? 1 : 3) + Math.round((loud * (target.mini ? 4 : 14) + energy * (target.mini ? 2 : 10)) * performance.detail);
    const maxDots = target.mini ? 60 : Math.round(420 * performance.detail);
    for (let k = 0; k < spawn && dots.length < maxDots; k += 1) {
      const band = Math.floor(Math.random() * levels.length);
      dots.push({
        x: ((band + Math.random()) / levels.length) * width,
        y: height + 4 * ratio,
        vy: (40 + levels[band] * 260 + Math.random() * 40) * ratio * (target.mini ? 0.35 : 1),
        vx: (Math.random() - 0.5) * 30 * ratio,
        r: (1 + Math.random() * 2.6 + levels[band] * 3) * ratio * (target.mini ? 0.6 : 1),
        life: 0,
        mix: Math.random(),
      });
    }
    g.clearRect(0, 0, width, height);
    g.globalCompositeOperation = 'lighter';
    for (let i = dots.length - 1; i >= 0; i -= 1) {
      const dot = dots[i];
      dot.life += dt;
      dot.y -= dot.vy * dt;
      dot.x += dot.vx * dt + Math.sin(now * 2 + dot.mix * 6) * 0.3 * ratio;
      const fade = 1 - (height - dot.y) / (height * (target.mini ? 1 : 0.85));
      if (dot.y < -10 || fade <= 0) {
        dots.splice(i, 1);
        continue;
      }
      const color = dot.mix < 0.5 ? colorA : colorB;
      g.fillStyle = rgba(color, Math.max(0, Math.min(1, fade)) * 0.85);
      g.beginPath();
      g.arc(dot.x, dot.y, dot.r * (1 + energy * 0.6), 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }

  function drawBars(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    const count = target.mini ? 18 : Math.max(32, Math.min(96, Math.floor(width / (14 * ratio))));
    const levels = smooth(target, source || tapped ? bands(count) : idleLevels(count, t));
    g.clearRect(0, 0, width, height);

    const gap = (target.mini ? 2 : 4) * ratio;
    const barWidth = (width - gap * (count - 1)) / count;
    // A canvas narrower than its gaps (hidden or still laying out) has no
    // room for bars; roundRect would throw on the negative radius.
    if (!(barWidth > 0)) return;
    const maxHeight = target.mini ? height : height * 0.36;
    const gradient = g.createLinearGradient(0, height, 0, height - maxHeight);
    gradient.addColorStop(0, rgba(colorA, target.mini ? 0.9 : 0.7));
    gradient.addColorStop(0.65, rgba(colorB, target.mini ? 0.9 : 0.45));
    gradient.addColorStop(1, rgba(colorB, target.mini ? 0.9 : 0.05));
    g.fillStyle = gradient;

    if (!target.mini) {
      g.shadowColor = rgba(colorB, 0.45);
      g.shadowBlur = shadow(18, ratio);
    }

    levels.forEach((level, i) => {
      const h = Math.max(2 * ratio, level * maxHeight);
      const x = i * (barWidth + gap);
      const y = height - h;
      const r = Math.min(barWidth / 2, 6 * ratio);
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, barWidth, h, [r, r, 1, 1]);
      else g.rect(x, y, barWidth, h);
      g.fill();
    });
    g.shadowBlur = 0;
  }

  function drawRadial(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    g.clearRect(0, 0, width, height);

    let cx = width / 2;
    let cy = height / 2;
    let radius = Math.min(width, height) * 0.22;
    if (target.anchor && target.anchor.isConnected) {
      const box = target.anchor.getBoundingClientRect();
      // A hidden anchor (lyrics focus hides the cover) is connected but has no
      // box – keep the centre fallback instead of collapsing into the corner.
      if (box.width > 0 && box.height > 0) {
        const host = canvas.getBoundingClientRect();
        cx = (box.left + box.width / 2 - host.left) * ratio;
        cy = (box.top + box.height / 2 - host.top) * ratio;
        radius = (Math.max(box.width, box.height) / 2) * ratio * 1.08;
      }
    }

    const count = 120;
    const levels = smooth(
      target,
      source || tapped
        ? bands(count / 2)
        : target.simulate
          ? stagedIdle(count / 2, t)
          : idleLevels(count / 2, t)
    );
    const mirrored = levels.concat(levels.slice().reverse());
    const reach = Math.min(width, height) * (target.reach > 0 ? target.reach : 0.15);

    g.lineCap = 'round';
    g.shadowColor = rgba(colorB, 0.55);
    g.shadowBlur = shadow(22, ratio);

    mirrored.forEach((level, i) => {
      const angle = (i / mirrored.length) * Math.PI * 2 - Math.PI / 2 + t / 9000;
      const inner = radius + 6 * ratio;
      const outer = inner + 4 * ratio + level * reach * (1 + energy * 0.4);
      const mix = i / mirrored.length;
      const color = [0, 1, 2].map((k) => Math.round(colorA[k] + (colorB[k] - colorA[k]) * Math.abs(mix * 2 - 1)));
      g.strokeStyle = rgba(color, 0.55 + level * 0.45);
      g.lineWidth = Math.max(2 * ratio, ((Math.PI * 2 * inner) / mirrored.length) * 0.55);
      g.beginPath();
      g.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      g.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      g.stroke();
    });
    g.shadowBlur = 0;
  }

  function drawWave(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    g.clearRect(0, 0, width, height);

    const mid = height * 0.84;
    const amp = height * 0.11;
    const layers = [
      { color: colorA, alpha: 0.35, scale: 1.25, offset: 0 },
      { color: colorB, alpha: 0.9, scale: 1, offset: 0 },
    ];

    g.lineJoin = 'round';
    const samples = (source || tapped) && wave ? wave : null;
    const length = samples ? samples.length : 1024;
    layers.forEach((layer, layerIndex) => {
      g.beginPath();
      const step = Math.max(1, Math.floor(length / 512));
      for (let i = 0, x = 0; i < length; i += step) {
        const value = samples
          ? (samples[i] - 128) / 128
          : Math.sin(t / 500 + i / 40 + layerIndex) * 0.04;
        x = (i / (length - 1)) * width;
        const y = mid + value * amp * layer.scale * (1 + energy * 0.6);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokeStyle = rgba(layer.color, layer.alpha);
      g.lineWidth = (layerIndex ? 2.5 : 6) * ratio;
      g.shadowColor = rgba(layer.color, 0.6);
      g.shadowBlur = shadow(20, ratio);
      g.stroke();
    });
    g.shadowBlur = 0;
  }

  /* --- 2.12 extras: spiral, pixel EQ, wave ring, starfield, ice crystal --- */

  const live = () => Boolean(source || tapped);
  const mixColor = (a, b, p) => [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * p));

  // Centre and radius like drawRadial: around the cover when there is one.
  function centerOf(canvas, target, ratio) {
    const { width, height } = canvas;
    let cx = width / 2;
    let cy = height / 2;
    let radius = Math.min(width, height) * 0.16;
    if (target.anchor && target.anchor.isConnected) {
      const box = target.anchor.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) {
        const host = canvas.getBoundingClientRect();
        cx = (box.left + box.width / 2 - host.left) * ratio;
        cy = (box.top + box.height / 2 - host.top) * ratio;
        radius = (Math.max(box.width, box.height) / 2) * ratio;
      }
    }
    return { cx, cy, radius };
  }

  // Spiral: dots on an Archimedean spiral, low tones inside, turning slowly.
  function drawSpiral(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    g.clearRect(0, 0, width, height);
    const { cx, cy, radius } = centerOf(canvas, target, ratio);
    const count = 96;
    const levels = smooth(target, live() ? bands(count) : idleLevels(count, t));
    const outer = Math.max(radius + 40 * ratio, Math.min(width, height) * 0.48);
    const spin = t / 7000;
    g.shadowColor = rgba(colorB, 0.5);
    g.shadowBlur = shadow(16, ratio);
    levels.forEach((level, i) => {
      const p = i / count;
      const angle = spin + p * 2.6 * Math.PI * 2;
      const distance = radius + 12 * ratio + p * (outer - radius);
      const size = (1.5 + level * 12 * (1 + energy * 0.5)) * ratio;
      g.fillStyle = rgba(mixColor(colorA, colorB, p), 0.35 + level * 0.65);
      g.beginPath();
      g.arc(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, size, 0, Math.PI * 2);
      g.fill();
    });
    g.shadowBlur = 0;
  }

  // Retro pixel EQ: stacked square blocks with falling peak caps.
  function drawPixel(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    g.clearRect(0, 0, width, height);
    const count = Math.max(16, Math.min(48, Math.floor(width / (26 * ratio))));
    const levels = smooth(target, live() ? bands(count) : idleLevels(count, t));
    const rows = 14;
    const cell = width / count;
    const gap = Math.max(1, Math.round(cell * 0.18));
    const block = Math.min(cell - gap, (height * 0.42) / rows - gap);
    if (!(block > 1)) return;
    const peaks = target.peaks || (target.peaks = []);
    levels.forEach((level, i) => {
      const lit = Math.round(level * rows);
      const x = i * cell + gap / 2;
      for (let row = 0; row < lit; row += 1) {
        const p = row / (rows - 1);
        g.fillStyle = rgba(p > 0.82 ? [255, 236, 170] : mixColor(colorA, colorB, p), 0.9);
        g.fillRect(x, height - (row + 1) * (block + gap), block, block);
      }
      peaks[i] = Math.max(lit, (peaks[i] || 0) - 0.18);
      const cap = Math.round(peaks[i]);
      if (cap > 0) {
        g.fillStyle = rgba(colorB, 0.95);
        g.fillRect(x, height - (cap + 1) * (block + gap), block, Math.max(2, block * 0.35));
      }
    });
  }

  // Wave ring: a closed, breathing outline around the cover (two layers).
  function drawRing(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    g.clearRect(0, 0, width, height);
    const { cx, cy, radius } = centerOf(canvas, target, ratio);
    const count = 72;
    const levels = smooth(target, live() ? bands(count / 2) : idleLevels(count / 2, t));
    const all = levels.concat(levels.slice().reverse());
    const reach = Math.min(width, height) * 0.14;
    [
      { color: colorA, alpha: 0.28, scale: 1.25, line: 10, fill: true },
      { color: colorB, alpha: 0.95, scale: 1, line: 3, fill: false },
    ].forEach((layer, index) => {
      g.beginPath();
      all.forEach((level, i) => {
        const angle = (i / all.length) * Math.PI * 2 - Math.PI / 2 + (index ? -1 : 1) * (t / 11000);
        const r = radius + 14 * ratio + level * reach * layer.scale * (1 + energy * 0.35);
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
      g.lineJoin = 'round';
      g.shadowColor = rgba(layer.color, 0.6);
      g.shadowBlur = shadow(18, ratio);
      if (layer.fill) {
        g.fillStyle = rgba(layer.color, layer.alpha * 0.5);
        g.fill();
      }
      g.strokeStyle = rgba(layer.color, layer.alpha);
      g.lineWidth = layer.line * ratio;
      g.stroke();
    });
    g.shadowBlur = 0;
  }

  // Starfield: stars rush outwards from the middle – faster when it is loud.
  function drawStarfield(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    const levels = smooth(target, live() ? bands(16) : idleLevels(16, t));
    const loud = levels.reduce((sum, value) => sum + value, 0) / levels.length;
    const now = t / 1000;
    const dt = Math.min(0.05, target.lastT ? now - target.lastT : 0.016);
    target.lastT = now;
    const stars = target.stars || (target.stars = []);
    const wanted = Math.round(220 * performance.detail);
    while (stars.length < wanted) stars.push({ a: Math.random() * Math.PI * 2, d: Math.random() * 0.9 + 0.02, s: 0.4 + Math.random() * 0.6 });
    const cx = width / 2;
    const cy = height / 2;
    const span = Math.hypot(cx, cy);
    const speed = 0.08 + loud * 0.9 + energy * 0.8;
    g.clearRect(0, 0, width, height);
    g.lineCap = 'round';
    stars.forEach((star) => {
      const before = star.d;
      star.d += star.d * speed * star.s * dt * 2.2 + 0.002;
      if (star.d > 1.1) {
        star.a = Math.random() * Math.PI * 2;
        star.d = 0.02 + Math.random() * 0.05;
        return;
      }
      const x1 = cx + Math.cos(star.a) * before * span;
      const y1 = cy + Math.sin(star.a) * before * span;
      const x2 = cx + Math.cos(star.a) * star.d * span;
      const y2 = cy + Math.sin(star.a) * star.d * span;
      const color = star.s > 0.75 ? colorB : star.s > 0.55 ? colorA : [235, 240, 255];
      g.strokeStyle = rgba(color, Math.min(1, 0.2 + star.d));
      g.lineWidth = (0.6 + star.d * 2.6) * ratio;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    });
  }

  // Ice crystal (winter extra): a six-armed snowflake whose branches follow
  // the spectrum, slowly turning around the cover.
  function drawCrystal(canvas, target, t, ratio) {
    const g = canvas.getContext('2d');
    const { width, height } = canvas;
    g.clearRect(0, 0, width, height);
    const { cx, cy, radius } = centerOf(canvas, target, ratio);
    const levels = smooth(target, live() ? bands(10) : idleLevels(10, t));
    const arm = Math.max(radius * 0.6, Math.min(width, height) * 0.42 - radius);
    const ice = [225, 245, 255];
    g.lineCap = 'round';
    g.shadowColor = rgba(colorA, 0.65);
    g.shadowBlur = shadow(18, ratio);
    for (let k = 0; k < 6; k += 1) {
      const angle = (k / 6) * Math.PI * 2 + t / 16000;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const start = radius + 10 * ratio;
      const length = arm * (0.55 + levels[0] * 0.45 + energy * 0.15);
      g.strokeStyle = rgba(ice, 0.85);
      g.lineWidth = 3 * ratio;
      g.beginPath();
      g.moveTo(cx + ux * start, cy + uy * start);
      g.lineTo(cx + ux * (start + length), cy + uy * (start + length));
      g.stroke();
      for (let b = 1; b < levels.length; b += 1) {
        const at = start + (length * b) / levels.length;
        const branch = arm * 0.32 * levels[b] * (1 - b / (levels.length + 2));
        if (branch < 2 * ratio) continue;
        const bx = cx + ux * at;
        const by = cy + uy * at;
        g.strokeStyle = rgba(mixColor(ice, colorA, b / levels.length), 0.75);
        g.lineWidth = 2 * ratio;
        [-1, 1].forEach((side) => {
          const a2 = angle + side * (Math.PI / 3);
          g.beginPath();
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(a2) * branch, by + Math.sin(a2) * branch);
          g.stroke();
        });
      }
    }
    g.shadowBlur = 0;
  }

  const EXTRA_STYLES = { spiral: drawSpiral, pixel: drawPixel, ring: drawRing, starfield: drawStarfield, crystal: drawCrystal };

  // Watchdog: music plays but the analyser has been flat for a while (tap lost
  // after a device change or a stream rebuffer) – resume the context and tap again.
  let silentSince = 0;
  let lastRecover = 0;
  // A lost tap gets reconnected; if the data stays flat after repeated fresh
  // taps it is probably cross-origin data from a redirected media request
  // (Web Audio only delivers zeros). app.js then loads the target directly.
  let tapSrc = '';
  let flatTaps = 0;
  let restrictedSrc = '';
  // Separate from the recovery above: exact digital silence while analysing
  // (a stream that carries no audio). Read by app.js ("silence guard").
  let quietSince = 0;
  let analyserAt = 0;

  // Digital silence, measured in the time domain (the spectrum data is
  // smoothed and would take seconds to settle). Every 8th sample is enough:
  // silence means all of them sit exactly at 128. `wave` is fresh.
  function noteSilence(t) {
    analyserAt = t;
    let deviation = 0;
    for (let k = 0; k < wave.length; k += 8) {
      const distance = wave[k] > 128 ? wave[k] - 128 : 128 - wave[k];
      if (distance > deviation) deviation = distance;
    }
    if (deviation === 0 && audioEl && !audioEl.paused && !audioEl.ended) {
      if (!quietSince) quietSince = t;
    } else {
      quietSince = 0;
    }
  }
  function watchdog(t) {
    if (!audioEl || audioEl.paused || audioEl.ended || !audioEl.getAttribute('src')) {
      silentSince = 0;
      return;
    }
    // A new source starts a new recovery budget (a silent intro is not a
    // reason to replace the previous tap forever).
    const src = audioEl.currentSrc || audioEl.getAttribute('src') || '';
    if (src !== tapSrc) {
      tapSrc = src;
      flatTaps = 0;
      restrictedSrc = '';
      silentSince = 0;
    }
    let flat = !(source || tapped) || !ctx || ctx.state !== 'running';
    if (!flat) {
      let max = 0;
      for (let k = 0; k < 96; k += 1) if (freq[k] > max) max = freq[k];
      flat = max === 0;
    }
    if (!flat) {
      silentSince = 0;
      flatTaps = 0;
      return;
    }
    if (!silentSince) {
      silentSince = t;
      return;
    }
    if (t - silentSince < 1500 || t - lastRecover < 3000) return;
    lastRecover = t;
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    flatTaps += 1;
    // If captureStream has not produced an audio track yet, keep its addtrack
    // listener alive instead of replacing that stream before the track arrives.
    // A source that is there but flat is a lost tap - reconnect it. With the
    // audio chain the analyser hangs on the engine source, which needs its own
    // re-connect after a device change.
    if (flatTaps <= 3) {
      if (engine) {
        if (!tapped) connect();
      } else if (source || tapped || !captureAddTrackHandler) {
        connect();
      }
    }
    // Two fresh taps without any signal: the element is probably playing
    // cross-origin data (redirected CDN). Ask app.js for the target URL once
    // per source; harmless when there was no redirect.
    if (flatTaps >= 2 && src && src !== restrictedSrc) {
      restrictedSrc = src;
      notifyRestricted();
    }
  }

  // 2.15: ask for an animation frame only shortly before the next drawing is
  // due. A loop that asks for every vsync keeps the GPU awake at the display
  // rate (240 times a second on fast monitors) even when it draws 15 times.
  function requestFrame(tick, delay) {
    if (delay > 8) {
      raf = -1;
      frameTimer = setTimeout(() => {
        frameTimer = 0;
        raf = requestAnimationFrame(tick);
      }, delay - 4);
    } else {
      raf = requestAnimationFrame(tick);
    }
  }

  function cancelFrame() {
    if (frameTimer) clearTimeout(frameTimer);
    frameTimer = 0;
    if (raf > 0) cancelAnimationFrame(raf);
    raf = 0;
  }

  function loop() {
    if (raf || !enabled) return;

    const tick = (t) => {
      raf = 0;
      if (!enabled) return;

      const active = Array.from(targets.entries()).filter(([canvas]) => visible(canvas));
      // Sleep until register()/setEnabled()/wake()/play: nothing on screen and
      // no listener that needs a frame right now.
      if (!active.length && (suspended || !listenersAwake())) return;

      // Hard cap from the performance profile (5–60 fps). A frame up to 6 ms
      // early counts as on time (the timer wakes shortly before the frame).
      const frameInterval = 1000 / Math.max(1, performance.maxFps);
      if (t - lastDraw < frameInterval - 6) {
        requestFrame(tick, frameInterval - (t - lastDraw));
        return;
      }
      // Paused: a calm idle animation is enough even in high quality mode –
      // or none at all (2.15, Saver/custom): the bars settle for a moment,
      // then the loop sleeps until the next play/wake().
      const resting = !audioEl || audioEl.paused;
      restSince = resting ? restSince || t : 0;
      if (resting && energy < 0.01 && t - lastDraw < 120) {
        requestFrame(tick, 120 - (t - lastDraw));
        return;
      }
      if (lastDraw) lastDrawDelta = t - lastDraw;
      lastDraw = t;

      if ((source || tapped) && analyser) {
        analyser.getByteFrequencyData(freq);
        analyser.getByteTimeDomainData(wave);
        noteSilence(t);
        let bass = 0;
        for (let k = 1; k < 10; k += 1) bass += freq[k];
        const level = bass / 9 / 255;
        bassLevel += (level - bassLevel) * (level > bassLevel ? 0.24 : 0.08);
        peak = Math.max(level, peak * 0.96);
        const beat = peak > 0 ? Math.max(0, (level - peak * 0.72) / (peak * 0.28 + 0.001)) : 0;
        energy += (Math.min(1, beat) - energy) * 0.35;
      } else {
        energy *= 0.9;
        bassLevel *= 0.9;
      }
      watchdog(t);

      active.forEach(([canvas, target]) => {
        // One broken canvas must never stop the loop (the next frame is
        // only scheduled at the end of tick).
        try {
          const ratio = fit(canvas);
          if (target.style === 'radial') drawRadial(canvas, target, t, ratio);
          else if (target.style === 'wave') drawWave(canvas, target, t, ratio);
          else if (target.style === 'mirror') drawMirror(canvas, target, t, ratio);
          else if (target.style === 'particles') drawParticles(canvas, target, t, ratio);
          // The 2.12 styles are made for the big canvas; tiny ones get bars.
          else if (EXTRA_STYLES[target.style]) (target.mini ? drawBars : EXTRA_STYLES[target.style])(canvas, target, t, ratio);
          else drawBars(canvas, target, t, ratio);
        } catch {
          /* skip this canvas for this frame */
        }
      });

      frameListeners.forEach((listener) => {
        try {
          listener(energy, Boolean(source) || tapped);
        } catch {
          /* ignore */
        }
      });

      // Paused and no idle motion wanted: after the bars settled, this was the
      // last frame.
      if (resting && !performance.idleMotion && t - restSince > 1200) return;
      requestFrame(tick, frameInterval - (window.performance.now() - t));
    };

    raf = requestAnimationFrame(tick);
  }

  function wake() {
    if (!enabled) return;
    // Hidden windows may leave a scheduled frame that never fires; after a
    // short gap, drop it and start a fresh loop.
    if (raf && window.performance.now() - lastDraw < 500) return;
    cancelFrame();
    loop();
  }

  // Fit visible canvases right away (e.g. when a view becomes visible and the
  // next animation frame is delayed or the window is hidden).
  function refresh() {
    if (!enabled) return;
    targets.forEach((target, canvas) => {
      try {
        if (!canvas.isConnected || canvas.offsetParent === null || canvas.clientWidth <= 0) return;
        fit(canvas);
      } catch {
        /* skip this canvas */
      }
    });
    wake();
  }

  // 2.15: CleanMusic is not the active window and the user wants no drawing
  // then. The audio analysis (silence guard, plugins, lyrics) keeps working.
  function setSuspended(on) {
    const next = Boolean(on);
    if (next === suspended) return suspended;
    suspended = next;
    if (!suspended) wake();
    return suspended;
  }

  return {
    attach,
    setEnabled,
    isEnabled: () => enabled,
    isAnalysing: () => Boolean(source) || tapped,
    setOutput,
    setEq,
    setPerformance,
    performance: () => ({ ...performance, lastFrameDelta: Number(lastDrawDelta.toFixed(1)) }),
    eqFrequencies: () => EQ_FREQUENCIES.slice(),
    hasEngine: () => Boolean(engine),
    contextState: () => (ctx ? { state: ctx.state, sampleRate: ctx.sampleRate } : null),
    engineState: () =>
      engine
        ? {
            context: ctx.state,
            gain: output.gain,
            normalize: output.normalize,
            bass: Number(engine.bass.gain.value.toFixed(1)),
            treble: Number(engine.treble.gain.value.toFixed(1)),
            eq: engine.eqFilters.map((filter) => Number(filter.gain.value.toFixed(1))),
          }
        : null,
    register,
    setStyle,
    setColors,
    onFrame,
    setSuspended,
    suspended: () => suspended,
    wake,
    refresh,
    setWatching,
    onRestricted: (listener) => {
      if (typeof listener === 'function') restrictedListeners.add(listener);
    },
    restricted: () => restrictedCount,
    spectrum,
    energy: () => energy,
    level: () => bassLevel,
    // RMS of what the analyser hears right now (null = nothing connected).
    // Test only: drop the analyser tap as a lost device/stream would.
    _dropTap: () => {
      disconnectSource();
      return true;
    },
    // How long the analyser has been at exact digital silence while the
    // element plays (0 = audible, or nothing analysed right now). Only
    // trusted while the analyser is actually being read.
    // Without a drawing loop (visualizer off) the silence guard reads the
    // analyser here, on every timeupdate. Returns false when nothing is tapped.
    probeSilence: () => {
      if (!analyser || !(source || tapped)) return false;
      const t = window.performance.now();
      if (raf && t - analyserAt < 500) return true; // the drawing loop measures
      analyser.getByteTimeDomainData(wave);
      noteSilence(t);
      return true;
    },
    silentFor: () => {
      const now = window.performance.now();
      if (!quietSince || !analyserAt || now - analyserAt > 1500) return 0;
      return Math.max(0, now - quietSince);
    },
    signal: () => {
      if (!(source || tapped) || !analyser) return null;
      const buffer = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(buffer);
      let sum = 0;
      for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
      return Number(Math.sqrt(sum / buffer.length).toFixed(4));
    },
    // 2.12: karaoke mode and its meters.
    setKaraoke,
    karaokeLevels,
    outputSignal,
  };
})();
