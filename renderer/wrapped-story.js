'use strict';

/**
 * "Dein Jahr 2026" – the story itself (window.CMWrappedStory).
 *
 * A full-screen overlay with slides, a progress bar, tap/keys/hold to steer,
 * music and the share card. The numbers, the slide plan and the text choice
 * come from renderer/core/wrapped.js; app.js gathers the data, pauses the
 * player and opens the story with open(options).
 *
 * Music:
 *  - most slides: background music generated here with Web Audio (own
 *    AudioContext, no file, no licence question);
 *  - the top-song slides: the 30-second preview of one of your own top titles,
 *    streamed through a separate <audio> element exactly like normal playback –
 *    never recorded, never stored. There is no video export.
 *
 * Accessible and frugal: keyboard first, a live region names every slide,
 * prefers-reduced-motion only cross-fades, html[data-perf='saver'] drops the
 * moving shapes and blur (see wrapped.css). Timers use setInterval, so the
 * story also advances where requestAnimationFrame is throttled.
 */
(function () {
  const W = window.CMWrapped;
  const TICK = 60; // ms
  const HOLD_MS = 220; // pointer held this long = pause instead of tap
  const COUNT_MS = 1300; // count-up duration

  const esc = (value) =>
    String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

  const safeImage = (url) => (typeof url === 'string' && /^https:\/\/[^"'\s<>]+$/i.test(url) ? url : '');

  // 2.10: one small icon per side fact (only decoration, never the message).
  const FACT_ICONS = {
    repeat: '🔁',
    share: '💜',
    days: '🕒',
    month: '📅',
    first: '🚀',
    artists: '🎨',
    hour: '🌙',
    favorites: '❤️',
    playlist: '📼',
    last: '🎧',
    skips: '⏭️',
    source: '📻',
  };

  function lengthClass(text) {
    const size = String(text || '').length;
    if (size <= 8) return 's';
    if (size <= 16) return 'm';
    if (size <= 28) return 'l';
    return 'xl';
  }

  /* ------------------------------------------------------------------ *
   * Generated background music (Web Audio)
   * A four-bar loop in A minor (Am – F – C – G) at 108 BPM: pad, bass, a
   * plucked arpeggio through a small echo, kick/clap/hats. `energy` 0–3 adds
   * layers; duck() fades it out under a preview.
   * ------------------------------------------------------------------ */

  const BPM = 108;
  const CHORDS = [
    { root: 45, notes: [57, 60, 64] }, // Am
    { root: 41, notes: [57, 60, 65] }, // F
    { root: 48, notes: [55, 60, 64] }, // C
    { root: 43, notes: [55, 59, 62] }, // G
  ];
  const ARP = [0, 1, 2, 1, 2, 0, 1, 2];
  const freq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  function createSynth() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    let ctx;
    try {
      ctx = new Ctx({ latencyHint: 'playback' });
    } catch {
      return null;
    }
    const master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    master.connect(comp);
    comp.connect(ctx.destination);

    const echo = ctx.createDelay(1);
    echo.delayTime.value = (60 / BPM) * 0.75;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    echo.connect(feedback);
    feedback.connect(echo);
    echo.connect(wet);
    wet.connect(master);

    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 7;
    for (let index = 0; index < data.length; index += 1) {
      seed = (seed * 16807) % 2147483647;
      data[index] = (seed / 2147483647) * 2 - 1;
    }

    const stepDur = 60 / BPM / 4;
    let energy = 0;
    let level = 0.5;
    let ducked = false;
    let running = false;
    let timer = null;
    let step = 0;
    let nextTime = 0;

    function envGain(time, peak, attack, hold, release) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(peak, time + attack);
      gain.gain.setValueAtTime(peak, time + attack + hold);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + attack + hold + release);
      return gain;
    }

    function tone(time, midi, { type = 'triangle', peak = 0.1, attack = 0.005, hold = 0.02, release = 0.2, cutoff = 0, detune = 0, to = master, send = false } = {}) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq(midi);
      osc.detune.value = detune;
      const gain = envGain(time, peak, attack, hold, release);
      let head = osc;
      if (cutoff) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = cutoff;
        filter.Q.value = 0.7;
        osc.connect(filter);
        head = filter;
      }
      head.connect(gain);
      gain.connect(to);
      if (send) gain.connect(echo);
      osc.start(time);
      osc.stop(time + attack + hold + release + 0.05);
    }

    function kick(time) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, time);
      osc.frequency.exponentialRampToValueAtTime(44, time + 0.13);
      const gain = envGain(time, 0.55, 0.002, 0.03, 0.22);
      osc.connect(gain);
      gain.connect(master);
      osc.start(time);
      osc.stop(time + 0.3);
    }

    function hiss(time, { type = 'highpass', frequency = 7500, peak = 0.05, release = 0.05 } = {}) {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      const gain = envGain(time, peak, 0.002, 0.005, release);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(time, Math.random() * 0.2);
      source.stop(time + release + 0.05);
    }

    function schedule(index, time) {
      const bar = Math.floor(index / 16) % CHORDS.length;
      const s = index % 16;
      const chord = CHORDS[bar];
      const barLength = stepDur * 16;
      if (s === 0) {
        chord.notes.forEach((note, voice) => {
          tone(time, note, { type: 'sawtooth', peak: 0.026, attack: 0.35, hold: barLength - 0.7, release: 0.6, cutoff: 900 + energy * 350, detune: voice === 1 ? 6 : -5 });
          tone(time, note + 12, { type: 'triangle', peak: 0.012, attack: 0.5, hold: barLength - 0.9, release: 0.6 });
        });
      }
      if (energy === 0) {
        if (s === 0) tone(time, chord.root, { type: 'sine', peak: 0.16, attack: 0.02, hold: barLength * 0.6, release: 0.5 });
      } else if (s === 0 || s === 6 || s === 8 || s === 14) {
        tone(time, chord.root, { type: 'triangle', peak: 0.2, attack: 0.005, hold: 0.12, release: 0.18, cutoff: 600 });
      }
      if (energy >= 1 && s % 2 === 0) {
        const note = chord.notes[ARP[(s / 2) % ARP.length]] + 12;
        tone(time, note, { type: 'triangle', peak: 0.05, attack: 0.003, hold: 0.01, release: 0.22, send: true });
      }
      if (energy >= 3 && s % 2 === 1) {
        tone(time, chord.notes[(s + bar) % 3] + 24, { type: 'sine', peak: 0.022, attack: 0.003, hold: 0.01, release: 0.14, send: true });
      }
      if (energy >= 1 && s % 4 === 2) hiss(time, { peak: 0.035 });
      if (energy >= 3 && s % 2 === 0 && s % 4 !== 2) hiss(time, { peak: 0.018, release: 0.03 });
      if (energy >= 2 && s % 4 === 0) kick(time);
      if (energy >= 2 && (s === 4 || s === 12)) hiss(time, { type: 'bandpass', frequency: 1600, peak: 0.12, release: 0.16 });
    }

    function pump() {
      if (!running) return;
      while (nextTime < ctx.currentTime + 0.15) {
        schedule(step, nextTime);
        nextTime += stepDur;
        step += 1;
      }
    }

    function target() {
      return ducked ? 0 : level;
    }

    function ramp(value, seconds) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(0, master.gain.value), now);
      master.gain.linearRampToValueAtTime(value, now + seconds);
    }

    return {
      context: ctx,
      get running() {
        return running;
      },
      get energy() {
        return energy;
      },
      get ducked() {
        return ducked;
      },
      start(volume) {
        level = Math.max(0, Math.min(1, Number(volume) || 0)) * 0.55;
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
        if (!running) {
          running = true;
          step = 0;
          nextTime = ctx.currentTime + 0.08;
          timer = setInterval(pump, 30);
          pump();
        }
        ramp(target(), 1.2);
      },
      setEnergy(value) {
        energy = Math.max(0, Math.min(3, Number(value) || 0));
      },
      duck(on) {
        ducked = Boolean(on);
        if (running) ramp(target(), on ? 0.5 : 1);
      },
      pause() {
        if (!running) return;
        ramp(0, 0.35);
        setTimeout(() => {
          if (master.gain.value <= 0.001) ctx.suspend().catch(() => {});
        }, 450);
      },
      resume() {
        if (!running) return;
        ctx.resume().catch(() => {});
        ramp(target(), 0.6);
      },
      stop() {
        if (!running) {
          ctx.close().catch(() => {});
          return;
        }
        ramp(0, 0.4);
        running = false;
        setTimeout(() => {
          clearInterval(timer);
          timer = null;
          ctx.close().catch(() => {});
        }, 480);
      },
    };
  }

  /* ------------------------------------------------------------------ *
   * Preview player – a separate <audio> element, streamed only.
   * ------------------------------------------------------------------ */

  function createPreviewPlayer() {
    const element = new Audio();
    element.preload = 'auto';
    element.volume = 0;
    let fade = null;
    let target = 0;
    let wantedIndex = -1;

    function fadeTo(value, ms, done) {
      clearInterval(fade);
      const from = element.volume;
      const started = Date.now();
      fade = setInterval(() => {
        const progress = Math.min(1, (Date.now() - started) / ms);
        element.volume = Math.max(0, Math.min(1, from + (value - from) * progress));
        if (progress >= 1) {
          clearInterval(fade);
          fade = null;
          if (done) done();
        }
      }, 40);
    }

    return {
      element,
      get index() {
        return wantedIndex;
      },
      play(url, index, volume) {
        target = Math.max(0, Math.min(1, Number(volume) || 0));
        if (wantedIndex === index && element.src === url && !element.paused) {
          fadeTo(target, 500);
          return Promise.resolve(true);
        }
        wantedIndex = index;
        element.src = url;
        element.currentTime = 0;
        element.volume = 0;
        const started = element.play();
        return Promise.resolve(started)
          .then(() => {
            if (wantedIndex !== index) return false;
            fadeTo(target, 700);
            return true;
          })
          .catch(() => false);
      },
      stop(ms = 500) {
        wantedIndex = -1;
        if (element.paused) return;
        fadeTo(0, ms, () => {
          if (wantedIndex === -1) element.pause();
        });
      },
      pause() {
        clearInterval(fade);
        element.pause();
      },
      resume() {
        if (wantedIndex < 0 || !element.src) return;
        element.play().then(() => fadeTo(target, 400)).catch(() => {});
      },
      destroy() {
        clearInterval(fade);
        element.pause();
        element.removeAttribute('src');
        try {
          element.load();
        } catch {
          /* nothing to unload */
        }
      },
    };
  }

  /* ------------------------------------------------------------------ *
   * Share card (PNG) – drawn on a canvas, no covers, no foreign images.
   * ------------------------------------------------------------------ */

  async function loadFonts() {
    if (!document.fonts || !document.fonts.load) return;
    await Promise.all(
      ['400 200px "Bebas Neue"', '900 80px "CM Fraunces"'].map((font) =>
        Promise.race([document.fonts.load(font).catch(() => null), new Promise((resolve) => setTimeout(resolve, 1500))])
      )
    );
  }

  function fit(ctx, text, maxWidth) {
    let value = String(text || '');
    if (ctx.measureText(value).width <= maxWidth) return value;
    while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1);
    return `${value.trimEnd()}…`;
  }

  async function shareImage(options) {
    const { metrics: m, t, number } = options;
    const year = m.year || W.YEAR;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    await loadFonts();
    // Card design extra (2.12): its own palette, otherwise the first slide's.
    const C = window.CMCosmetics;
    const design = C && options.cardDesign ? C.wrappedPalette(options.cardDesign) : null;
    const p = design || W.palette(0);
    const sans = '"Segoe UI", system-ui, sans-serif';
    const gradient = ctx.createLinearGradient(0, 0, 1080, 1920);
    gradient.addColorStop(0, p.bg1);
    gradient.addColorStop(1, p.bg2);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1080, 1920);
    // Shapes
    ctx.fillStyle = p.shape;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(1010, 260, 230, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.moveTo(-40, 1560);
    ctx.lineTo(360, 1720);
    ctx.lineTo(120, 2000);
    ctx.lineTo(-40, 1960);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 6;
    for (let ring = 0; ring < 3; ring += 1) {
      ctx.beginPath();
      ctx.arc(880, 1460, 120 + ring * 46, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (design) C.drawDeco(ctx, design.deco, 1080, 1920, { accent: p.accent, accent2: p.shape });

    // Header
    let x = 80;
    try {
      const logo = new Image();
      logo.src = new URL('assets/logo.svg', location.href).href;
      await new Promise((resolve, reject) => {
        logo.onload = resolve;
        logo.onerror = reject;
        setTimeout(reject, 1500);
      });
      ctx.drawImage(logo, 80, 80, 72, 72);
      x = 170;
    } catch {
      x = 80;
    }
    ctx.fillStyle = p.ink;
    ctx.font = `700 34px ${sans}`;
    ctx.fillText('CleanMusic', x, 130);
    ctx.font = `700 26px ${sans}`;
    ctx.fillText(t('wr.card.kicker').toUpperCase(), 80, 250);
    ctx.font = '400 300px "Bebas Neue", Impact, sans-serif';
    ctx.fillText(String(year), 70, 520);

    // Minutes
    ctx.fillStyle = p.accent;
    ctx.font = '400 190px "Bebas Neue", Impact, sans-serif';
    ctx.fillText(number(m.minutes), 76, 735);
    ctx.fillStyle = p.ink;
    ctx.font = `700 38px ${sans}`;
    ctx.fillText(t('wr.card.minutes'), 84, 795);

    const chips = [];
    W.badges(m).forEach((key) => chips.push(t(key)));
    if (m.peakMonth && options.monthName) chips.push(t('wr.card.peak', { month: options.monthName(m.peakMonth.index) }));
    let chipX = 80;
    ctx.font = `700 28px ${sans}`;
    chips.slice(0, 3).forEach((label) => {
      const text = fit(ctx, label, 420);
      const width = ctx.measureText(text).width + 48;
      if (chipX + width > 1000) return;
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      ctx.beginPath();
      ctx.roundRect(chipX, 840, width, 62, 31);
      ctx.fill();
      ctx.fillStyle = p.ink;
      ctx.fillText(text, chipX + 24, 881);
      chipX += width + 16;
    });

    const list = (title, rows, top) => {
      ctx.fillStyle = p.ink;
      ctx.font = `800 34px ${sans}`;
      ctx.fillText(title.toUpperCase(), 80, top);
      rows.slice(0, 5).forEach((row, index) => {
        const y = top + 70 + index * 74;
        ctx.fillStyle = p.accent;
        ctx.font = '400 64px "Bebas Neue", Impact, sans-serif';
        ctx.fillText(String(index + 1), 80, y + 8);
        ctx.fillStyle = p.ink;
        ctx.font = `700 38px ${sans}`;
        ctx.fillText(fit(ctx, row.main, 820), 150, y);
        if (row.sub) {
          ctx.globalAlpha = 0.78;
          ctx.font = `500 24px ${sans}`;
          ctx.fillText(fit(ctx, row.sub, 820), 150, y + 32);
          ctx.globalAlpha = 1;
        }
      });
    };

    if (m.short || (!m.topArtists.length && !m.topTracks.length)) {
      ctx.fillStyle = p.ink;
      ctx.font = `900 64px "CM Fraunces", Georgia, serif`;
      ctx.fillText(fit(ctx, t(m.minutes > 0 ? 'wr.short.title' : 'wr.short.titleEmpty'), 920), 80, 1080);
      ctx.font = `500 34px ${sans}`;
      ctx.globalAlpha = 0.85;
      wrapText(ctx, t('wr.card.shortText'), 80, 1160, 900, 48);
      ctx.globalAlpha = 1;
    } else {
      list(
        t('wr.card.topArtists'),
        m.topArtists.map((row) => ({ main: row.name, sub: t('wr.min', { count: number(row.minutes) }) })),
        1010
      );
      list(
        t('wr.card.topSongs'),
        m.topTracks.map((row) => ({ main: row.entry.title || '', sub: row.entry.artist || '' })),
        1460 - (m.topArtists.length < 5 ? (5 - m.topArtists.length) * 74 : 0)
      );
    }

    ctx.fillStyle = p.ink;
    ctx.globalAlpha = 0.8;
    ctx.font = `500 24px ${sans}`;
    ctx.fillText(t('wr.card.footer'), 80, 1860);
    ctx.globalAlpha = 1;
    try {
      return canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = String(text || '').split(/\s+/);
    let line = '';
    let row = 0;
    words.forEach((word) => {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && line) {
        ctx.fillText(line, x, y + row * lineHeight);
        line = word;
        row += 1;
      } else {
        line = next;
      }
    });
    if (line) ctx.fillText(line, x, y + row * lineHeight);
  }

  /* ------------------------------------------------------------------ *
   * The story
   * ------------------------------------------------------------------ */

  let current = null;

  function open(options) {
    if (current) current.close({ silent: true });
    current = createStory(options);
    return current;
  }

  function createStory(options) {
    const t = options.t;
    const number = options.number || ((value) => String(value));
    const m = options.metrics;
    const slides = options.slides && options.slides.length ? options.slides : W.plan(m);
    const year = m.year || W.YEAR;
    const reduced = Boolean(options.reducedMotion) || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const returnFocus = document.activeElement;

    const state = {
      index: 0,
      elapsed: 0,
      paused: false,
      holding: false,
      hidden: false,
      sound: options.sound !== false,
      closed: false,
      music: 'none', // 'synth' | 'preview' | 'none'
      previewIndex: -1,
      previewRequested: [],
      shareUrl: '',
      seen: false,
    };

    let synth = null;
    let preview = null;
    const previewUrls = new Map(); // track index → Promise<url|null>

    const root = document.createElement('div');
    root.id = 'wrapped';
    root.className = `wr${reduced ? ' wr-reduced' : ''}`;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', t('wr.dialog', { year }));
    root.innerHTML = `
      <div class="wr-backdrop"></div>
      <button class="wr-side prev" type="button" data-wr="prev" aria-label="${esc(t('wr.prev'))}">‹</button>
      <div class="wr-frame" tabindex="-1">
        <div class="wr-progress" aria-hidden="true">${slides.map(() => '<span><i></i></span>').join('')}</div>
        <div class="wr-top">
          <span class="wr-brand"><img src="assets/logo.svg" alt="" />CleanMusic · ${esc(year)}</span>
          <span class="wr-top-actions">
            <button class="wr-btn" type="button" data-wr="sound" aria-pressed="${state.sound}"></button>
            <button class="wr-btn" type="button" data-wr="pause" aria-pressed="false"></button>
            <button class="wr-btn" type="button" data-wr="close" aria-label="${esc(t('wr.close'))}" title="${esc(t('wr.close'))}">✕</button>
          </span>
        </div>
        <div class="wr-stage">${slides.map((row, index) => slideHtml(row, index)).join('')}</div>
        <div class="wr-now" hidden><span class="wr-eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="wr-now-text"></span></div>
        <p class="wr-hint">${esc(t('wr.hint'))}</p>
        <div class="wr-live" aria-live="polite"></div>
      </div>
      <button class="wr-side next" type="button" data-wr="next" aria-label="${esc(t('wr.next'))}">›</button>`;
    document.body.appendChild(root);
    document.documentElement.classList.add('wr-open');

    const frame = root.querySelector('.wr-frame');
    const stage = root.querySelector('.wr-stage');
    const bars = Array.from(root.querySelectorAll('.wr-progress i'));
    const slideEls = Array.from(root.querySelectorAll('.wr-slide'));
    const soundBtn = root.querySelector('[data-wr="sound"]');
    const pauseBtn = root.querySelector('[data-wr="pause"]');
    const nowEl = root.querySelector('.wr-now');
    const nowText = root.querySelector('.wr-now-text');
    const live = root.querySelector('.wr-live');

    /* --- Slides ------------------------------------------------------- */

    function textOf(row) {
      return W.textKeys(row.id, m);
    }

    function counter(value, extra = '') {
      return `<span class="wr-count${extra}" data-count="${Number(value) || 0}">${esc(number(reduced ? value : 0))}</span>`;
    }

    function topTrack(index) {
      return m.topTracks[index] || m.topTracks[0] || null;
    }

    // Side facts carry raw numbers (hour, month index) – the labels come from
    // the app (quiet hours, month names in the interface language).
    function factParams(fact) {
      const params = Object.assign({ year }, fact && fact.params ? fact.params : {});
      if (params.hour != null && typeof options.hourLabel === 'function') params.hour = options.hourLabel(params.hour);
      if (params.month != null) params.month = typeof options.monthName === 'function' ? options.monthName(params.month) : String(params.month + 1);
      return params;
    }

    function shapes(row) {
      const p = W.palette(row.palette);
      return `<div class="wr-shapes" aria-hidden="true" style="--wr-shape:${p.shape};--wr-accent:${p.accent}">
        <i class="wr-blob a"></i><i class="wr-blob b"></i><i class="wr-ring"></i><i class="wr-bar"></i>
      </div>`;
    }

    function body(row) {
      const keys = textOf(row);
      const kicker = (params) => `<p class="wr-kicker wr-in" style="--d:0">${esc(t(keys.kicker, Object.assign({ year }, params)))}</p>`;
      switch (row.id) {
        case 'intro':
          return `${kicker()}
            <h2 class="wr-mega wr-in" style="--d:1"><span>${esc(t('wr.intro.word1'))}</span><span>${esc(t('wr.intro.word2'))}</span><span class="wr-accent">${esc(year)}</span></h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text))}</p>`;
        case 'minutes':
          return `${kicker()}
            <div class="wr-number wr-in" style="--d:1">${counter(m.minutes)}<small>${esc(t('wr.minutesUnit'))}</small></div>
            <h2 class="wr-title wr-in" style="--d:2">${esc(t(keys.title))}</h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { count: number(m.comparison.count) }))}</p>`;
        case 'daytime': {
          const max = Math.max(1, ...m.hours);
          const hour = m.daytime.hour;
          return `${kicker()}
            <div class="wr-clock wr-in" style="--d:1" aria-hidden="true">${m.hours
              .map((value, index) => `<i class="${index === hour ? 'peak' : ''}" style="--a:${index * 15}deg;--h:${Math.max(0.08, value / max).toFixed(3)}"></i>`)
              .join('')}<b>${esc(options.hourLabel ? options.hourLabel(hour) : hour)}</b></div>
            <h2 class="wr-title big wr-in" style="--d:2">${esc(t(keys.title))}</h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { hour: options.hourLabel ? options.hourLabel(hour) : hour }))}</p>`;
        }
        case 'month': {
          const max = Math.max(1, ...m.monthSecs);
          const peak = m.peakMonth.index;
          const name = options.monthName ? options.monthName(peak) : String(peak + 1);
          return `${kicker()}
            <h2 class="wr-mega one wr-in len-${lengthClass(name)}" style="--d:1"><span class="wr-accent">${esc(name)}</span></h2>
            <div class="wr-months wr-in" style="--d:2" aria-hidden="true">${m.monthSecs
              .map((value, index) => `<span class="${index === peak ? 'peak' : ''}"><i style="--h:${value ? Math.max(0.06, value / max).toFixed(3) : 0}"></i><small>${esc(options.monthShort ? options.monthShort(index) : index + 1)}</small></span>`)
              .join('')}</div>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { month: name, minutes: number(m.peakMonth.minutes) }))}</p>`;
        }
        case 'variety':
          return `${kicker()}
            <div class="wr-duo wr-in" style="--d:1">
              <div><b>${counter(m.artistCount)}</b><small>${esc(t('wr.artistsLabel'))}</small></div>
              <div><b>${counter(m.trackCount)}</b><small>${esc(t('wr.tracksLabel'))}</small></div>
            </div>
            <h2 class="wr-title wr-in" style="--d:2">${esc(t(keys.title))}</h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { artists: number(m.artistCount), tracks: number(m.trackCount), new: number(m.newCount) }))}</p>`;
        case 'source':
          return `${kicker()}
            <div class="wr-number wr-in" style="--d:1">${counter(Math.round(m.source.share * 100))}<small>%</small></div>
            <h2 class="wr-title big wr-in" style="--d:2">${esc(t(keys.title, { label: m.source.label }))}</h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { share: number(Math.round(m.source.share * 100)), label: m.source.label, minutes: number(m.source.minutes) }))}</p>`;
        case 'playlist':
          return `${kicker()}
            <div class="wr-tape wr-in" style="--d:1" aria-hidden="true"><i></i><i></i></div>
            <h2 class="wr-title big wr-in len-${lengthClass(m.playlist.name)}" style="--d:2">${esc(m.playlist.name)}</h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { minutes: number(m.playlist.minutes), count: number(m.playlist.matched) }))}</p>`;
        case 'heart':
          return `${kicker()}
            <div class="wr-heart wr-in" style="--d:1" aria-hidden="true"><svg viewBox="0 0 32 29"><path d="M16 28.5S1 19.6 1 9.4C1 4.6 4.7 1 9.1 1c2.9 0 5.4 1.6 6.9 4 1.5-2.4 4-4 6.9-4C27.3 1 31 4.6 31 9.4 31 19.6 16 28.5 16 28.5z"/></svg>${counter(m.heart.favorites || m.heart.liked)}</div>
            <h2 class="wr-title wr-in" style="--d:2">${esc(t(keys.title))}</h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { favorites: number(m.heart.favorites), liked: number(m.heart.liked) }))}</p>`;
        case 'artist':
          return `${kicker()}
            <div class="wr-initial wr-in" style="--d:1" aria-hidden="true">${esc((m.topArtist.name.trim()[0] || '♪').toUpperCase())}</div>
            <h2 class="wr-mega one wr-in len-${lengthClass(m.topArtist.name)}" style="--d:2"><span>${esc(m.topArtist.name)}</span></h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { minutes: number(m.topArtist.minutes), share: number(Math.round(m.topArtist.share * 100)) }))}</p>`;
        case 'artists':
          return `${kicker()}
            <h2 class="wr-title wr-in" style="--d:1">${esc(t(keys.title))}</h2>
            <ol class="wr-list">${m.topArtists
              .map((row, index) => `<li class="wr-in" style="--d:${2 + index * 0.5}"><b>${index + 1}</b><span><strong>${esc(row.name)}</strong><small>${esc(t('wr.min', { count: number(row.minutes) }))}</small></span></li>`)
              .join('')}</ol>
            <p class="wr-text small wr-in" style="--d:5">${esc(t(keys.text))}</p>`;
        case 'song': {
          const track = topTrack(row.track || 0);
          const art = safeImage(track.entry.artwork);
          return `${kicker()}
            <div class="wr-cover wr-in" style="--d:1">${art ? `<img src="${esc(art)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : `<span>♪</span>`}</div>
            <h2 class="wr-title big wr-in len-${lengthClass(track.entry.title)}" style="--d:2">${esc(track.entry.title)}</h2>
            <p class="wr-sub wr-in" style="--d:2.5">${esc(track.entry.artist || '')}</p>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { plays: number(track.plays) }))}</p>`;
        }
        case 'songs':
          return `${kicker()}
            <h2 class="wr-title wr-in" style="--d:1">${esc(t(keys.title))}</h2>
            <ol class="wr-list songs">${m.topTracks
              .map((row, index) => {
                const art = safeImage(row.entry.artwork);
                return `<li class="wr-in" style="--d:${2 + index * 0.5}"><b>${index + 1}</b>${
                  art ? `<img src="${esc(art)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : '<i class="wr-dot">♪</i>'
                }<span><strong>${esc(row.entry.title)}</strong><small>${esc(row.entry.artist || '')} · ${esc(t('wr.plays', { count: number(row.plays) }))}</small></span></li>`;
              })
              .join('')}</ol>
            <p class="wr-text small wr-in" style="--d:5">${esc(t(keys.text))}</p>`;
        case 'short':
          return `${kicker()}
            <div class="wr-number wr-in" style="--d:1">${counter(m.minutes)}<small>${esc(t('wr.minutesUnit'))}</small></div>
            <h2 class="wr-title big wr-in" style="--d:2">${esc(t(keys.title))}</h2>
            <p class="wr-text wr-in" style="--d:3">${esc(t(keys.text, { minutes: number(m.minutes) }))}</p>`;
        case 'facts':
          return `${kicker()}
            <h2 class="wr-title wr-in" style="--d:1">${esc(t(keys.title))}</h2>
            <ul class="wr-facts">${(row.list || [])
              .map((fact, index) => `<li class="wr-in" style="--d:${1.3 + index * 0.3}"><span class="wr-fact-ic" aria-hidden="true">${FACT_ICONS[fact.id] || '✦'}</span><span>${esc(t(fact.key, factParams(fact)))}</span></li>`)
              .join('')}</ul>
            <p class="wr-text small wr-in" style="--d:4">${esc(t(keys.text))}</p>`;
        case 'share':
          return `${kicker()}
            <h2 class="wr-title wr-in" style="--d:1">${esc(t(keys.title))}</h2>
            <div class="wr-card wr-in" style="--d:2"><img alt="${esc(t('wr.card.alt', { year }))}" hidden /><span class="wr-card-wait">${esc(t('common.loading'))}</span></div>
            <p class="wr-text small wr-in" style="--d:3">${esc(t(keys.text))}</p>
            <div class="wr-actions wr-in" style="--d:4">
              <button class="wr-action primary" type="button" data-wr="save">${esc(t('wr.share.save'))}</button>
              <button class="wr-action" type="button" data-wr="copy">${esc(t('wr.share.copy'))}</button>
              <button class="wr-action" type="button" data-wr="replay">${esc(t('wr.share.replay'))}</button>
              <button class="wr-action" type="button" data-wr="done">${esc(t('wr.share.done'))}</button>
            </div>`;
        default:
          return '';
      }
    }

    function slideHtml(row, index) {
      const p = W.palette(row.palette);
      const side = row.side
        ? `<p class="wr-sidefact wr-in" style="--d:4"><span aria-hidden="true">✦</span> ${esc(t(row.side.key, factParams(row.side)))}</p>`
        : '';
      return `<section class="wr-slide" data-slide="${esc(row.id)}" data-index="${index}" aria-hidden="true"
        style="--wr-bg1:${p.bg1};--wr-bg2:${p.bg2};--wr-ink:${p.ink};--wr-accent:${p.accent};--wr-shape:${p.shape}">
        ${shapes(row)}
        <div class="wr-content">${body(row)}${side}</div>
      </section>`;
    }

    function announce() {
      const row = slides[state.index];
      const keys = textOf(row);
      const heading = slideEls[state.index].querySelector('h2');
      const label = heading ? heading.textContent.trim() : t(keys.title, { year });
      live.textContent = t('wr.slideOf', { index: state.index + 1, count: slides.length, title: label });
    }

    function syncButtons() {
      soundBtn.textContent = state.sound ? '🔊' : '🔇';
      soundBtn.setAttribute('aria-pressed', String(state.sound));
      soundBtn.setAttribute('aria-label', t(state.sound ? 'wr.soundOff' : 'wr.soundOn'));
      soundBtn.title = t(state.sound ? 'wr.soundOff' : 'wr.soundOn');
      const paused = state.paused || state.holding;
      pauseBtn.textContent = paused ? '▶' : '❚❚';
      pauseBtn.setAttribute('aria-pressed', String(paused));
      pauseBtn.setAttribute('aria-label', t(paused ? 'wr.resume' : 'wr.pause'));
      pauseBtn.title = t(paused ? 'wr.resume' : 'wr.pause');
      root.classList.toggle('wr-paused', paused);
    }

    function paintProgress() {
      const row = slides[state.index];
      bars.forEach((bar, index) => {
        let value = index < state.index ? 1 : 0;
        if (index === state.index) value = row.duration ? Math.min(1, state.elapsed / row.duration) : 1;
        bar.style.transform = `scaleX(${value})`;
      });
    }

    function paintCounts() {
      const el = slideEls[state.index];
      if (!el) return;
      const progress = reduced ? 1 : Math.min(1, state.elapsed / COUNT_MS);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.querySelectorAll('.wr-count').forEach((node) => {
        const target = Number(node.dataset.count) || 0;
        const value = Math.round(target * eased);
        const text = number(value);
        if (node.textContent !== text) node.textContent = text;
      });
    }

    /* --- Music -------------------------------------------------------- */

    function volume() {
      return Math.max(0, Math.min(1, typeof options.volume === 'function' ? options.volume() : options.volume == null ? 0.8 : options.volume));
    }

    function previewUrlFor(index) {
      if (!previewUrls.has(index)) {
        const track = m.topTracks[index];
        state.previewRequested.push(index);
        const promise =
          track && typeof options.previewUrl === 'function'
            ? Promise.resolve(options.previewUrl(track.entry)).catch(() => null)
            : Promise.resolve(null);
        previewUrls.set(index, promise);
      }
      return previewUrls.get(index);
    }

    function showNow(track) {
      if (!track) {
        nowEl.hidden = true;
        return;
      }
      nowText.textContent = t('wr.nowPlaying', { title: track.entry.title || '', artist: track.entry.artist || '' });
      nowEl.hidden = false;
    }

    function ensureSynth() {
      if (!synth) synth = createSynth();
      return synth;
    }

    function applyMusic() {
      const row = slides[state.index];
      const wantsPreview = row.music === 'preview' && m.topTracks.length > 0;
      if (!state.sound) {
        if (synth) synth.pause();
        if (preview) preview.pause();
        state.music = 'none';
        showNow(null);
        return;
      }
      if (wantsPreview) {
        const index = Math.min(row.track || 0, m.topTracks.length - 1);
        const track = m.topTracks[index];
        state.previewIndex = index;
        state.music = 'preview';
        const s = ensureSynth();
        if (s) {
          s.setEnergy(3);
          if (!s.running) s.start(volume());
          else s.resume();
          s.duck(true);
        }
        showNow(track);
        previewUrlFor(index).then((url) => {
          if (state.closed || state.index !== slides.indexOf(row) || !state.sound) return;
          if (!url) {
            // No preview: keep the generated music instead of silence.
            state.music = 'synth';
            if (s) s.duck(false);
            showNow(null);
            return;
          }
          if (!preview) preview = createPreviewPlayer();
          preview.play(url, index, volume()).then((ok) => {
            if (ok || state.closed || state.index !== slides.indexOf(row)) return;
            state.music = 'synth';
            if (s) s.duck(false);
            showNow(null);
          });
        });
        return;
      }
      if (preview) preview.stop();
      state.previewIndex = -1;
      showNow(null);
      const s = ensureSynth();
      if (!s) {
        state.music = 'none';
        return;
      }
      state.music = 'synth';
      s.setEnergy(row.energy || 0);
      if (!s.running) s.start(volume());
      else s.resume();
      s.duck(false);
    }

    function setSound(on) {
      state.sound = Boolean(on);
      syncButtons();
      applyMusic();
      if (typeof options.onSound === 'function') options.onSound(state.sound);
    }

    /* --- Navigation --------------------------------------------------- */

    function show(index, direction = 1) {
      const next = Math.max(0, Math.min(slides.length - 1, index));
      const previous = state.index;
      state.index = next;
      state.elapsed = 0;
      slideEls.forEach((el, position) => {
        const active = position === next;
        el.classList.toggle('active', active);
        el.classList.toggle('before', position < next);
        el.setAttribute('aria-hidden', String(!active));
        el.querySelectorAll('button').forEach((button) => {
          button.tabIndex = active ? 0 : -1;
        });
      });
      root.dataset.direction = direction < 0 ? 'back' : 'forward';
      root.dataset.slide = slides[next].id;
      // Bars and buttons above the slides take the slide's text colour.
      const colours = W.palette(slides[next].palette);
      root.style.setProperty('--wr-chrome', colours.ink);
      root.style.setProperty('--wr-chrome-bg', colours.bg1);
      if (previous !== next || !slideEls[next].classList.contains('entered')) {
        // Restart the entrance animation of the slide that comes in.
        const el = slideEls[next];
        el.classList.remove('entered');
        void el.offsetWidth;
        el.classList.add('entered');
      }
      paintProgress();
      paintCounts();
      announce();
      applyMusic();
      if (slides[next].id === 'share') prepareShare();
      if (next === slides.length - 1 && !state.seen) {
        state.seen = true;
        if (typeof options.onSeen === 'function') options.onSeen();
      }
    }

    function nextSlide() {
      if (state.index >= slides.length - 1) return false;
      show(state.index + 1, 1);
      return true;
    }

    function prevSlide() {
      if (state.index === 0) {
        state.elapsed = 0;
        paintProgress();
        return false;
      }
      show(state.index - 1, -1);
      return true;
    }

    function setPaused(on) {
      state.paused = Boolean(on);
      syncButtons();
    }

    let last = Date.now();
    const ticker = setInterval(() => {
      const now = Date.now();
      const delta = Math.min(500, now - last);
      last = now;
      if (state.closed || state.paused || state.holding || state.hidden) return;
      const row = slides[state.index];
      state.elapsed += delta;
      paintProgress();
      if (state.elapsed <= COUNT_MS + TICK * 2) paintCounts();
      if (row.duration && state.elapsed >= row.duration) nextSlide();
    }, TICK);

    /* --- Share -------------------------------------------------------- */

    function prepareShare() {
      if (state.shareUrl) return Promise.resolve(state.shareUrl);
      return shareImage({ metrics: m, t, number, monthName: options.monthName, cardDesign: options.cardDesign })
        .then((url) => {
          state.shareUrl = url || '';
          const img = root.querySelector('.wr-card img');
          const wait = root.querySelector('.wr-card-wait');
          if (img && url) {
            img.src = url;
            img.hidden = false;
          }
          if (wait) wait.hidden = Boolean(url);
          return state.shareUrl;
        })
        .catch(() => '');
    }

    async function share(copy) {
      const url = await prepareShare();
      if (!url) {
        if (options.toast) options.toast(t('wr.imageFailed'));
        return false;
      }
      const handler = copy ? options.onCopy : options.onSave;
      return typeof handler === 'function' ? handler(url) : false;
    }

    /* --- Input -------------------------------------------------------- */

    let holdTimer = null;
    let pressed = null;

    function onPointerDown(event) {
      if (event.button != null && event.button !== 0) return;
      if (event.target.closest('button, a, input, .wr-card')) return;
      pressed = { x: event.clientX, at: Date.now(), held: false };
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        if (!pressed) return;
        pressed.held = true;
        state.holding = true;
        syncButtons();
      }, HOLD_MS);
    }

    function onPointerUp(event) {
      clearTimeout(holdTimer);
      const press = pressed;
      pressed = null;
      if (!press) return;
      if (press.held) {
        state.holding = false;
        syncButtons();
        return;
      }
      const rect = frame.getBoundingClientRect();
      const x = (event.clientX == null ? press.x : event.clientX) - rect.left;
      if (x < rect.width * 0.3) prevSlide();
      else nextSlide();
    }

    function onPointerCancel() {
      clearTimeout(holdTimer);
      pressed = null;
      if (state.holding) {
        state.holding = false;
        syncButtons();
      }
    }

    function onClick(event) {
      const action = event.target.closest('[data-wr]');
      if (!action) return;
      event.stopPropagation();
      switch (action.dataset.wr) {
        case 'prev':
          prevSlide();
          break;
        case 'next':
          nextSlide();
          break;
        case 'close':
        case 'done':
          close();
          break;
        case 'sound':
          setSound(!state.sound);
          break;
        case 'pause':
          setPaused(!state.paused);
          break;
        case 'save':
          share(false);
          break;
        case 'copy':
          share(true);
          break;
        case 'replay':
          setPaused(false);
          show(0, -1);
          frame.focus();
          break;
        default:
      }
    }

    function focusables() {
      return Array.from(root.querySelectorAll('button:not([hidden]):not([tabindex="-1"]), [href]')).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );
    }

    function onKey(event) {
      if (state.closed) return;
      const key = event.key;
      const onButton = event.target && event.target.closest && event.target.closest('button') && root.contains(event.target);
      let handled = true;
      switch (key) {
        case 'ArrowRight':
        case 'PageDown':
          nextSlide();
          break;
        case 'ArrowLeft':
        case 'PageUp':
          prevSlide();
          break;
        case 'Home':
          show(0, -1);
          break;
        case 'End':
          show(slides.length - 1, 1);
          break;
        case ' ':
        case 'Spacebar':
        case 'k':
        case 'K':
          setPaused(!state.paused);
          break;
        case 'Enter':
          if (onButton) handled = false;
          else nextSlide();
          break;
        case 'Escape':
          close();
          break;
        case 'm':
        case 'M':
          setSound(!state.sound);
          break;
        case 'Tab': {
          handled = false;
          const list = focusables();
          if (!list.length) break;
          const first = list[0];
          const lastEl = list[list.length - 1];
          if (!root.contains(document.activeElement)) {
            event.preventDefault();
            first.focus();
          } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            lastEl.focus();
          } else if (!event.shiftKey && document.activeElement === lastEl) {
            event.preventDefault();
            first.focus();
          }
          break;
        }
        default:
          handled = false;
      }
      // Nothing reaches the app's own shortcuts (F, L, +/- …) while the story is open.
      event.stopImmediatePropagation();
      if (handled) event.preventDefault();
    }

    function onVisibility() {
      state.hidden = document.hidden;
      if (document.hidden) {
        if (synth) synth.pause();
        if (preview) preview.pause();
      } else if (state.sound) {
        if (state.music === 'preview' && preview) preview.resume();
        else if (synth) synth.resume();
      }
    }

    function onFocusIn(event) {
      if (!root.contains(event.target)) frame.focus();
    }

    root.addEventListener('click', onClick);
    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointerup', onPointerUp);
    stage.addEventListener('pointercancel', onPointerCancel);
    stage.addEventListener('pointerleave', onPointerCancel);
    stage.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('focusin', onFocusIn);

    // Warm up the previews of the top-song slides (only the URL lookup).
    slides.forEach((row) => {
      if (row.music === 'preview' && m.topTracks.length) previewUrlFor(Math.min(row.track || 0, m.topTracks.length - 1));
    });

    syncButtons();
    requestAnimationFrame(() => root.classList.add('wr-visible'));
    setTimeout(() => root.classList.add('wr-visible'), 60);
    show(0, 1);
    frame.focus({ preventScroll: true });

    function close(opts = {}) {
      if (state.closed) return;
      state.closed = true;
      clearInterval(ticker);
      clearTimeout(holdTimer);
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('focusin', onFocusIn);
      if (synth) synth.stop();
      if (preview) {
        preview.stop(250);
        setTimeout(() => preview && preview.destroy(), 320);
      }
      root.classList.remove('wr-visible');
      root.classList.add('wr-closing');
      document.documentElement.classList.remove('wr-open');
      setTimeout(() => root.remove(), reduced ? 10 : 260);
      if (current === api) current = null;
      if (returnFocus && typeof returnFocus.focus === 'function' && document.contains(returnFocus)) {
        try {
          returnFocus.focus({ preventScroll: true });
        } catch {
          /* gone */
        }
      }
      if (!opts.silent && typeof options.onClose === 'function') options.onClose({ index: state.index, seen: state.seen });
    }

    const api = {
      root,
      slides,
      close,
      next: nextSlide,
      prev: prevSlide,
      go: (index) => show(index, index >= state.index ? 1 : -1),
      pause: setPaused,
      sound: setSound,
      shareUrl: prepareShare,
      share,
      // Read-only snapshot for the smoke test and the screenshots.
      state: () => ({
        index: state.index,
        id: slides[state.index].id,
        count: slides.length,
        paused: state.paused || state.holding,
        sound: state.sound,
        music: state.music,
        previewIndex: state.previewIndex,
        previewRequested: state.previewRequested.slice(),
        synth: synth ? { running: synth.running, energy: synth.energy, ducked: synth.ducked, context: synth.context.state } : null,
        preview: preview ? { src: preview.element.currentSrc || preview.element.src || '', paused: preview.element.paused } : null,
        elapsed: state.elapsed,
        closed: state.closed,
        seen: state.seen,
      }),
    };
    return api;
  }

  window.CMWrappedStory = {
    open,
    shareImage,
    isOpen: () => Boolean(current),
    current: () => current,
    close: () => current && current.close(),
  };
})();
