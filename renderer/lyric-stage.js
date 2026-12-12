'use strict';

/**
 * Full-screen motion lyrics (2.1.1) – the DOM side of the motion styles:
 *   lyricvideo – stacked blocks (the 2.0 "Lyric Video", now fitted to the screen)
 *   poster     – pastel poster frames, giant soft serif words, simple shapes
 *   brush      – one strong colour, marker letters painted in by a wipe
 *   cinema     – dark film look, words glide in with motion blur, real spectrum
 *   2.2.0 adds glitch (calm digital tearing), collage (cut-out letters on
 *   paper), synthwave (chrome type over a neon grid) and comic (pop art with
 *   a speech bubble), plus cards (tarot/playing cards), revolt (red/black
 *   poster) and story (flat illustration) – the last three pick their symbols
 *   from the words of the line.
 *   2.6.1 adds inferno: fire against lightning, embers, bolts and lyrics that
 *   slam in from both sides.
 *   2.7.0 adds film (strip, perforation, leader, grain), tape (cassette with
 *   reels and J-card), polaroid (instant photo from the own folder) and vhs
 *   (tracking band, timestamp, colour fringe). It also deepens warp (parallax,
 *   hyperspace, planet ring), vinyl (catalogue, next tracks, tonearm) and
 *   confetti (streamers, balloons, loud passages).
 *   2.13 adds reels (social screen), phone (lock screen), drive (night
 *   drive), arcade (8-bit HUD) and aquarium (underwater scene).
 *
 * app.js hands over the stage element (#fs-lyrics .ly-kinetic) plus the lines
 * and a time getter; everything that can be decided without a DOM (word
 * groups, colours, layouts) comes from window.CMLyricVideo
 * (core/lyricvideo.js). The fullscreen layout itself (stage fills the screen,
 * controls fade out while idle) is CSS in lyric-stage.css via
 * #fullscreen.lyrics-stage.
 *
 * Rules: beat only as a gentle pulse (no strobe), prefers-reduced-motion =
 * fades only, data-perf="saver" = no blur/texture, nothing is drawn while the
 * window or the fullscreen player is hidden. Loaded before app.js as
 * window.CMLyricStage.
 */
window.CMLyricStage = (function () {
  const FONTS = {
    lyricvideo: ['400 100px "Bebas Neue"'],
    poster: ['900 100px "CM Fraunces"'],
    brush: ['400 100px "CM Permanent Marker"'],
    cinema: ['700 100px "CM Cinzel"'],
    glitch: ['400 100px "Bebas Neue"'],
    collage: ['900 100px "CM Fraunces"', '400 100px "Bebas Neue"', '700 100px "CM Cinzel"'],
    synthwave: ['700 100px "CM Orbitron"'],
    comic: ['400 100px "CM Bangers"'],
    cards: ['400 100px "Bebas Neue"', '900 100px "CM Fraunces"'],
    revolt: ['400 100px "Bebas Neue"'],
    story: ['400 100px "Bebas Neue"', '900 100px "CM Fraunces"'],
    diary: ['400 100px "CM Permanent Marker"', '900 100px "CM Fraunces"'],
    news: ['900 100px "CM Fraunces"', '400 100px "Bebas Neue"'],
    terminal: [],
    tunnel: ['400 100px "Bebas Neue"', '700 100px "CM Orbitron"'],
    chat: [],
    aurora: [],
    concert: ['400 100px "Bebas Neue"'],
    swiss: [],
    inferno: ['900 100px "CM Fraunces"'],
    film: ['400 100px "Bebas Neue"'],
    tape: ['400 100px "CM Permanent Marker"', '400 100px "Bebas Neue"'],
    polaroid: ['900 100px "CM Fraunces"', '400 100px "CM Permanent Marker"'],
    vhs: ['400 100px "Bebas Neue"'],
    snowglobe: ['900 100px "CM Fraunces"'],
    reels: [],
    phone: [],
    drive: ['400 100px "Bebas Neue"'],
    arcade: [],
    aquarium: ['900 100px "CM Fraunces"'],
  };
  const FPS = { saver: 15, balanced: 24, quality: 30 };
  const SIZE_SCALE = { s: 0.84, m: 1, l: 1.1, xl: 1.2 };
  const fontsLoaded = new Set();

  let run = null;
  let offsetCache = { lines: null, style: '', offsets: [] };
  // E1: the smoke window is invisible by design. Measuring mode lets the loop
  // run there without changing the normal "nothing is drawn while hidden" rule.
  let measuring = false;

  const lv = () => window.CMLyricVideo;
  const esc = (value) =>
    window.CMText && window.CMText.esc
      ? window.CMText.esc(value)
      : String(value == null ? '' : value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  function seedOf(text) {
    if (window.CMText && window.CMText.stringSeed) return window.CMText.stringSeed(String(text));
    let h = 2166136261;
    for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return h >>> 0;
  }

  function perf() {
    const value = document.documentElement.dataset.perf;
    return FPS[value] ? value : 'balanced';
  }

  // 2.15: the frame rate comes from the performance settings (html[data-perf-fps],
  // custom values included); the old table stays the fallback.
  function stageFps() {
    const value = Number(document.documentElement.dataset.perfFps);
    return Number.isFinite(value) && value >= 5 ? Math.min(60, value) : FPS[perf()];
  }

  // 2.15: CleanMusic is not the active window and nothing should be drawn.
  let suspended = false;

  function reducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // Hidden fullscreen player or lyrics box: nothing to draw. The smoke test
  // switches `measuring` on for its own invisible window.
  function stageVisible(stage) {
    return (measuring || (!document.hidden && !suspended)) && stage.isConnected && !stage.closest('[hidden]');
  }

  function setWatch(r, on) {
    const viz = window.CMVisualizer;
    if (!viz || !viz.setWatching || r.watching === on) return;
    r.watching = on;
    try {
      viz.setWatching(on, 'lyrics');
    } catch {
      /* the visualizer is optional */
    }
  }

  function ensureFonts(style) {
    if (!document.fonts || !document.fonts.load) return;
    for (const spec of FONTS[style] || []) {
      if (fontsLoaded.has(spec)) continue;
      fontsLoaded.add(spec);
      document.fonts
        .load(spec)
        .then(() => {
          if (run && run.style === style) refit(run);
        })
        .catch(() => {});
    }
  }

  /* --- Lifecycle ------------------------------------------------------------ */

  /**
   * opts: { style, lines, index, time: () => seconds, colors: ['#hex', '#hex'] | null,
   *         artwork, title, artist, album, playlist, size: 's'|'m'|'l'|'xl',
   *         heart: boolean (Kino heart, opt-in),
   *         photos: [url | { url, relative, folderName, … }], photosOn: boolean,
   *         photoMode: back|side|slot|frame|split|none|auto,
   *         photoInterval: line|frame|seconds, photoRandom, photoFade, photoDim,
   *         photoBlur, photoKenBurns, photoFocus, photoContext (own image folder,
   *         2.6.3; placement and frames 2.7),
   *         preview: boolean (menu preview, never reads the audio analysis),
   *         intensity: 0.5…1.5, density: 0.6…1.6, tone: 'auto'|'light'|'dark',
   *         effects: boolean (false hides decorative aria-hidden layers) }
   */
  function render(stage, opts) {
    const LV = lv();
    if (!stage || !LV) return;
    const style = LV.isStyle(opts && opts.style) ? opts.style : 'lyricvideo';
    if (!run || run.stage !== stage || run.style !== style) {
      stop();
      run = {
        stage,
        style,
        opts,
        raf: 0,
        timer: 0,
        last: 0,
        beat: 0,
        watching: false,
        chunks: [],
        chunkIndex: -1,
        lineKey: '',
        photoKey: '',
        photoSlot: -1,
        stamps: [],
        lastFrame: 0,
        dark: false,
        lastFlip: 0,
        portrait: null,
        ro: null,
        // 2.7: pause detection without app.js (time stands still) and a
        // "loud" class for the beat-driven party props.
        lastTime: 0,
        still: 0,
        hold: false,
        loud: false,
      };
      setupStage(run);
      if (window.ResizeObserver) {
        run.ro = new ResizeObserver(() => {
          if (run && run.stage === stage) refit(run);
        });
        run.ro.observe(stage);
      }
    }
    const r = run;
    r.opts = opts;
    r.reduced = reducedMotion();
    r.scale = SIZE_SCALE[opts.size] || 1;
    r.preview = opts.preview === true;
    r.intensity = Math.max(0.5, Math.min(1.5, Number(opts.intensity) || 1));
    r.density = Math.max(0.6, Math.min(1.6, Number(opts.density) || 1));
    r.tone = ['light', 'dark'].includes(opts.tone) ? opts.tone : 'auto';
    stage.classList.toggle('ls-reduced', r.reduced);
    stage.classList.toggle('ls-preview', r.preview);
    stage.classList.toggle('ls-plain', opts.effects === false);
    if (r.tone === 'auto') delete stage.dataset.tone;
    else stage.dataset.tone = r.tone;
    ensureFonts(style);
    // A new photo folder (or switching the photos on/off) rebuilds the frame,
    // so diary/news pick the new slot picture straight away.
    const photoKey = photosKey(r);
    if (photoKey !== r.photoKey) {
      r.photoKey = photoKey;
      r.lineKey = '';
    }
    if (style === 'lyricvideo') renderStacked(r);
    else prepareLine(r);
    renderCast(r);
    renderPhotos(r);
    schedule(r);
  }

  function stop() {
    const r = run;
    if (!r) return;
    run = null;
    if (r.raf) cancelAnimationFrame(r.raf);
    if (r.timer) clearTimeout(r.timer);
    if (r.ro) r.ro.disconnect();
    setWatch(r, false);
  }

  function schedule(r, delay = 0) {
    if (r !== run || r.raf || r.timer) return;
    // 2.15: wait on a timer until shortly before the next frame is due – an
    // animation frame on every vsync keeps the GPU busy at the display rate.
    if (delay > 8) {
      r.timer = setTimeout(() => {
        r.timer = 0;
        schedule(r);
      }, delay - 4);
      return;
    }
    r.raf = requestAnimationFrame((now) => tick(r, now));
  }

  function tick(r, now) {
    r.raf = 0;
    if (r !== run) return;
    if (!r.stage.isConnected) {
      stop();
      return;
    }
    if (!stageVisible(r.stage)) {
      // Fullscreen closed or window hidden: no drawing, no analysis – check again later.
      setWatch(r, false);
      r.timer = setTimeout(() => {
        r.timer = 0;
        schedule(r);
      }, 400);
      return;
    }
    const interval = 1000 / stageFps();
    if (now - r.last >= interval - 6) {
      r.last = now;
      frame(r, now);
    }
    schedule(r, interval - (performance.now() - r.last));
  }

  function frame(r, now) {
    // E1 (2.6.3): keep the last ~180 drawn frames for the performance report.
    // A hidden window or reduced motion is not representative, so it does not
    // count. Saver stays in: it has its own (lower) hint threshold.
    if (!r.reduced && !r.preview && (!document.hidden || measuring)) {
      r.lastFrame = now;
      r.stamps.push(now);
      if (r.stamps.length > 180) r.stamps.splice(0, r.stamps.length - 180);
    }
    // 2.7: a paused player leaves currentTime standing still. Pausing the CSS
    // loops from here keeps stars, records and reels in sync without app.js.
    const nowTime = currentTime(r);
    if (!r.preview) {
      if (Math.abs(nowTime - r.lastTime) < 0.001) r.still += 1;
      else r.still = 0;
      const stillLimit = Math.max(6, Math.round(stageFps() / 3));
      const hold = r.still >= stillLimit;
      if (hold !== r.hold) {
        r.hold = hold;
        r.stage.classList.toggle('ls-hold', hold);
      }
      r.lastTime = nowTime;
    }
    const viz = window.CMVisualizer;
    // A menu preview never touches the real audio analysis: it keeps its own
    // gentle pulse, so opening the picker cannot wake or redirect the player.
    const wantsAudio = !r.reduced && !r.preview;
    setWatch(r, wantsAudio);
    let bands = null;
    if (viz && wantsAudio) {
      try {
        // spectrum() also refreshes level() while no visualizer loop runs.
        bands = viz.spectrum ? viz.spectrum(48) : null;
      } catch {
        bands = null;
      }
    }
    if (r.preview) {
      const time = currentTime(r);
      r.beat = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(time * 3.1), 3);
      r.stage.style.setProperty('--ls-beat', (r.beat * r.intensity).toFixed(3));
    } else if (!r.reduced && viz) {
      const level = viz.level ? viz.level() : 0;
      r.beat += (Math.min(1, level * 1.4) - r.beat) * 0.35;
      r.stage.style.setProperty('--ls-beat', (r.beat * r.intensity).toFixed(3));
      if (r.style === 'lyricvideo') pulseStacked(r, now, viz);
    }
    // B1: a loud passage shows the extra party props and speeds up warp.
    const loud = !r.reduced && r.beat > 0.55;
    if (loud !== r.loud) {
      r.loud = loud;
      r.stage.classList.toggle('ls-loud', loud);
    }
    if (r.style !== 'lyricvideo') {
      const index = lv().activeChunk(r.chunks, currentTime(r));
      if (index !== r.chunkIndex) showChunk(r, index);
    }
    // Timed / per-frame photo changes happen without a new lyric line.
    if (r.opts && r.opts.photosOn === true) {
      const slot = photoSlot(r);
      if (slot !== r.photoSlot) {
        // Film/polaroid draw the picture inside their own frame, so a new
        // interval slot rebuilds the current lyric frame as well.
        const inline = r.style === 'film' || r.style === 'polaroid';
        renderPhotos(r);
        if (inline) showChunk(r, r.chunkIndex);
      }
    }
    if (r.style === 'cinema' && !r.reduced && !r.preview) drawSpectrum(r, bands);
    if (r.style === 'glitch') updateGlitchHud(r);
    paintStageWords(r);
  }

  // C1: mark the word that is being sung right now. Every style renders its
  // words with the shared `.ls-w` class; showChunk()/renderStacked() write the
  // time onto the node, this pass only moves the "now" class (no re-render).
  function paintStageWords(r) {
    const nodes = r.stage.querySelectorAll('.ls-w[data-lw-time]');
    if (!nodes.length) return;
    const now = currentTime(r);
    let active = null;
    let best = -Infinity;
    nodes.forEach((node) => {
      const time = Number(node.dataset.lwTime);
      if (Number.isFinite(time) && time <= now + 0.01 && time >= best) {
        best = time;
        active = node;
      }
    });
    nodes.forEach((node) => node.classList.toggle('ls-word-now', node === active));
  }

  function currentTime(r) {
    try {
      return Number(r.opts.time()) || 0;
    } catch {
      return 0;
    }
  }

  /* --- Stage skeletons --------------------------------------------------------- */

  // A wall of flames: one teardrop (50,4)-(82,64)-(50,100)-(18,64), used at
  // different sizes along the fire side (0..200 × 0..100 per SVG).
  const FLAME_PATH =
    'M50 4 C 61 28 82 40 82 64 C 82 84 68 100 50 100 C 32 100 18 84 18 64 ' +
    'C 18 46 30 34 36 18 C 38 36 45 42 50 48 C 54 34 54 18 50 4 Z';
  const FLAME_OUTER = [
    { x: -10, sx: 0.34, sy: 0.52 },
    { x: 12, sx: 0.4, sy: 0.86 },
    { x: 44, sx: 0.34, sy: 0.62 },
    { x: 66, sx: 0.42, sy: 1 },
    { x: 104, sx: 0.34, sy: 0.7 },
    { x: 126, sx: 0.4, sy: 0.9 },
    { x: 158, sx: 0.34, sy: 0.58 },
    { x: 180, sx: 0.3, sy: 0.42 },
  ];
  const FLAME_INNER = [
    { x: -2, sx: 0.26, sy: 0.4 },
    { x: 30, sx: 0.3, sy: 0.54 },
    { x: 66, sx: 0.24, sy: 0.44 },
    { x: 100, sx: 0.3, sy: 0.58 },
    { x: 136, sx: 0.26, sy: 0.46 },
    { x: 166, sx: 0.24, sy: 0.34 },
  ];

  function flameMarkup(list) {
    return list
      .map(
        (flame, i) =>
          `<path d="${FLAME_PATH}" style="--i:${i}" transform="translate(${flame.x} ${(100 - 100 * flame.sy).toFixed(1)}) scale(${flame.sx} ${flame.sy})" />`
      )
      .join('');
  }

  // Small interface icons (2.13) – own geometry, 24 × 24, stroke = currentColor.
  const PHONE_ICONS = {
    message: '<path d="M4 5.5h16v10.5H9l-5 4V5.5z" />',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18M16 14.5h2" />',
    weather: '<circle cx="9" cy="9" r="3.4" /><path d="M9 2.6V1M9 17v-1.6M2.6 9H1M17 9h-1.6M4.5 4.5 3.4 3.4M14.6 14.6l-1.1-1.1M4.5 13.5l-1.1 1.1" /><path d="M11 17.5h7a3 3 0 0 0 .2-6 4.2 4.2 0 0 0-7.8 1.1A2.6 2.6 0 0 0 11 17.5z" />',
    alarm: '<circle cx="12" cy="13" r="7.4" /><path d="M12 9.4V13l2.6 1.6M4.4 4.2 2.8 5.8M19.6 4.2l1.6 1.6" />',
    maps: '<path d="M12 21s-6.4-6.1-6.4-11a6.4 6.4 0 1 1 12.8 0C18.4 14.9 12 21 12 21z" /><circle cx="12" cy="10" r="2.3" />',
    clock: '<circle cx="12" cy="12" r="8.4" /><path d="M12 7v5.2l3.4 2" />',
    photos: '<rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="M3 16l5-5 4 4 3-3 6 6" /><circle cx="8" cy="9" r="1.6" />',
    news: '<rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M7 9h6M7 12h10M7 15h10" />',
    music: '<path d="M9 18V6l10-2v11" /><circle cx="6.5" cy="18.2" r="2.6" /><circle cx="16.5" cy="15.2" r="2.6" />',
  };

  function phoneIcon(kind) {
    const path = PHONE_ICONS[kind] || PHONE_ICONS.music;
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  }

  // An 11 × 8 pixel invader (own drawing) as SVG blocks.
  const INVADER = [
    '00100000100',
    '00010001000',
    '00111111100',
    '01101110110',
    '11111111111',
    '10111111101',
    '10100000101',
    '00011011000',
  ];

  function arcadeInvader() {
    const cells = INVADER.flatMap((row, y) =>
      Array.from(row)
        .map((cell, x) => (cell === '1' ? `<rect x="${x}" y="${y}" width="1" height="1" />` : ''))
        .join('')
    ).join('');
    return `<svg class="lar-invader" viewBox="0 0 11 8" aria-hidden="true">${cells}</svg>`;
  }

  function setupStage(r) {
    const { stage, style } = r;
    stage.removeAttribute('style');
    if (style === 'lyricvideo') return; // rebuilt per line by renderStacked
    stage.className = `ly-kinetic ly-k-${style} ls-stage ls-${style}`;
    if (style === 'cinema') {
      stage.innerHTML = `
        <div class="lc-ground" aria-hidden="true"></div>
        <div class="lc-scratch" aria-hidden="true"></div>
        <svg class="lc-heart" viewBox="0 0 100 92" aria-hidden="true"><path d="M50 90 C 18 66 2 48 2 28 C 2 13 13 2 27 2 C 38 2 46 9 50 18 C 54 9 62 2 73 2 C 87 2 98 13 98 28 C 98 48 82 66 50 90 Z" /><path class="lc-crack" d="M50 18 L 45 34 L 54 46 L 46 60 L 52 72 L 49 88" /></svg>
        <div class="ls-frames"></div>
        <canvas class="lc-spectrum" aria-hidden="true"></canvas>`;
    } else if (style === 'glitch') {
      stage.innerHTML = `
        <div class="lg-ground" aria-hidden="true"></div>
        <div class="lg-scan" aria-hidden="true"></div>
        <div class="ls-frames"></div>
        <div class="lg-hud" aria-hidden="true"><span><i class="lg-rec"></i>REC</span><span class="lg-time">00:00</span></div>`;
    } else if (style === 'synthwave') {
      stage.innerHTML = `
        <div class="ly-sky" aria-hidden="true"></div>
        <div class="ly-sun" aria-hidden="true"></div>
        <div class="ly-horizon" aria-hidden="true"></div>
        <div class="ly-grid" aria-hidden="true"></div>
        <div class="ls-frames"></div>`;
    } else if (style === 'comic') {
      stage.innerHTML = `<div class="lcm-halftone" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'revolt') {
      stage.innerHTML = `<div class="lr-ground" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'story') {
      stage.innerHTML = `<div class="ls2-wash" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'diary') {
      stage.innerHTML = `<div class="ldy-paper" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'news') {
      stage.innerHTML = `<div class="lnw-paper" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'terminal') {
      stage.innerHTML = `<div class="ltm-bg" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'tunnel') {
      stage.innerHTML = `<div class="ltn-bg" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'chat') {
      stage.innerHTML = `<div class="lch-wall" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'aurora') {
      stage.innerHTML = `<div class="lau-sky" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="lau-grain" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'snowglobe') {
      const seed = seedOf(`snowglobe:${(r.opts && r.opts.title) || ''}`);
      const flakes = (count, salt) =>
        lv()
          .snowField(seed + salt, count)
          .map(
            (f) =>
              `<i class="lsg-flake${f.soft ? ' lsg-soft' : ''}" style="--x:${f.x}%;--s:${f.size};--t:${f.dur}s;--dl:${f.delay}s;--dr:${f.drift};--y:${Math.round(f.delay * 8)}%"></i>`
          )
          .join('');
      stage.innerHTML = `
        <div class="lsg-fall" aria-hidden="true">${flakes(26, 0)}</div>
        <div class="lsg-globe" aria-hidden="true">
          <div class="lsg-ball"><div class="lsg-snow">${flakes(34, 17)}</div><div class="lsg-hill"></div></div>
          <div class="lsg-base"><i></i></div>
        </div>
        <div class="ls-frames"></div>
        <div class="lsg-globe lsg-over" aria-hidden="true"><div class="lsg-shine"></div></div>`;
      sizeSnowglobe(r);
    } else if (style === 'concert') {
      const crowd = lv().crowdPath(seedOf(`crowd:${(r.opts && r.opts.title) || ''}`), 30);
      stage.innerHTML = `
        <div class="lcn-haze" aria-hidden="true"></div>
        <div class="ls-frames"></div>
        <svg class="lcn-crowd" viewBox="0 0 1000 220" preserveAspectRatio="none" aria-hidden="true"><path d="${crowd}" /></svg>
        <div class="lcn-floor" aria-hidden="true"></div>`;
    } else if (style === 'swiss') {
      stage.innerHTML = `<div class="lsw-grid" aria-hidden="true"></div><div class="ls-frames"></div>`;
    } else if (style === 'inferno') {
      const seed = seedOf(`inferno:${(r.opts && r.opts.title) || ''}`);
      const embers = lv()
        .emberField(seed, 22)
        .map(
          (e) =>
            `<i style="--x:${e.x}%;--s:${e.size};--t:${e.dur}s;--dl:${e.delay}s;--dr:${e.drift}vw;--ec:var(--lfi-${e.hot ? 'fire0' : 'ember'})"></i>`
        )
        .join('');
      const bolts = lv()
        .boltField(seed, 4)
        .map(
          (b) =>
            `<polyline class="lfi-bolt lfi-bolt-${b.tone}" points="${b.points}" style="--bw:${b.width}px;--bd:${b.delay}s" />`
        )
        .join('');
      stage.innerHTML = `
        <div class="lfi-ground" aria-hidden="true">
          <i class="lfi-side lfi-side-a"></i>
          <i class="lfi-side lfi-side-b"></i>
          <div class="lfi-tongues">
            <svg class="lfi-flame lfi-flame-a" viewBox="0 0 200 100" preserveAspectRatio="none">
              <defs>
                <linearGradient id="lfi-fire-a" x1="0" y1="1" x2="0" y2="0">
                  <stop class="lfi-stop-hot" offset="0" />
                  <stop class="lfi-stop-mid" offset="0.42" />
                  <stop class="lfi-stop-deep" offset="1" />
                </linearGradient>
              </defs>
              ${flameMarkup(FLAME_OUTER)}
            </svg>
            <svg class="lfi-flame lfi-flame-b" viewBox="0 0 200 100" preserveAspectRatio="none">
              <defs>
                <linearGradient id="lfi-fire-b" x1="0" y1="1" x2="0" y2="0">
                  <stop class="lfi-stop-hot" offset="0" />
                  <stop class="lfi-stop-mid" offset="0.55" />
                  <stop class="lfi-stop-deep" offset="1" />
                </linearGradient>
              </defs>
              ${flameMarkup(FLAME_INNER)}
            </svg>
          </div>
          <svg class="lfi-bolts" viewBox="0 0 100 100" preserveAspectRatio="none">${bolts}</svg>
          <div class="lfi-embers">${embers}</div>
          <i class="lfi-seam"></i>
        </div>
        <div class="ls-frames"></div>`;
    } else if (style === 'warp') {
      const seed = seedOf(`warp:${(r.opts && r.opts.title) || ''}`);
      // B1: three parallax planes (far/slow to near/fast) plus hyperspace lines.
      const layerCounts = [36, 24, 14];
      const stars = layerCounts
        .map((count, layer) => {
          const field = lv()
            .starField(seed + layer * 977, count, { layer })
            .map(
              (s) =>
                `<i class="lwp-star lwp-tone-${s.tone}" style="--x:${s.x}vmax;--y:${s.y}vmax;--s:${s.size}rem;--t:${s.dur}s;--dl:${s.delay}s"></i>`
            )
            .join('');
          return `<div class="lwp-layer lwp-layer-${layer}" aria-hidden="true">${field}</div>`;
        })
        .join('');
      const hyper = lv()
        .starField(seed + 55, 10, { hyper: true })
        .map(
          (s) =>
            `<i class="lwp-hyper" style="--a:${((Math.atan2(s.y, s.x) * 180) / Math.PI).toFixed(1)}deg;--t:${s.dur}s;--dl:${s.delay}s;--len:${s.streak}vmax"></i>`
        )
        .join('');
      stage.innerHTML = `
        <div class="lwp-sky" aria-hidden="true"></div>
        <div class="lwp-nebula" aria-hidden="true"></div>
        <div class="lwp-stars" aria-hidden="true">${stars}</div>
        <div class="lwp-hypers" aria-hidden="true">${hyper}</div>
        <div class="lwp-planet" aria-hidden="true"><i class="lwp-surface"></i><b class="lwp-rings"></b><b class="lwp-rings lwp-rings-b"></b></div>
        <div class="ls-frames"></div>`;
    } else if (style === 'vinyl') {
      const art = r.opts && r.opts.artwork ? `<img src="${esc(r.opts.artwork)}" alt="" loading="lazy" />` : '';
      stage.innerHTML = `
        <div class="lvn-room" aria-hidden="true"></div>
        <div class="ls-frames"></div>
        <div class="lvn-table" aria-hidden="true">
          <div class="lvn-deck">
            <i class="lvn-disc"><i class="lvn-grooves"></i><i class="lvn-label">${art}<i class="lvn-hole"></i></i><i class="lvn-sheen"></i></i>
            <i class="lvn-strobe"></i>
            <i class="lvn-arm"><i class="lvn-head"></i></i>
          </div>
        </div>`;
    } else if (style === 'confetti') {
      const seed = seedOf(`confetti:${(r.opts && r.opts.title) || ''}`);
      // B1: the base rain is always visible, extra pieces/balloons join in a
      // loud passage (`ls-loud`), streamers hang from the top.
      const pieces = lv()
        .confettiField(seed, 30)
        .map(
          (piece, i) =>
            `<i class="lcf-piece lcf-tone-${piece.tone}${piece.tall ? ' lcf-tall' : ''}${i % 3 === 0 ? ' lcf-extra' : ''}" style="--x:${piece.x}%;--dl:${piece.delay}s;--t:${piece.dur}s;--dr:${piece.drift}vw;--sp:${piece.spin}deg;--s:${piece.size}vmin"></i>`
        )
        .join('');
      const props = lv().partyProps(seed + 31, 6);
      const balloons = props.balloons
        .map(
          (b) =>
            `<i class="lcf-balloon lcf-tone-${b.tone}" style="--x:${b.x}%;--s:${b.size}vmin;--t:${b.dur}s;--dl:${b.delay}s;--dr:${b.drift}vw"></i>`
        )
        .join('');
      const streamers = props.streamers
        .map(
          (s) =>
            `<i class="lcf-streamer lcf-tone-${s.tone}" style="--x:${s.x}%;--l:${s.len}vmin;--t:${s.dur}s;--dl:${s.delay}s;--dr:${s.drift}vw;--r:${s.rot}deg"></i>`
        )
        .join('');
      stage.innerHTML = `
        <div class="lcf-sky" aria-hidden="true"></div>
        <div class="lcf-glow" aria-hidden="true"></div>
        <div class="lcf-streamers" aria-hidden="true">${streamers}</div>
        <div class="lcf-pieces" aria-hidden="true">${pieces}</div>
        <div class="lcf-balloons" aria-hidden="true">${balloons}</div>
        <div class="ls-frames"></div>`;
    } else if (style === 'film') {
      const seed = seedOf(`film:${(r.opts && r.opts.title) || ''}`);
      const grain = lv()
        .filmGrain(seed, 26)
        .map(
          (g) =>
            `<i style="--x:${g.x}%;--y:${g.y}%;--s:${g.size}rem;--o:${g.opacity};--dl:${g.delay}s"></i>`
        )
        .join('');
      stage.innerHTML = `
        <div class="lfm-room" aria-hidden="true"></div>
        <div class="lfm-beam" aria-hidden="true"></div>
        <div class="lfm-band" aria-hidden="true"><i class="lfm-perf"></i><i class="lfm-perf lfm-perf-b"></i></div>
        <div class="lfm-grain" aria-hidden="true">${grain}</div>
        <div class="ls-frames"></div>`;
    } else if (style === 'tape') {
      stage.innerHTML = `
        <div class="lta-room" aria-hidden="true"></div>
        <div class="ls-frames"></div>
        <div class="lta-deck" aria-hidden="true">
          <div class="lta-shell">
            <div class="lta-window"><i class="lta-reel lta-reel-a"><b></b><b></b><b></b></i><i class="lta-reel lta-reel-b"><b></b><b></b><b></b></i><i class="lta-tape"></i></div>
            <div class="lta-strip"><span>TYPE II</span><span>HIGH BIAS</span><span>60</span></div>
          </div>
        </div>`;
    } else if (style === 'polaroid') {
      stage.innerHTML = `
        <div class="lpo-room" aria-hidden="true"></div>
        <div class="lpo-string" aria-hidden="true"></div>
        <div class="lpo-deco" aria-hidden="true"><i class="lpo-card lpo-deco-a"><b></b></i><i class="lpo-card lpo-deco-b"><b></b></i><i class="lpo-card lpo-deco-c"><b></b></i></div>
        <div class="ls-frames"></div>`;
    } else if (style === 'vhs') {
      stage.innerHTML = `
        <div class="lvh-room" aria-hidden="true"></div>
        <div class="lvh-scan" aria-hidden="true"></div>
        <div class="lvh-track" aria-hidden="true"></div>
        <div class="ls-frames"></div>
        <div class="lvh-hud" aria-hidden="true">
          <span class="lvh-play">PLAY ▶</span><span class="lvh-pause">PAUSE ❚❚</span>
          <span class="lvh-clock">00:00:00</span>
          <span class="lvh-count">SP 00:00</span>
        </div>`;
    } else if (style === 'reels') {
      const seed = seedOf(`reels:${(r.opts && r.opts.title) || ''}`);
      const segs = Math.max(1, Math.min(12, ((r.opts && r.opts.lines) || []).length || 1));
      const progress = Array.from({ length: segs }, () => '<i></i>').join('');
      const reactions = lv()
        .reactionField(seed, 14)
        .map(
          (item) =>
            `<i class="lrl-reaction lrl-${item.kind}" style="--x:${item.x}%;--s:${item.size};--t:${item.dur}s;--dl:${item.delay}s;--dr:${item.drift}">${item.kind === 'note' ? '♪' : item.kind === 'star' ? '✦' : '♥'}</i>`
        )
        .join('');
      const art = r.opts && r.opts.artwork ? `<img src="${esc(r.opts.artwork)}" alt="" />` : '<b>♥</b>';
      stage.innerHTML = `
        <div class="lrl-bg" aria-hidden="true"><i class="lrl-blob lrl-blob-a"></i><i class="lrl-blob lrl-blob-b"></i><i class="lrl-vignette"></i></div>
        <div class="lrl-reactions" aria-hidden="true">${reactions}</div>
        <div class="ls-frames"></div>
        <header class="lrl-head">
          <div class="lrl-progress">${progress}</div>
          <div class="lrl-who">
            <span class="lrl-avatar">${art}</span>
            <span class="lrl-name"><b class="lrl-handle">@cleanmusic</b><small>Originalton</small></span>
            <span class="lrl-follow">Folgen</span>
          </div>
        </header>
        <aside class="lrl-rail">
          <span class="lrl-act lrl-act-heart"><span class="lrl-ico">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C5 16 2 12 2 8.4 2 5.4 4.3 3 7.3 3c1.9 0 3.6 1 4.7 2.6C13.1 4 14.8 3 16.7 3 19.7 3 22 5.4 22 8.4 22 12 19 16 12 21z"/></svg>'}</span><b class="lrl-likes">0</b></span>
          <span class="lrl-act"><span class="lrl-ico">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H4l2.2-3.3A8 8 0 1 1 21 12z"/></svg>'}</span><b class="lrl-comments">0</b></span>
          <span class="lrl-act"><span class="lrl-ico">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11 21 3l-6 18-3.4-7.2L3 11z"/></svg>'}</span><b class="lrl-shares">0</b></span>
          <span class="lrl-disc">${art}</span>
        </aside>
        <footer class="lrl-foot"><b class="lrl-sound">♪ CleanMusic</b><small>Titel · Artist</small></footer>`;
      paintReels(r);
    } else if (style === 'phone') {
      const layout = lv().phoneFrame({ words: [] }, seedOf(`phone:${(r.opts && r.opts.title) || ''}`), {
        title: r.opts && r.opts.title,
        artist: r.opts && r.opts.artist,
        time: 0,
        text: '',
      });
      const art = r.opts && r.opts.artwork ? `<img src="${esc(r.opts.artwork)}" alt="" />` : '<b>♪</b>';
      const eq = '<i></i><i></i><i></i><i></i><i></i><i></i><i></i>';
      stage.innerHTML = `
        <div class="lph-bg" aria-hidden="true"><i class="lph-glow"></i></div>
        <div class="lph-phone">
          <div class="lph-notch" aria-hidden="true"></div>
          <div class="lph-status">
            <span class="lph-clock">21:07</span>
            <span class="lph-status-r"><i class="lph-sig" data-bars="${layout.signal}"></i><i class="lph-wifi"></i><i class="lph-batt"><b></b></i></span>
          </div>
          <div class="lph-lock">
            <div class="lph-bigclock">21:07</div>
            <div class="lph-date">Dienstag, 9. Dezember</div>
            <div class="lph-widget">
              <span class="lph-cover">${art}</span>
              <span class="lph-song"><b>CleanMusic</b><small>Titel · Artist</small></span>
              <span class="lph-eq">${eq}</span>
              <span class="lph-pos">0:00 / 3:30</span>
            </div>
          </div>
          <div class="ls-frames lph-notes"></div>
          <div class="lph-bottom" aria-hidden="true"><i class="lph-torch"></i><i class="lph-cam"></i></div>
          <div class="lph-homebar" aria-hidden="true"></div>
        </div>`;
      sizePhone(r);
    } else if (style === 'drive') {
      const stars = Array.from({ length: 26 }, (_, i) => {
        const x = (i * 37 + 13) % 100;
        const y = (i * 53 + 7) % 54;
        const size = 0.6 + ((i * 29) % 10) / 10;
        return `<i class="ldr-star" style="--x:${x}%;--y:${y}%;--s:${size.toFixed(2)};--dl:${(i % 7) * 0.6}s"></i>`;
      }).join('');
      const dashes = Array.from({ length: 9 }, (_, i) => `<i style="--i:${i}"></i>`).join('');
      stage.innerHTML = `
        <div class="ldr-sky">
          <div class="ldr-stars" aria-hidden="true">${stars}</div>
          <i class="ldr-moon"></i>
          <div class="ldr-skyline"><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b></div>
          <div class="ldr-haze"></div>
        </div>
        <div class="ldr-ground">
          <div class="ldr-road"><i class="ldr-edge ldr-edge-l"></i><i class="ldr-edge ldr-edge-r"></i><div class="ldr-lane" aria-hidden="true">${dashes}</div></div>
          <div class="ldr-lights" aria-hidden="true"><i class="ldr-pole ldr-pole-l"></i><i class="ldr-pole ldr-pole-r"></i></div>
        </div>
        <div class="ls-frames"></div>
        <div class="ldr-glass" aria-hidden="true"><i class="ldr-rain"></i><i class="ldr-fog"></i><i class="ldr-reflect"></i></div>
        <div class="ldr-hud">
          <span class="ldr-speed"><b>0</b><small>km/h</small></span>
          <span class="ldr-gear">D</span>
          <span class="ldr-chip ldr-fm">FM 104.6</span>
        </div>`;
    } else if (style === 'arcade') {
      stage.innerHTML = `
        <div class="lar-room" aria-hidden="true"></div>
        <div class="lar-cab">
          <div class="lar-screen">
            <div class="lar-scan" aria-hidden="true"></div>
            <div class="lar-hud">
              <span class="lar-hud-row"><b>SCORE</b><b class="lar-score">000000</b></span>
              <span class="lar-hud-row"><b>HI</b><b class="lar-hi">004800</b></span>
              <span class="lar-hud-row"><b>LVL</b><b class="lar-level">01</b></span>
              <span class="lar-lives">♥♥♥</span>
            </div>
            <div class="ls-frames"></div>
            <div class="lar-foot"><span class="lar-combo">COMBO x1</span><span class="lar-hint">INSERT COIN</span></div>
            <div class="lar-power"><i></i></div>
          </div>
        </div>`;
    } else if (style === 'aquarium') {
      const seed = seedOf(`aquarium:${(r.opts && r.opts.title) || ''}`);
      const bubbles = lv()
        .bubbleField(seed, 22)
        .map(
          (b) =>
            `<i class="laq-bubble" style="--x:${b.x}%;--s:${b.size};--t:${b.dur}s;--dl:${b.delay}s;--dr:${b.drift}"></i>`
        )
        .join('');
      const fish = lv()
        .fishFlock(seed + 11, 6)
        .map(
          (f) =>
            `<i class="laq-fish laq-tone-${f.tone}${f.dir < 0 ? ' laq-flip' : ''}" style="--x:${f.x}%;--y:${f.y}%;--s:${f.size};--t:${f.dur}s;--dl:${f.delay}s"><svg viewBox="0 0 40 20" aria-hidden="true"><path d="M2 10C8 3 20 2 28 6l6-4v16l-6-4C20 18 8 17 2 10z" /><circle cx="8.5" cy="9" r="1.3" class="laq-eye" /></svg></i>`
        )
        .join('');
      const weeds = Array.from({ length: 7 }, (_, i) => `<i style="--i:${i}" class="laq-weed"></i>`).join('');
      stage.innerHTML = `
        <div class="laq-water" aria-hidden="true"><i class="laq-ray laq-ray-a"></i><i class="laq-ray laq-ray-b"></i><i class="laq-ray laq-ray-c"></i><i class="laq-caustic"></i></div>
        <div class="laq-fish-layer" aria-hidden="true">${fish}</div>
        <div class="laq-bubbles" aria-hidden="true">${bubbles}</div>
        <div class="laq-floor" aria-hidden="true"><div class="laq-sand"></div><div class="laq-weeds">${weeds}</div></div>
        <div class="ls-frames"></div>
        <div class="laq-hud">
          <span class="laq-chip laq-depth">0,0 m</span>
          <span class="laq-chip laq-o2"><i><b></b></i>O₂ 78 %</span>
        </div>`;
    } else {
      // cards (and any future plain stage)
      stage.innerHTML = '<div class="ls-frames"></div>';
    }
  }

  /* --- Plugin stage: figures behind the words (Plugin-API v3, "stage") -------- */

  const CAST_LANDSCAPE = [
    { x: 10, h: 62 },
    { x: 90, h: 62 },
    { x: 24, h: 42 },
    { x: 76, h: 42 },
    { x: 50, h: 34 },
    { x: 38, h: 30 },
  ];
  const CAST_PORTRAIT = [
    { x: 14, h: 40 },
    { x: 86, h: 40 },
    { x: 22, h: 30 },
    { x: 78, h: 30 },
    { x: 50, h: 24 },
    { x: 38, h: 22 },
  ];

  function sceneKey(scene) {
    if (!scene || !Array.isArray(scene.characters) || !scene.characters.length) return '';
    let hash = 2166136261;
    const value = [
      scene.game,
      scene.label ? '1' : '0',
      scene.accent,
      scene.size,
      scene.characters.map((character) => [character.src, character.name, character.anchor, character.motion, character.scale].join('|')).join('~'),
    ].join('~');
    for (const char of value) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
    return String(hash >>> 0);
  }

  function castMarkup(scene) {
    const portrait = window.innerHeight > window.innerWidth * 1.1;
    const rows = portrait ? CAST_PORTRAIT : CAST_LANDSCAPE;
    const size = Math.max(0.5, Math.min(1.4, Number(scene.size) || 1));
    return scene.characters
      .slice(0, 6)
      .map((character, index) => {
        const row = rows[Math.min(index, rows.length - 1)];
        const height = Math.max(12, Math.min(88, row.h * size * (Number(character.scale) || 1)));
        const anchor = ['left', 'right', 'center'].includes(character.anchor) ? character.anchor : index % 2 ? 'right' : 'left';
        const motion = ['bounce', 'sway', 'pulse', 'float', 'stomp'].includes(character.motion) ? character.motion : 'bounce';
        const name = scene.label && character.name ? `<figcaption>${esc(character.name)}</figcaption>` : '';
        return `<figure class="ls-cast-char ls-cast-${anchor} ls-cast-motion-${motion}" style="--x:${row.x}%;--h:${height.toFixed(1)};--delay:${(index * 0.07).toFixed(2)}s;--dim:${index > 1 ? 0.64 : 1}"><img src="${esc(character.src)}" alt="" draggable="false" />${name}</figure>`;
      })
      .join('');
  }

  function renderCast(r, force) {
    const scene = r.opts && r.opts.scene;
    const key = sceneKey(scene);
    let cast = r.stage.querySelector('.ls-cast');
    if (!scene) {
      if (cast) cast.remove();
      r.sceneKey = '';
      return;
    }
    if (!force && key === r.sceneKey && cast) return;
    const enter = key !== r.sceneKey;
    if (!cast) {
      cast = document.createElement('div');
      const frames = r.stage.querySelector('.ls-frames');
      if (frames && frames.parentNode) frames.parentNode.insertBefore(cast, frames);
      else r.stage.insertBefore(cast, r.stage.firstChild);
    }
    cast.className = `ls-cast${enter ? ' ls-cast-enter' : ''}`;
    if (scene.accent) cast.style.setProperty('--ls-cast-accent', scene.accent);
    cast.innerHTML = castMarkup(scene);
    r.sceneKey = key;
  }

  // app.js hands a new scene over while the lyrics are already running.
  function setScene(scene) {
    if (!run) return false;
    run.opts = Object.assign({}, run.opts, { scene: scene || null });
    renderCast(run, true);
    return true;
  }

  /* --- Own photo folder (2.6.3, placement & frames 2.7) -------------------- */

  // Frame kinds for photoMode 'frame'. The style decides when it fits, else a
  // deterministic kind per title/line keeps a folder varied.
  const PHOTO_FRAME_KINDS = ['polaroid', 'film', 'tape', 'rip', 'round'];
  const PHOTO_STYLE_FRAMES = {
    poster: 'polaroid',
    collage: 'tape',
    comic: 'rip',
    story: 'round',
    cinema: 'film',
  };

  // Backdrop, side panel, built-in slot, framed picture, split stage or none.
  // core/lyricvideo.js owns the per-style defaults (and friendly aliases).
  function photoMode(style, requested) {
    const LV = lv();
    return LV && LV.photoMode ? LV.photoMode(style, requested) : 'back';
  }

  // Photos may be plain URLs (2.6.3) or objects from the folder scanner:
  // { url, relative, folderName, … }. Objects enable A5 grouping by
  // artist/album/playlist without flattening the folder structure.
  function photoItems(r) {
    const raw = r && r.opts && Array.isArray(r.opts.photos) ? r.opts.photos : [];
    const out = [];
    for (const item of raw) {
      if (typeof item === 'string') {
        if (item) out.push({ url: item });
        continue;
      }
      if (item && typeof item === 'object' && typeof item.url === 'string' && item.url) out.push(item);
    }
    return out;
  }

  function photosKey(r) {
    if (!r || !r.opts || r.opts.photosOn !== true) return '';
    const list = photoItems(r);
    if (!list.length) return '';
    let hash = 2166136261;
    const value = list.map((item) => `${item.url}|${item.relative || item.group || ''}`).join('|');
    for (let i = 0; i < value.length; i += 1) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return `${list.length}:${hash >>> 0}`;
  }

  function photoNumber(value, fallback, min, max) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }

  function applyPhotoVars(r) {
    const opts = r.opts || {};
    const fade = photoNumber(opts.photoFade, 0.9, 0, 5);
    const dim = photoNumber(opts.photoDim, 28, 0, 80);
    const blur = photoNumber(opts.photoBlur, 0, 0, 12);
    r.stage.style.setProperty('--ls-photo-fade', `${fade}s`);
    r.stage.style.setProperty('--ls-photo-dim', String(dim / 100));
    r.stage.style.setProperty('--ls-photo-blur', `${blur}px`);
    r.stage.classList.toggle('ls-photo-static', opts.photoKenBurns === false);
  }

  // Interval: line (default), lyric frame/chunk, or a number of seconds. The
  // returned slot is stable, so a redraw never shuffles the picture.
  function photoSlot(r) {
    const raw = String((r.opts && r.opts.photoInterval) == null ? 'line' : r.opts.photoInterval)
      .trim()
      .toLowerCase();
    const line = Math.max(0, Number(r.opts && r.opts.index) || 0);
    if (raw === 'frame' || raw === 'chunk') {
      return line * 1000 + Math.max(0, Number(r.chunkIndex) || 0);
    }
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds > 0) return Math.max(0, Math.floor(currentTime(r) / seconds));
    return line;
  }

  function photoContext(r) {
    const opts = r.opts || {};
    if (opts.photoContext && typeof opts.photoContext === 'object') return opts.photoContext;
    if (opts.artist || opts.album || opts.playlist) {
      return { artist: opts.artist, album: opts.album, playlist: opts.playlist };
    }
    return null;
  }

  // The image for the current slot: stable per title/folder, moves on with
  // the chosen interval; prefers photos from the matching context (A5).
  function currentPhotoInfo(r) {
    if (!r || !r.opts || r.opts.photosOn !== true) return null;
    const items = photoItems(r);
    if (!items.length) return null;
    const url = lv().photoPick(items, photoSlot(r), String(r.opts.title || ''), 1, {
      random: r.opts.photoRandom === true,
      context: photoContext(r),
    });
    if (!url) return null;
    const item = items.find((entry) => entry.url === url) || { url };
    return { url, item };
  }

  function currentPhoto(r) {
    const info = currentPhotoInfo(r);
    return info ? info.url : '';
  }

  // Only diary/news use the built-in slot; an explicit back/none/frame choice
  // must not leave a second picture in their paper layout.
  function photoSlotActive(r) {
    return Boolean(
      r && r.opts && r.opts.photosOn === true && photoMode(r.style, r.opts.photoMode) === 'slot'
    );
  }

  function photoFocus(r, item) {
    const raw = String((item && item.focus) || (r.opts && r.opts.photoFocus) || 'center')
      .trim()
      .toLowerCase();
    const spots = {
      top: '50% 16%',
      upper: '50% 24%',
      center: '50% 50%',
      middle: '50% 50%',
      bottom: '50% 84%',
      lower: '50% 76%',
      left: '18% 50%',
      right: '82% 50%',
    };
    return spots[raw] || '50% 50%';
  }

  function photoFrameKind(r, mode) {
    if (mode !== 'frame') return '';
    const requested = String((r.opts && r.opts.photoMode) || '')
      .trim()
      .toLowerCase();
    if (PHOTO_FRAME_KINDS.includes(requested)) return requested;
    if (PHOTO_STYLE_FRAMES[r.style]) return PHOTO_STYLE_FRAMES[r.style];
    const seed = `${(r.opts && r.opts.title) || ''}|${(r.opts && r.opts.index) || 0}`;
    return PHOTO_FRAME_KINDS[lv().hashText(seed) % PHOTO_FRAME_KINDS.length];
  }

  function photoLayer(r, active) {
    let layer = r.stage.querySelector('.ls-photos');
    if (!active) {
      if (layer) layer.remove();
      return null;
    }
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'ls-photos';
      layer.setAttribute('aria-hidden', 'true');
      r.stage.insertBefore(layer, r.stage.firstChild);
    }
    let windowEl = layer.querySelector('.ls-photo-window');
    if (!windowEl) {
      windowEl = document.createElement('div');
      windowEl.className = 'ls-photo-window';
      layer.appendChild(windowEl);
    }
    return layer;
  }

  function setPhotoCaption(layer, r, kind) {
    let caption = layer.querySelector('.ls-photo-caption');
    if (kind !== 'polaroid') {
      if (caption) caption.remove();
      return;
    }
    if (!caption) {
      caption = document.createElement('span');
      caption.className = 'ls-photo-caption';
      layer.appendChild(caption);
    }
    const text = String((r.opts && (r.opts.artist || r.opts.title)) || '').trim();
    caption.textContent = text.slice(0, 64);
  }

  function renderPhotos(r) {
    if (!r || !r.stage) return;
    applyPhotoVars(r);
    const opts = r.opts || {};
    const mode = photoMode(r.style, opts.photoMode);
    const items = opts.photosOn === true ? photoItems(r) : [];
    const has = items.length > 0;
    const active = has && mode !== 'slot' && mode !== 'none';
    const inSlot = has && mode === 'slot';
    r.stage.classList.toggle('ls-has-photos', active);
    r.stage.classList.toggle('ls-has-photos-slot', inSlot);
    r.stage.dataset.photoMode = has ? mode : 'none';
    r.photoSlot = photoSlot(r);
    const layer = photoLayer(r, active);
    if (!layer) return;
    const kind = photoFrameKind(r, mode);
    layer.className = `ls-photos ls-photos-${mode}${kind ? ` ls-photo-frame-${kind}` : ''}`;
    setPhotoCaption(layer, r, kind);
    const info = currentPhotoInfo(r);
    if (!info) {
      layer.remove();
      return;
    }
    layer.style.setProperty('--ls-photo-focus', photoFocus(r, info.item));
    if (layer.dataset.src === info.url) return;
    layer.dataset.src = info.url;
    const windowEl = layer.querySelector('.ls-photo-window');
    if (!windowEl) return;
    const old = windowEl.querySelector('img.is-on');
    const img = document.createElement('img');
    img.className = 'ls-photo';
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    img.src = info.url;
    const show = () => {
      img.classList.add('is-on');
      if (old) old.classList.remove('is-on');
    };
    if (img.complete) show();
    else img.addEventListener('load', show, { once: true });
    img.addEventListener(
      'error',
      () => {
        img.remove();
        if (layer.dataset.src === info.url) delete layer.dataset.src;
      },
      { once: true }
    );
    windowEl.appendChild(img);
    const fade = photoNumber(opts.photoFade, 0.9, 0, 5);
    setTimeout(() => {
      if (!layer.isConnected) return;
      if (!img.classList.contains('is-on') && img.complete) img.classList.add('is-on');
      layer.querySelectorAll('img').forEach((el) => {
        if (el !== img && !el.classList.contains('is-on')) el.remove();
      });
    }, Math.max(1200, fade * 1000 + 300));
  }

  // Minimal HUD timecode, only once a second (no flicker).
  function updateGlitchHud(r) {
    const el = r.stage.querySelector('.lg-time');
    if (!el) return;
    const total = Math.max(0, Math.floor(currentTime(r)));
    if (r.hudSecond === total) return;
    r.hudSecond = total;
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    el.textContent = `${mm}:${ss}`;
  }

  /* --- Frame styles (poster, brush, cinema) ------------------------------------ */

  // B4: word density. 1 = the style's own chunking, < 1 merges neighbouring
  // frames, > 1 splits a frame at word boundaries (times come from wordTimes).
  function densityChunks(chunks, factor) {
    const list = Array.isArray(chunks) ? chunks : [];
    const density = Math.max(0.6, Math.min(1.6, Number(factor) || 1));
    if (density === 1 || list.length < 2) return list;
    if (density < 1) {
      const size = Math.max(2, Math.ceil(1 / density));
      const out = [];
      for (let at = 0; at < list.length; at += size) {
        const group = list.slice(at, at + size);
        const words = group.flatMap((chunk) => chunk.words || []);
        out.push({ start: group[0].start, end: group[group.length - 1].end, words });
      }
      return out;
    }
    const parts = Math.max(2, Math.round(density));
    const out = [];
    list.forEach((chunk) => {
      const words = Array.isArray(chunk.words) ? chunk.words : [];
      if (words.length < 2) {
        out.push(chunk);
        return;
      }
      const count = Math.min(parts, words.length);
      for (let part = 0; part < count; part += 1) {
        const from = Math.floor((part * words.length) / count);
        const to = Math.floor(((part + 1) * words.length) / count);
        const slice = words.slice(from, to);
        if (!slice.length) continue;
        const start = Math.max(chunk.start, Number(slice[0].time) || chunk.start);
        const nextWord = part + 1 < count ? words[Math.floor(((part + 1) * words.length) / count)] : null;
        const end = nextWord ? Math.max(start + 0.05, Number(nextWord.time) || chunk.end) : chunk.end;
        out.push({ start, end, words: slice });
      }
    });
    return out;
  }

  function offsetsFor(lines, style, density) {
    const value = Math.max(0.6, Math.min(1.6, Number(density) || 1));
    if (offsetCache.lines !== lines || offsetCache.style !== style || offsetCache.density !== value) {
      const list = Array.isArray(lines) ? lines : [];
      const offsets = [];
      let total = 0;
      list.forEach((line, index) => {
        offsets.push(total);
        const next = list[index + 1];
        total += densityChunks(lv().chunkLine(line, next ? next.time : undefined, style), value).length;
      });
      offsets.push(total);
      offsetCache = { lines, style, density: value, offsets };
    }
    return offsetCache.offsets;
  }

  function lineAt(r) {
    const { lines, index } = r.opts;
    const list = Array.isArray(lines) ? lines : [];
    if (index >= 0 && list[index]) return { line: list[index], next: list[index + 1], intro: false };
    // Before the first line: the song title as an intro frame.
    const first = list[0];
    const title = String(r.opts.title || '').trim();
    return { line: { time: 0, text: title || '♪' }, next: first, intro: true };
  }

  function prepareLine(r) {
    const LV = lv();
    const { line, next, intro } = lineAt(r);
    const lineKey = `${r.opts.index}|${line.time}|${line.text}|${r.density}`;
    const colors = r.opts.colors;
    const colorKey = Array.isArray(colors) ? colors.join(',') : '';
    if (lineKey === r.lineKey && colorKey === r.colorKey) return;
    r.lineKey = lineKey;
    r.colorKey = colorKey;
    r.lineText = String(line.text || '');
    r.chunks = densityChunks(LV.chunkLine(line, next ? next.time : undefined, r.style), r.density);
    const offsets = offsetsFor(r.opts.lines, r.style, r.density);
    r.frameBase = intro ? 0 : offsets[Math.max(0, r.opts.index)] || 0;
    r.lineEnd = next ? Number(next.time) : Number(line.time) + 4;
    const { stage } = r;
    if (r.style === 'poster') {
      r.palette = LV.posterPalette(colors);
    } else if (r.style === 'brush') {
      const c = LV.brushColors(colors);
      stage.style.setProperty('--lb-bg', c.bg);
      stage.style.setProperty('--lb-fg', c.fg);
      stage.style.setProperty('--lb-smear', c.smear);
    } else if (r.style === 'cinema') {
      const c = LV.cinemaColors(colors);
      r.cinema = c;
      stage.style.setProperty('--lc-glow', c.glow);
      stage.style.setProperty('--lc-ember', c.ember);
      stage.style.setProperty('--lc-fg', c.fg);
      stage.style.setProperty('--lc-key', c.key);
      stage.style.setProperty('--lc-heart', c.heart);
      // The heart is opt-in (setting "Herz im Kino-Stil", off by default).
      stage.classList.toggle('lc-has-heart', r.opts.heart === true && !intro && Boolean(line.text) && LV.cinemaHeart(line.text, seedOf(line.text)));
    } else if (r.style === 'glitch') {
      const c = LV.glitchColors(colors);
      r.glitch = c;
      stage.style.setProperty('--lg-bg', c.bg);
      stage.style.setProperty('--lg-fg', c.fg);
      stage.style.setProperty('--lg-accent', c.accent);
      stage.style.setProperty('--lg-ghost-a', c.ghostA);
      stage.style.setProperty('--lg-ghost-b', c.ghostB);
      stage.style.setProperty('--lg-line', c.line);
      r.hudSecond = -1;
    } else if (r.style === 'collage') {
      const c = LV.collagePalette(colors);
      r.collage = c;
      stage.style.setProperty('--lk-paper-0', c.papers[0]);
      stage.style.setProperty('--lk-paper-1', c.papers[1]);
      stage.style.setProperty('--lk-paper-2', c.papers[2]);
      stage.style.setProperty('--lk-ink', c.inks[0]);
      stage.style.setProperty('--lk-soft', c.inks[1]);
      stage.style.setProperty('--lk-accent', c.accent);
      stage.style.setProperty('--lk-tape', c.tape);
    } else if (r.style === 'synthwave') {
      const c = LV.synthColors(colors);
      r.synth = c;
      stage.style.setProperty('--ly-sky', c.sky);
      stage.style.setProperty('--ly-sky-2', c.sky2);
      stage.style.setProperty('--ly-grid', c.grid);
      stage.style.setProperty('--ly-grid-2', c.grid2);
      stage.style.setProperty('--ly-sun-1', c.sun1);
      stage.style.setProperty('--ly-sun-2', c.sun2);
      stage.style.setProperty('--ly-chrome-top', c.chromeTop);
      stage.style.setProperty('--ly-chrome-mid', c.chromeMid);
      stage.style.setProperty('--ly-chrome-low', c.chromeLow);
      stage.style.setProperty('--ly-key', c.key);
      stage.style.setProperty('--ly-ink', c.ink);
    } else if (r.style === 'comic') {
      const c = LV.comicColors(colors);
      r.comic = c;
      stage.style.setProperty('--lcm-bg', c.bg);
      stage.style.setProperty('--lcm-ink', c.ink);
      stage.style.setProperty('--lcm-accent', c.accent);
      stage.style.setProperty('--lcm-pop', c.pop);
      stage.style.setProperty('--lcm-bubble', c.bubble);
      stage.style.setProperty('--lcm-shadow', c.shadow);
    } else if (r.style === 'cards') {
      const c = LV.cardsColors(colors);
      r.cards = c;
      stage.style.setProperty('--lcd-bg', c.bg);
      stage.style.setProperty('--lcd-paper', c.paper);
      stage.style.setProperty('--lcd-ink', c.ink);
      stage.style.setProperty('--lcd-accent', c.accent);
      stage.style.setProperty('--lcd-gold', c.gold);
      stage.style.setProperty('--lcd-soft', c.soft);
    } else if (r.style === 'revolt') {
      const c = LV.revoltColors(colors, 'red');
      r.revolt = c;
      stage.style.setProperty('--lr-bg', c.bg);
      stage.style.setProperty('--lr-fg', c.fg);
      stage.style.setProperty('--lr-accent', c.accent);
      stage.style.setProperty('--lr-ink', c.ink);
    } else if (r.style === 'story') {
      const c = LV.storyColors(colors);
      r.story = c;
      stage.style.setProperty('--ls2-bg', c.bg);
      stage.style.setProperty('--ls2-fg', c.fg);
      stage.style.setProperty('--ls2-accent', c.accent);
      stage.style.setProperty('--ls2-accent-2', c.accent2);
      stage.style.setProperty('--ls2-soft', c.soft);
      stage.style.setProperty('--ls2-paper', c.paper);
    } else if (r.style === 'diary') {
      const c = LV.diaryColors(colors);
      r.diary = c;
      stage.style.setProperty('--ldy-paper', c.paper);
      stage.style.setProperty('--ldy-ink', c.ink);
      stage.style.setProperty('--ldy-accent', c.accent);
      stage.style.setProperty('--ldy-tape', c.tape);
      stage.style.setProperty('--ldy-rule', c.rule);
      stage.style.setProperty('--ldy-soft', c.soft);
    } else if (r.style === 'news') {
      const c = LV.newsColors(colors);
      r.news = c;
      stage.style.setProperty('--lnw-paper', c.paper);
      stage.style.setProperty('--lnw-ink', c.ink);
      stage.style.setProperty('--lnw-accent', c.accent);
      stage.style.setProperty('--lnw-muted', c.muted);
      stage.style.setProperty('--lnw-soft', c.soft);
    } else if (r.style === 'terminal') {
      const c = LV.terminalColors(colors);
      r.terminal = c;
      stage.style.setProperty('--ltm-bg', c.bg);
      stage.style.setProperty('--ltm-fg', c.fg);
      stage.style.setProperty('--ltm-accent', c.accent);
      stage.style.setProperty('--ltm-dim', c.dim);
      stage.style.setProperty('--ltm-panel', c.panel);
    } else if (r.style === 'tunnel') {
      const c = LV.tunnelColors(colors);
      r.tunnel = c;
      stage.style.setProperty('--ltn-bg', c.bg);
      stage.style.setProperty('--ltn-fg', c.fg);
      stage.style.setProperty('--ltn-accent', c.accent);
      stage.style.setProperty('--ltn-ring1', c.ring1);
      stage.style.setProperty('--ltn-ring2', c.ring2);
      stage.style.setProperty('--ltn-ring3', c.ring3);
      stage.style.setProperty('--ltn-dim', c.dim);
    } else if (r.style === 'chat') {
      const c = LV.chatColors(colors);
      ['bg', 'bg2', 'me', 'meText', 'them', 'themText', 'meta', 'key'].forEach((name) => stage.style.setProperty(`--lch-${name}`, c[name]));
    } else if (r.style === 'snowglobe') {
      const c = LV.snowglobeColors(colors);
      ['bg', 'bg2', 'glass', 'hill', 'fg', 'key', 'base'].forEach((name) => stage.style.setProperty(`--lsg-${name}`, c[name]));
      stage.style.setProperty('--lsg-base-hi', c.baseHi);
    } else if (r.style === 'aurora') {
      const c = LV.auroraColors(colors);
      stage.style.setProperty('--lau-bg', c.bg);
      stage.style.setProperty('--lau-fg', c.fg);
      stage.style.setProperty('--lau-key', c.key);
      c.blobs.forEach((blob, i) => stage.style.setProperty(`--lau-b${i + 1}`, blob));
    } else if (r.style === 'concert') {
      const c = LV.concertColors(colors);
      stage.style.setProperty('--lcn-bg', c.bg);
      stage.style.setProperty('--lcn-fg', c.fg);
      stage.style.setProperty('--lcn-key', c.key);
      stage.style.setProperty('--lcn-haze', c.haze);
      stage.style.setProperty('--lcn-crowd', c.crowd);
      c.beams.forEach((beam, i) => stage.style.setProperty(`--lcn-beam${i}`, beam));
    } else if (r.style === 'swiss') {
      const c = LV.swissColors(colors);
      ['paper', 'ink', 'accent', 'grid', 'muted'].forEach((name) => stage.style.setProperty(`--lsw-${name}`, c[name]));
    } else if (r.style === 'inferno') {
      const c = LV.infernoColors(colors);
      ['bg', 'fire0', 'fire1', 'fire2', 'ice0', 'ice1', 'ice2', 'fg', 'key', 'ink', 'ember', 'seam'].forEach((name) =>
        stage.style.setProperty(`--lfi-${name}`, c[name])
      );
    } else if (r.style === 'warp') {
      const c = LV.warpColors(colors);
      ['bg', 'fog', 'star', 'beam', 'ring', 'fg', 'key'].forEach((name) => stage.style.setProperty(`--lwp-${name}`, c[name]));
    } else if (r.style === 'vinyl') {
      const c = LV.vinylColors(colors);
      ['bg', 'disc', 'groove', 'label', 'labelText', 'arm', 'fg', 'key', 'ring'].forEach((name) =>
        stage.style.setProperty(`--lvn-${name}`, c[name])
      );
    } else if (r.style === 'confetti') {
      const c = LV.confettiColors(colors);
      stage.style.setProperty('--lcf-bg', c.bg);
      stage.style.setProperty('--lcf-bg-2', c.bg2);
      stage.style.setProperty('--lcf-fg', c.fg);
      stage.style.setProperty('--lcf-key', c.key);
      c.pieces.forEach((piece, i) => stage.style.setProperty(`--lcf-p${i}`, piece));
    } else if (r.style === 'film') {
      const c = LV.filmColors(colors);
      ['bg', 'room', 'strip', 'frame', 'edge', 'fg', 'key', 'accent', 'grain', 'dim', 'hole'].forEach((name) =>
        stage.style.setProperty(`--lfm-${name}`, c[name])
      );
    } else if (r.style === 'tape') {
      const c = LV.tapeColors(colors);
      ['bg', 'shell', 'shell2', 'paper', 'ink', 'accent', 'reel', 'window', 'metal', 'dim'].forEach((name) =>
        stage.style.setProperty(`--lta-${name}`, c[name])
      );
    } else if (r.style === 'polaroid') {
      const c = LV.polaroidColors(colors);
      ['bg', 'paper', 'ink', 'accent', 'tape', 'string', 'shadow'].forEach((name) =>
        stage.style.setProperty(`--lpo-${name}`, c[name])
      );
    } else if (r.style === 'vhs') {
      const c = LV.vhsColors(colors);
      ['bg', 'fg', 'key', 'accent', 'cyan', 'red', 'green', 'dim', 'osd', 'scan'].forEach((name) =>
        stage.style.setProperty(`--lvh-${name}`, c[name])
      );
    } else if (r.style === 'reels') {
      const c = LV.reelsColors(colors);
      ['bg', 'bg2', 'fg', 'key', 'accent', 'rail', 'dim'].forEach((name) => stage.style.setProperty(`--lrl-${name}`, c[name]));
    } else if (r.style === 'phone') {
      const c = LV.phoneColors(colors);
      ['bg', 'bg2', 'fg', 'dim', 'key', 'accent', 'glass', 'green', 'red'].forEach((name) =>
        stage.style.setProperty(`--lph-${name}`, c[name])
      );
    } else if (r.style === 'drive') {
      const c = LV.driveColors(colors);
      ['bg', 'sky', 'sky2', 'horizon', 'road', 'line', 'fg', 'key', 'accent', 'tail', 'head', 'city', 'dim', 'glass'].forEach(
        (name) => stage.style.setProperty(`--ldr-${name}`, c[name])
      );
    } else if (r.style === 'arcade') {
      const c = LV.arcadeColors(colors);
      ['bg', 'screen', 'fg', 'key', 'accent', 'cyan', 'green', 'dim', 'ink', 'coin', 'red'].forEach((name) =>
        stage.style.setProperty(`--lar-${name}`, c[name])
      );
    } else if (r.style === 'aquarium') {
      const c = LV.aquariumColors(colors);
      ['deep', 'mid', 'light', 'fg', 'key', 'accent', 'sand', 'weed', 'dim', 'ray'].forEach((name) =>
        stage.style.setProperty(`--laq-${name}`, c[name])
      );
    }
    r.chunkIndex = -1;
    showChunk(r, LV.activeChunk(r.chunks, currentTime(r)));
  }

  function showChunk(r, index) {
    r.chunkIndex = index;
    const chunk = r.chunks[index];
    const host = r.stage.querySelector('.ls-frames');
    if (!chunk || !host) return;
    const now = currentTime(r);
    const seed = seedOf(`${r.lineText}#${index}`);
    const k = r.frameBase + Math.max(0, index);
    const box = stageSize(r);
    r.portrait = Boolean(box && box.portrait);
    // Word delays relative to "now", so a frame shown mid-way (seek, reopen) is complete.
    const delayOf = (word) => Math.max(0, Math.min(2.4, (Number(word.time) || 0) - now));
    let el;
    if (r.style === 'poster') el = posterEl(r, chunk, seed, k, delayOf);
    else if (r.style === 'brush') el = brushEl(r, chunk, seed, delayOf);
    else if (r.style === 'cinema') el = cinemaEl(r, chunk, seed, delayOf, Math.max(0.4, chunk.end - Math.max(now, chunk.start)));
    else if (r.style === 'glitch') el = glitchEl(r, chunk, seed, delayOf);
    else if (r.style === 'collage') el = collageEl(r, chunk, seed, delayOf);
    else if (r.style === 'synthwave') el = synthwaveEl(r, chunk, seed, delayOf);
    else if (r.style === 'comic') el = comicEl(r, chunk, seed, delayOf);
    else if (r.style === 'cards') el = cardsEl(r, chunk, seed, delayOf);
    else if (r.style === 'revolt') el = revoltEl(r, chunk, seed, delayOf);
    else if (r.style === 'story') el = storyEl(r, chunk, seed, delayOf);
    else if (r.style === 'diary') el = diaryEl(r, chunk, seed, delayOf);
    else if (r.style === 'news') el = newsEl(r, chunk, seed, delayOf);
    else if (r.style === 'terminal') el = terminalEl(r, chunk, seed, delayOf);
    else if (r.style === 'chat') el = chatEl(r, chunk, seed, delayOf);
    else if (r.style === 'aurora') el = auroraEl(r, chunk, seed, delayOf);
    else if (r.style === 'snowglobe') el = snowglobeEl(r, chunk, seed, delayOf);
    else if (r.style === 'concert') el = concertEl(r, chunk, seed, delayOf);
    else if (r.style === 'swiss') el = swissEl(r, chunk, seed, delayOf);
    else if (r.style === 'inferno') el = infernoEl(r, chunk, seed, delayOf);
    else if (r.style === 'warp') el = warpEl(r, chunk, seed, delayOf);
    else if (r.style === 'vinyl') el = vinylEl(r, chunk, seed, delayOf);
    else if (r.style === 'confetti') el = confettiEl(r, chunk, seed, delayOf);
    else if (r.style === 'film') el = filmEl(r, chunk, seed, delayOf);
    else if (r.style === 'tape') el = tapeEl(r, chunk, seed, delayOf);
    else if (r.style === 'polaroid') el = polaroidEl(r, chunk, seed, delayOf);
    else if (r.style === 'vhs') el = vhsEl(r, chunk, seed, delayOf);
    else if (r.style === 'reels') el = reelsEl(r, chunk, seed, delayOf);
    else if (r.style === 'phone') el = phoneEl(r, chunk, seed, delayOf);
    else if (r.style === 'drive') el = driveEl(r, chunk, seed, delayOf);
    else if (r.style === 'arcade') el = arcadeEl(r, chunk, seed, delayOf);
    else if (r.style === 'aquarium') el = aquariumEl(r, chunk, seed, delayOf);
    else el = tunnelEl(r, chunk, seed, delayOf);
    if (r.style === 'cinema' && !r.reduced) {
      host.querySelectorAll('.lc-frame:not(.lc-out)').forEach((old) => {
        old.classList.add('lc-out');
        setTimeout(() => old.remove(), 300);
      });
      host.appendChild(el);
    } else {
      host.replaceChildren(el);
    }
    markWordTimes(el, chunk);
    fitFrame(r, el);
  }

  // C1: attach each rendered word's timestamp. Words are matched by text first
  // (some styles reorder them), the rest in DOM order.
  function markWordTimes(el, chunk) {
    const words = Array.isArray(chunk && chunk.words) ? chunk.words : [];
    if (!words.length) return;
    const pool = words.map((word) => ({ text: String(word.text || ''), time: Number(word.time) || 0, used: false }));
    el.querySelectorAll('.ls-w').forEach((node) => {
      const text = String(node.textContent || '').trim();
      let hit = pool.find((word) => !word.used && word.text && (word.text === text || text.includes(word.text) || word.text.includes(text)));
      if (!hit) hit = pool.find((word) => !word.used);
      if (!hit) return;
      hit.used = true;
      node.dataset.lwTime = String(hit.time);
    });
  }

  // Poster -----------------------------------------------------------------

  const FLOWER = (() => {
    const n = 6;
    const pt = (radius, deg) => {
      const a = (deg * Math.PI) / 180;
      return `${(50 + radius * Math.cos(a)).toFixed(2)} ${(50 + radius * Math.sin(a)).toFixed(2)}`;
    };
    let d = `M ${pt(20, -30)}`;
    for (let i = 0; i < n; i += 1) {
      const c = i * (360 / n);
      d += ` C ${pt(58, c - 26)} ${pt(58, c + 26)} ${pt(20, c + 30)}`;
    }
    return `${d} Z`;
  })();

  function shapeSvg(shape) {
    let body;
    switch (shape.kind) {
      case 'ring':
        body = '<circle class="lp-line" cx="50" cy="50" r="43" />';
        break;
      case 'flower':
        body = `<path class="lp-line" d="${FLOWER}" />`;
        break;
      case 'cross':
        body = '<g class="lp-cross"><rect x="8" y="40" width="84" height="20" rx="2" transform="rotate(45 50 50)" /><rect x="8" y="40" width="84" height="20" rx="2" transform="rotate(-45 50 50)" /></g>';
        break;
      case 'pill':
        body = '<ellipse class="lp-fill" cx="50" cy="50" rx="48" ry="30" />';
        break;
      default:
        body = '<circle class="lp-fill" cx="50" cy="50" r="48" />';
    }
    return `<svg class="lp-shape lp-tone-${shape.tone}" viewBox="0 0 100 100" style="left:${shape.x}%;top:${shape.y}%;--r:${shape.r};--rot:${shape.rot}deg" aria-hidden="true">${body}</svg>`;
  }

  function posterEl(r, chunk, seed, k, delayOf) {
    const LV = lv();
    const layout = LV.posterFrame(chunk, seed);
    const colors = LV.posterColors(r.palette, k);
    r.stage.style.setProperty('--lp-bg', colors.bg);
    r.stage.style.setProperty('--lp-big', colors.big);
    r.stage.style.setProperty('--lp-small', colors.small);
    const words = chunk.words;
    const bigWord = words[layout.big.index];
    const bigText = bigWord ? bigWord.text : '♪';
    const el = document.createElement('div');
    el.className = `lp-frame lp-anchor-${layout.big.anchor}`;
    const small = layout.small.indexes
      .map((i) => `<span class="ls-w lp-sw" style="--d:${delayOf(words[i]).toFixed(2)}s">${esc(words[i].text)}</span>`)
      .join(' ');
    el.innerHTML = `
      ${layout.shapes.map(shapeSvg).join('')}
      <div class="lp-big" style="--x:${layout.big.x}%;--rot:${layout.big.rot}deg">
        <span class="ls-w lp-bigword${layout.big.upper ? ' lp-upper' : ''}" style="--d:${bigWord ? Math.min(0.12, delayOf(bigWord)).toFixed(2) : 0}s">${esc(bigText)}</span>
      </div>
      ${small ? `<div class="lp-small lp-side-${layout.small.side} lp-align-${layout.small.align}">${small}</div>` : ''}`;
    el.dataset.cover = String(layout.big.cover);
    return el;
  }

  // Brush ----------------------------------------------------------------------

  function brushEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().brushFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const words = chunk.words;
    const el = document.createElement('div');
    el.className = `lb-frame lb-align-${layout.align}`;
    el.style.setProperty('--tilt', `${layout.tilt}deg`);
    const paintLen = (i) => {
      const start = Number(words[i].time) || chunk.start;
      const end = words[i + 1] ? Number(words[i + 1].time) : chunk.end;
      return Math.max(0.22, Math.min(0.9, (end - start) * 0.85));
    };
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lb-row">${row
                .map((i) => `<span class="ls-w lb-w" style="--d:${delayOf(words[i]).toFixed(2)}s;--len:${paintLen(i).toFixed(2)}s">${esc(words[i].text)}</span>`)
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lb-row"><span class="ls-w lb-w" style="--d:0s;--len:.5s">♪</span></div>';
    const smear = layout.smear
      ? '<svg class="lb-smear" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><path d="M6 26 C 40 10 70 30 104 18 S 170 12 194 22" /></svg>'
      : '';
    el.innerHTML = `${smear}<div class="lb-rows">${rows}</div>`;
    return el;
  }

  // Cinema ---------------------------------------------------------------------

  function cinemaEl(r, chunk, seed, delayOf, hold) {
    const layout = lv().cinemaFrame(chunk, seed);
    const box = stageSize(r);
    const stack = Boolean(box && box.portrait) && chunk.words.length > 1;
    const el = document.createElement('div');
    el.className = `lc-frame lc-from-${layout.from}${stack ? ' lc-stack' : ''}`;
    el.dataset.cover = String(layout.cover);
    const words = chunk.words
      .map(
        (word, i) =>
          `<span class="ls-w lc-w${i === layout.key ? ' lc-key' : ''}" style="--d:${delayOf(word).toFixed(2)}s">${esc(word.text)}</span>`
      )
      .join(' ');
    el.innerHTML = `<div class="lc-drift" style="--hold:${hold.toFixed(2)}s">${words}</div>`;
    return el;
  }

  // Glitch (Störung) -----------------------------------------------------------

  function glitchEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.glitchFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const rnd = LV.prng(seed ^ 0x51ed);
    const el = document.createElement('div');
    el.className = 'lg-frame';
    el.dataset.shift = String(layout.shift);
    const words = chunk.words.length
      ? chunk.words
          .map(
            (word, i) =>
              `<span class="ls-w lg-w${i === layout.key ? ' lg-key' : ''}" data-text="${esc(word.text)}" style="--d:${delayOf(word).toFixed(2)}s;--rot:${layout.rot[i]}deg;--x:${(layout.jitter[i] * 0.055).toFixed(3)}em">${esc(word.text)}</span>`
          )
          .join('')
      : '<span class="ls-w lg-w" data-text="♪" style="--d:0s;--rot:0deg;--x:0em">♪</span>';
    const bars = Array.from({ length: layout.bars }, () =>
      `<i style="--y:${(6 + rnd() * 88).toFixed(1)}%;--w:${(16 + rnd() * 58).toFixed(1)}%;--h:${(1 + rnd() * 3).toFixed(1)}px;--dx:${(rnd() < 0.5 ? -1 : 1) * (5 + rnd() * 18)}%;--bd:${(-rnd() * 7).toFixed(2)}s"></i>`
    ).join('');
    el.innerHTML = `
      <div class="lg-code">CH 0${1 + Math.floor(rnd() * 8)} <span>·</span> ${String(layout.shift).padStart(2, '0')} ms</div>
      <div class="lg-words${layout.stack ? ' lg-stack' : ''}">${words}</div>
      <div class="lg-bars" aria-hidden="true">${bars}</div>`;
    return el;
  }

  // Collage --------------------------------------------------------------------

  function collageEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.collageFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const rnd = LV.prng(seed ^ 0x5a17);
    const el = document.createElement('div');
    el.className = `lk-frame lk-align-${layout.align}`;
    el.style.setProperty('--tilt', `${layout.tilt}deg`);
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lk-row">${row
                .map((index) => {
                  const word = words[index];
                  const letters = (layout.letters[index] || [])
                    .map(
                      (letter, at) =>
                        `<span class="ls-w lk-letter lk-paper-${letter.paper} lk-face-${letter.face} lk-ink-${letter.ink}" style="--rot:${letter.rot}deg;--d:${(delayOf(word) + at * 0.028).toFixed(2)}s">${esc(letter.ch)}</span>`
                    )
                    .join('');
                  const tape = index === layout.tape ? '<i class="lk-tape" aria-hidden="true"></i>' : '';
                  return `<span class="lk-word${index === layout.key ? ' lk-key' : ''}">${letters}${tape}</span>`;
                })
                .join('')}</div>`
          )
          .join('')
      : '<div class="lk-row"><span class="lk-word"><span class="ls-w lk-letter lk-paper-0 lk-face-1 lk-ink-ink" style="--rot:0deg;--d:0s">♪</span></span></div>';
    const scraps = Array.from(
      { length: layout.scraps },
      () =>
        `<i class="lk-scrap" style="--sx:${(rnd() < 0.5 ? 2 + rnd() * 12 : 78 + rnd() * 14).toFixed(1)}%;--sy:${(8 + rnd() * 78).toFixed(1)}%;--sw:${(9 + rnd() * 14).toFixed(1)}%;--sh:${(7 + rnd() * 9).toFixed(1)}%;--srot:${(rnd() * 24 - 12).toFixed(1)}deg"></i>`
    ).join('');
    el.innerHTML = `<div class="lk-scraps" aria-hidden="true">${scraps}</div><div class="lk-rows">${rows}</div>`;
    return el;
  }

  // Synthwave ------------------------------------------------------------------

  function synthwaveEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.synthFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const rnd = LV.prng(seed ^ 0x7a31);
    const el = document.createElement('div');
    el.className = 'ly-frame';
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="ly-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w ly-w${index === layout.key ? ' ly-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join('')}</div>`
          )
          .join('')
      : '<div class="ly-row"><span class="ls-w ly-w" style="--d:0s">♪</span></div>';
    const skew = layout.skew === 'left' ? -1 : 1;
    el.innerHTML = `
      <div class="ly-flare" style="--fx:${(12 + rnd() * 12).toFixed(1)}%;--fy:${(18 + rnd() * 24).toFixed(1)}%;--frot:${(skew * (8 + rnd() * 10)).toFixed(1)}deg" aria-hidden="true"></div>
      <div class="ly-rows${layout.stack ? ' ly-stack' : ''}">${rows}</div>`;
    return el;
  }

  // Comic ----------------------------------------------------------------------

  function comicBubble(kind) {
    if (kind === 'round') {
      return '<ellipse class="lcm-bubble-body" cx="50" cy="44" rx="45" ry="32" /><path class="lcm-bubble-body" d="M38 72 L30 92 L52 76 Z" />';
    }
    if (kind === 'cloud') {
      return '<path class="lcm-bubble-body" d="M14 58 C 2 44 8 26 24 24 C 26 8 46 2 58 12 C 70 0 92 6 92 24 C 104 32 100 52 86 56 C 84 72 66 78 54 68 C 40 80 18 76 14 58 Z" />';
    }
    return '<path class="lcm-bubble-body" d="M50 2 L60 18 L80 8 L76 28 L98 32 L82 46 L96 62 L74 62 L70 84 L54 70 L40 88 L32 68 L10 74 L20 54 L2 44 L22 34 L10 14 L32 20 Z" /><path class="lcm-bubble-body" d="M44 76 L32 96 L54 84 Z" />';
  }

  function comicEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.comicFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const rnd = LV.prng(seed ^ 0x2c19);
    const el = document.createElement('div');
    el.className = `lcm-frame${layout.stack ? ' lcm-stack' : ''}`;
    el.style.setProperty('--tilt', `${layout.tilt}deg`);
    const words = chunk.words;
    const wordHtml = words.map(
      (word, i) =>
        `<span class="ls-w lcm-w${i === layout.key ? ' lcm-key' : ''}${i === layout.accent && i !== layout.key ? ' lcm-pop' : ''}" style="--d:${delayOf(word).toFixed(2)}s;--rot:${(Math.round((rnd() * 5 - 2.5) * 10) / 10).toFixed(1)}deg">${esc(word.text)}</span>`
    );
    const rows = layout.stack
      ? wordHtml.map((word) => `<div class="lcm-row">${word}</div>`).join('')
      : `<div class="lcm-row">${wordHtml.join('') || '<span class="ls-w lcm-w" style="--d:0s;--rot:0deg">♪</span>'}</div>`;
    const bubble = layout.key >= 0
      ? `<svg class="lcm-bubble" viewBox="0 0 100 100" preserveAspectRatio="none" style="--brot:${(rnd() * 10 - 5).toFixed(1)}deg;--btop:${layout.stack ? `${Math.min(78, 33 + layout.key * 22)}%` : '45%'}" aria-hidden="true">${comicBubble(layout.bubble)}</svg>`
      : '';
    const decor = layout.exclaim
      ? `<svg class="lcm-star" viewBox="0 0 100 100" style="--sx:${(rnd() < 0.5 ? 4 + rnd() * 10 : 80 + rnd() * 10).toFixed(1)}%;--sy:${(6 + rnd() * 20).toFixed(1)}%;--srot:${(rnd() * 30 - 15).toFixed(1)}deg" aria-hidden="true"><path d="M50 2 L60 34 L94 26 L68 50 L94 74 L60 66 L50 98 L40 66 L6 74 L32 50 L6 26 L40 34 Z" /></svg>
         <svg class="lcm-zap" viewBox="0 0 100 100" style="--sx:${(rnd() < 0.5 ? 8 + rnd() * 12 : 76 + rnd() * 12).toFixed(1)}%;--sy:${(68 + rnd() * 18).toFixed(1)}%;--srot:${(rnd() * 24 - 12).toFixed(1)}deg" aria-hidden="true"><path d="M58 2 L18 56 H44 L34 98 L84 38 H54 Z" /></svg>`
      : '';
    el.innerHTML = `${bubble}<div class="lcm-words">${rows}</div>${decor}`;
    return el;
  }

  // Cards (2.2.0) -------------------------------------------------------------

  const ICON_PATHS = {
    heart: '<path d="M50 88 C 20 66 6 50 6 33 C 6 17 18 6 32 6 C 40 6 47 12 50 20 C 53 12 60 6 68 6 C 82 6 94 17 94 33 C 94 50 80 66 50 88 Z"/>',
    spade: '<path d="M50 6 C 34 30 12 42 12 59 C 12 72 22 80 34 80 C 40 80 45 77 48 72 L 44 94 H 56 L 52 72 C 55 77 60 80 66 80 C 78 80 88 72 88 59 C 88 42 66 30 50 6 Z"/>',
    diamond: '<path d="M50 4 L 92 50 L 50 96 L 8 50 Z"/>',
    club: '<circle cx="50" cy="27" r="18"/><circle cx="26" cy="56" r="18"/><circle cx="74" cy="56" r="18"/><path d="M44 60 L 39 94 H 61 L 56 60 Z"/>',
    star: '<path d="M50 3 L 61 35 L 96 36 L 68 57 L 79 92 L 50 71 L 21 92 L 32 57 L 4 36 L 39 35 Z"/>',
    moon: '<path d="M64 4 A 46 46 0 1 0 96 66 A 38 38 0 0 1 64 4 Z"/>',
    eye: '<path fill-rule="evenodd" d="M4 50 C 24 21 76 21 96 50 C 76 79 24 79 4 50 Z M50 35 A 15 15 0 1 0 50 65 A 15 15 0 1 0 50 35 Z"/>',
    flower: '<g><circle cx="50" cy="24" r="15"/><circle cx="75" cy="42" r="15"/><circle cx="69" cy="72" r="15"/><circle cx="31" cy="72" r="15"/><circle cx="25" cy="42" r="15"/><circle class="lcd-center" cx="50" cy="50" r="13"/></g>',
    coin: '<circle cx="50" cy="50" r="34"/><circle class="lcd-line" cx="50" cy="50" r="22"/><path class="lcd-line" d="M50 34 V66"/>',
    flame: '<path d="M50 3 C 60 25 79 35 79 56 A 29 29 0 0 1 21 56 C 21 42 31 32 39 19 C 41 34 47 39 50 45 C 54 32 54 17 50 3 Z"/>',
    wave: '<path class="lcd-line" d="M3 38 Q 17 22 31 38 T 59 38 T 87 38 T 99 34"/><path class="lcd-line" d="M3 58 Q 17 42 31 58 T 59 58 T 87 58 T 99 54"/><path class="lcd-line" d="M3 78 Q 17 62 31 78 T 59 78 T 87 78 T 99 74"/>',
    city: '<path d="M4 94 V 48 H 20 V 94 Z M26 94 V 28 H 46 V 94 Z M52 94 V 56 H 68 V 94 Z M74 94 V 20 H 94 V 94 Z"/><path class="lcd-line" d="M32 38 H40 M32 50 H40 M32 62 H40 M80 32 H88 M80 44 H88"/>',
    clock: '<circle cx="50" cy="50" r="35"/><path class="lcd-line" d="M50 26 V 52 L 67 63"/>',
    sun: '<circle cx="50" cy="50" r="21"/><path class="lcd-line" d="M50 4 V 16 M50 84 V 96 M4 50 H 16 M84 50 H 96 M18 18 L 27 27 M73 73 L 82 82 M82 18 L 73 27 M27 73 L 18 82"/>',
    burst: '<path d="M50 2 L 58 30 L 82 12 L 70 38 L 98 44 L 72 56 L 88 82 L 60 70 L 50 98 L 40 70 L 12 82 L 28 56 L 2 44 L 30 38 L 18 12 L 42 30 Z"/>',
    cloud: '<path d="M20 76 C 6 76 2 58 14 50 C 12 34 28 26 38 34 C 44 18 66 16 74 32 C 88 30 96 44 92 56 C 100 64 94 76 82 76 Z"/>',
  };

  function iconSvg(icon, cls) {
    return `<svg class="lcd-icon${cls ? ` ${cls}` : ''}" viewBox="0 0 100 100" aria-hidden="true">${ICON_PATHS[icon] || ICON_PATHS.star}</svg>`;
  }

  function cardsEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.cardsFrame(chunk, seed, { portrait: Boolean(box && box.portrait), text: r.lineText });
    const el = document.createElement('div');
    el.className = `lcd-frame lcd-side-${layout.side}${layout.stack ? ' lcd-stack' : ''}${box && box.portrait ? ' lcd-portrait' : ''}`;
    const cards = layout.cards
      .map(
        (card, i) => `<div class="lcd-card" style="--rot:${card.rot}deg;--x:${card.x}%;--y:${card.y}%;--sc:${card.scale};--d:${(i * 0.07).toFixed(2)}s;z-index:${layout.cards.length - i}">
          <span class="lcd-rank">${esc(card.rank)}</span>
          ${iconSvg(card.suit, 'lcd-corner')}
          <span class="lcd-pic">${iconSvg(card.icon, 'lcd-pic-icon')}</span>
          ${card.label ? `<span class="lcd-label">${esc(card.label)}</span>` : ''}
          ${iconSvg(card.suit, 'lcd-corner lcd-corner-b')}
        </div>`
      )
      .join('');
    const words = chunk.words.length
      ? chunk.words
          .map(
            (word, i) =>
              `<span class="ls-w lcd-w${i === layout.key ? ' lcd-key' : ''}" style="--d:${delayOf(word).toFixed(2)}s">${esc(word.text)}</span>`
          )
          .join('')
      : '<span class="ls-w lcd-w" style="--d:0s">♪</span>';
    el.innerHTML = `
      <div class="lcd-cards" aria-hidden="true">${cards}</div>
      <div class="lcd-copy"><div class="lcd-words">${words}</div><div class="lcd-rule"></div><span class="lcd-caption">${esc(layout.motif.label)}</span></div>
      ${layout.spark ? `<svg class="lcd-spark" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 2 L58 38 L94 50 L58 62 L50 98 L42 62 L6 50 L42 38 Z"/></svg>` : ''}`;
    return el;
  }

  // Revolt (2.2.0) ------------------------------------------------------------

  function revoltEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.revoltFrame(chunk, seed, { portrait: Boolean(box && box.portrait), text: r.lineText });
    const c = LV.revoltColors(r.opts.colors, layout.tone);
    const el = document.createElement('div');
    el.className = `lr-frame lr-tone-${layout.tone}${layout.stack ? ' lr-stack' : ''}`;
    el.style.setProperty('--lr-bg', c.bg);
    el.style.setProperty('--lr-fg', c.fg);
    el.style.setProperty('--lr-accent', c.accent);
    el.style.setProperty('--lr-ink', c.ink);
    el.style.setProperty('--lr-angle', `${layout.angle}deg`);
    const words = chunk.words.length
      ? chunk.words
          .map(
            (word, i) =>
              `<span class="ls-w lr-w${i === layout.key ? ' lr-key' : ''}" style="--d:${delayOf(word).toFixed(2)}s">${esc(word.text)}</span>`
          )
          .join('')
      : '<span class="ls-w lr-w" style="--d:0s">♪</span>';
    const slash = Array.from({ length: layout.slashes }, () => '<i></i>').join('');
    el.innerHTML = `
      <div class="lr-bands" aria-hidden="true"></div>
      ${layout.burst ? '<svg class="lr-burst" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 2 L58 30 L82 12 L70 38 L98 44 L72 56 L88 82 L60 70 L50 98 L40 70 L12 82 L28 56 L2 44 L30 38 L18 12 L42 30 Z"/></svg>' : ''}
      <div class="lr-words">${words}</div>
      <div class="lr-foot"><span class="lr-label">${esc(layout.motif.label)}</span><span class="lr-slashes" aria-hidden="true">${slash}</span></div>`;
    return el;
  }

  // Story (2.2.0) -------------------------------------------------------------

  const STORY_ART = {
    night:
      '<circle class="ls2-accent" cx="70" cy="27" r="17"/><circle class="ls2-bg-fill" cx="63" cy="22" r="15"/>' +
      '<path class="ls2-paper" d="M22 18 L25 26 L33 29 L25 32 L22 40 L19 32 L11 29 L19 26 Z M48 40 L50 45 L55 47 L50 49 L48 54 L46 49 L41 47 L46 45 Z"/>' +
      '<path class="ls2-soft" d="M0 74 C 18 58 36 70 52 64 C 70 57 84 70 100 62 V100 H0 Z"/>' +
      '<path class="ls2-ink" d="M0 88 C 18 78 34 90 52 84 C 70 78 84 90 100 83 V100 H0 Z"/>',
    sea:
      '<circle class="ls2-accent" cx="68" cy="26" r="15"/><path class="ls2-stroke ls2-stroke-paper" d="M8 62 Q 22 46 36 62 T 64 62 T 92 62"/>' +
      '<path class="ls2-stroke ls2-stroke-accent" d="M4 76 Q 18 60 32 76 T 60 76 T 88 76"/><path class="ls2-stroke ls2-stroke-paper" d="M14 90 Q 28 74 42 90 T 70 90 T 98 90"/>',
    city:
      '<circle class="ls2-accent2" cx="22" cy="22" r="12"/><circle class="ls2-bg-fill" cx="27" cy="18" r="10"/>' +
      '<path class="ls2-paper" d="M58 16 L61 23 L68 26 L61 29 L58 36 L55 29 L48 26 L55 23 Z"/>' +
      '<path class="ls2-soft" d="M4 100 V 48 H 20 V 100 Z M26 100 V 28 H 46 V 100 Z M52 100 V 56 H 68 V 100 Z M74 100 V 20 H 94 V 100 Z"/>' +
      '<path class="ls2-paper" d="M32 38 H41 V 44 H32 Z M32 50 H41 V 56 H32 Z M80 32 H89 V 38 H80 Z M80 44 H89 V 50 H80 Z M58 64 H65 V 70 H58 Z"/>' +
      '<path class="ls2-ink" d="M0 82 H100 V100 H0 Z"/><path class="ls2-stroke ls2-stroke-accent2" d="M8 88 H92"/><rect class="ls2-accent" x="22" y="86" width="32" height="7" rx="3"/><circle class="ls2-paper" cx="28" cy="94" r="3"/><circle class="ls2-paper" cx="48" cy="94" r="3"/>',
    love:
      '<path class="ls2-accent" d="M50 86 C 24 66 10 51 10 36 C 10 21 21 11 34 11 C 42 11 47 16 50 23 C 53 16 58 11 66 11 C 79 11 90 21 90 36 C 90 51 76 66 50 86 Z"/>' +
      '<path class="ls2-stroke ls2-stroke-paper" d="M18 6 L14 22 M34 2 L30 18 M66 2 L70 18 M82 6 L86 22"/>' +
      '<path class="ls2-paper" d="M50 52 L54 62 L64 62 L56 68 L59 78 L50 72 L41 78 L44 68 L36 62 L46 62 Z"/>',
    fire:
      '<circle class="ls2-soft" cx="50" cy="54" r="34"/><path class="ls2-accent2" d="M50 8 C 61 32 80 42 80 61 A 30 30 0 0 1 20 61 C 20 46 31 36 39 23 C 41 38 47 44 50 50 C 54 37 54 22 50 8 Z"/>' +
      '<path class="ls2-paper" d="M50 44 C 56 56 64 60 64 69 A 14 14 0 0 1 36 69 C 36 62 43 56 46 50 C 47 57 49 59 50 61 C 52 55 52 50 50 44 Z"/>' +
      '<path class="ls2-stroke ls2-stroke-accent2" d="M12 22 L22 30 M88 22 L78 30 M8 54 H20 M80 54 H92"/>',
    flower:
      '<path class="ls2-stroke ls2-stroke-soft" d="M50 94 V 52"/><path class="ls2-accent" d="M50 76 C 36 76 28 68 26 58 C 40 58 48 64 50 76 Z M50 84 C 64 84 72 76 74 66 C 60 66 52 72 50 84 Z"/>' +
      '<g class="ls2-paper"><circle cx="50" cy="30" r="13"/><circle cx="68" cy="40" r="13"/><circle cx="64" cy="58" r="13"/><circle cx="36" cy="58" r="13"/><circle cx="32" cy="40" r="13"/></g>' +
      '<circle class="ls2-accent2" cx="50" cy="45" r="10"/><circle class="ls2-accent" cx="84" cy="18" r="10"/>',
    money:
      '<circle class="ls2-accent2" cx="50" cy="46" r="26"/><circle class="ls2-stroke ls2-stroke-ink" cx="50" cy="46" r="17"/><path class="ls2-stroke ls2-stroke-ink" d="M50 34 V 58"/>' +
      '<circle class="ls2-accent" cx="22" cy="76" r="9"/><circle class="ls2-paper" cx="78" cy="74" r="7"/>' +
      '<path class="ls2-paper" d="M14 16 L17 24 L25 27 L17 30 L14 38 L11 30 L3 27 L11 24 Z M82 12 L85 20 L93 23 L85 26 L82 34 L79 26 L71 23 L79 20 Z"/>',
    time:
      '<g class="ls2-stroke ls2-stroke-soft"><circle cx="50" cy="50" r="44"/><circle cx="50" cy="50" r="38"/></g><circle class="ls2-paper" cx="50" cy="50" r="28"/>' +
      '<path class="ls2-stroke ls2-stroke-ink" d="M50 30 V 52 L 64 62"/><circle class="ls2-accent" cx="50" cy="50" r="4"/>' +
      '<path class="ls2-paper" d="M14 14 L17 22 L25 25 L17 28 L14 36 L11 28 L3 25 L11 22 Z"/>',
    eye:
      '<path class="ls2-paper" fill-rule="evenodd" d="M4 50 C 24 20 76 20 96 50 C 76 80 24 80 4 50 Z M50 34 A 16 16 0 1 0 50 66 A 16 16 0 1 0 50 34 Z"/>' +
      '<circle class="ls2-accent" cx="50" cy="50" r="12"/><circle class="ls2-ink" cx="50" cy="50" r="5"/>' +
      '<path class="ls2-stroke ls2-stroke-accent2" d="M12 24 L22 32 M88 24 L78 32 M10 76 L20 68 M90 76 L80 68"/>',
    dream:
      '<path class="ls2-paper" d="M18 72 C 6 72 2 56 12 48 C 10 34 26 26 36 34 C 42 18 64 16 72 32 C 86 30 94 44 90 56 C 98 64 92 72 80 72 Z"/>' +
      '<circle class="ls2-accent" cx="74" cy="24" r="11"/><path class="ls2-accent2" d="M28 16 L31 24 L39 27 L31 30 L28 38 L25 30 L17 27 L25 24 Z M82 56 L84 61 L89 63 L84 65 L82 70 L80 65 L75 63 L80 61 Z"/>',
    fight:
      '<path class="ls2-accent" d="M50 2 L58 30 L82 12 L70 38 L98 44 L72 56 L88 82 L60 70 L50 98 L40 70 L12 82 L28 56 L2 44 L30 38 L18 12 L42 30 Z"/>' +
      '<path class="ls2-stroke ls2-stroke-paper" d="M16 90 L28 78 M40 94 L52 82 M72 94 L60 82"/>',
  };

  function storyEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.storyFrame(chunk, seed, { portrait: Boolean(box && box.portrait), text: r.lineText });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="ls2-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w ls2-w${index === layout.key ? ' ls2-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join('')}</div>`
          )
          .join('')
      : '<div class="ls2-row"><span class="ls-w ls2-w" style="--d:0s">♪</span></div>';
    const el = document.createElement('div');
    el.className = `ls2-frame ls2-align-${layout.align}${layout.stack ? ' ls2-stack' : ''}`;
    el.style.setProperty('--ls2-tilt', `${layout.tilt}deg`);
    el.innerHTML = `
      <div class="ls2-art" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">${STORY_ART[layout.scene] || STORY_ART.night}</svg></div>
      <div class="ls2-copy"><div class="ls2-words">${rows}</div><div class="ls2-caption"><span>${esc(layout.caption)}</span></div></div>`;
    return el;
  }

  // Tagebuch (diary) ----------------------------------------------------------

  function diaryEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.diaryFrame(chunk, seed, { portrait: Boolean(box && box.portrait), text: r.lineText });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="ldy-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w ldy-w${index === layout.key ? ' ldy-key' : ''}${index === layout.underline ? ' ldy-under' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join('')}</div>`
          )
          .join('')
      : '<div class="ldy-row"><span class="ls-w ldy-w" style="--d:0s">♪</span></div>';
    const photo = photoSlotActive(r) ? currentPhoto(r) : '';
    const artwork = photo || r.opts.artwork ? `<img src="${esc(photo || r.opts.artwork)}" alt="" loading="lazy" />` : '';
    const el = document.createElement('div');
    el.className = `ldy-frame ldy-align-${layout.align || 'left'}${layout.stack ? ' ldy-stack' : ''}`;
    el.style.setProperty('--ldy-tilt', `${layout.tilt}deg`);
    el.innerHTML = `
      ${layout.polaroid || photo ? `<div class="ldy-photo"><div class="ldy-photo-inner">${artwork}</div><i class="ldy-photo-tape"></i></div>` : ''}
      <svg class="ldy-doodle" viewBox="0 0 100 100" aria-hidden="true">${ICON_PATHS[layout.doodle] || ICON_PATHS.star}</svg>
      <div class="ldy-words">${rows}</div>
      <div class="ldy-note"><span>${esc(layout.motif.label)}</span><i></i></div>
      ${layout.scribble ? '<svg class="ldy-scribble" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M2 14 C 20 4 34 18 52 10 S 82 4 98 12"/></svg>' : ''}`;
    return el;
  }

  // Zeitung (news) ------------------------------------------------------------

  function newsEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.newsFrame(chunk, seed, { portrait: Boolean(box && box.portrait), text: r.lineText });
    const words = chunk.words;
    const headline = words.length
      ? words
          .map(
            (word, i) =>
              `<span class="ls-w lnw-w${i === layout.key ? ' lnw-key' : ''}" style="--d:${delayOf(word).toFixed(2)}s">${esc(word.text)}</span>`
          )
          .join('')
      : '<span class="ls-w lnw-w" style="--d:0s">♪</span>';
    const el = document.createElement('div');
    el.className = `lnw-frame${layout.stack ? ' lnw-stack' : ''}`;
    el.style.setProperty('--lnw-cols', String(layout.columns));
    const photo = photoSlotActive(r) ? currentPhoto(r) : '';
    const art = photo
      ? `<img class="lnw-photo-img" src="${esc(photo)}" alt="" loading="lazy" />`
      : iconSvg(layout.photoIcon, 'lnw-photo-icon');
    el.innerHTML = `
      <header class="lnw-head"><span class="lnw-kicker">${esc(layout.kicker)}</span><span class="lnw-edition">CLEANMUSIC · SONGTEXT</span></header>
      <div class="lnw-rule"></div>
      <div class="lnw-headline">${headline}</div>
      <div class="lnw-lower">
        <div class="lnw-photo" aria-hidden="true"><div class="lnw-photo-art">${art}</div><span>${esc(photo ? String(r.opts.title || '').slice(0, 32) : layout.photoLabel)}</span></div>
        <div class="lnw-cols" aria-hidden="true">${Array.from({ length: layout.columns }, () => `<span class="lnw-col">${'<i></i>'.repeat(72)}</span>`).join('')}</div>
      </div>
      <footer class="lnw-foot"><span>${esc(layout.motif.label)}</span><span>NR. ${String((Number(seed) >>> 0) % 900 + 100)}</span><span>SEITE 1</span></footer>`;
    return el;
  }

  // Terminal ------------------------------------------------------------------

  function terminalEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.terminalFrame(chunk, seed, { portrait: Boolean(box && box.portrait), text: r.lineText });
    const words = chunk.words;
    const line = words.length
      ? words
          .map(
            (word, i) =>
              `<span class="ls-w ltm-w${i === layout.key ? ' ltm-key' : ''}" style="--d:${delayOf(word).toFixed(2)}s">${esc(word.text)}</span>`
          )
          .join(' ')
      : '<span class="ls-w ltm-w" style="--d:0s">♪</span>';
    const el = document.createElement('div');
    el.className = `ltm-frame${layout.stack ? ' ltm-stack' : ''}`;
    el.innerHTML = `
      <div class="ltm-window">
        <div class="ltm-bar"><span>cleanmusic@local</span><span>~/lyrics</span></div>
        <div class="ltm-screen">
          <div class="ltm-cmd"><span class="ltm-prompt">${esc(layout.prompt)}</span> <span class="ltm-command">${esc(layout.command)}</span><span class="ltm-cursor" aria-hidden="true"></span></div>
          <div class="ltm-words">${line}</div>
          <div class="ltm-status"><span>MOTIF ${esc(layout.label)}</span><span>ONLINE</span><span>48 kHz</span></div>
        </div>
      </div>`;
    return el;
  }

  // Tunnel --------------------------------------------------------------------

  function tunnelEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const layout = LV.tunnelFrame(chunk, seed, { portrait: Boolean(box && box.portrait), text: r.lineText });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="ltn-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w ltn-w${index === layout.key ? ' ltn-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join('')}</div>`
          )
          .join('')
      : '<div class="ltn-row"><span class="ls-w ltn-w" style="--d:0s">♪</span></div>';
    const rings = Array.from(
      { length: layout.rings },
      (_, i) => `<i style="--i:${i};--ring-rot:${(layout.spin + i * 9).toFixed(1)}deg"></i>`
    ).join('');
    const el = document.createElement('div');
    el.className = `ltn-frame${layout.stack ? ' ltn-stack' : ''}`;
    el.style.setProperty('--ltn-depth', String(layout.depth));
    el.innerHTML = `
      <div class="ltn-rings" aria-hidden="true">${rings}</div>
      <div class="ltn-core" aria-hidden="true">${iconSvg(layout.icon, 'ltn-core-icon')}</div>
      <div class="ltn-words">${rows}</div>`;
    return el;
  }

  // Chat (2.3.1) ----------------------------------------------------------------

  function chatEl(r, chunk, seed, delayOf) {
    const LV = lv();
    const box = stageSize(r);
    const lines = Array.isArray(r.opts.lines) ? r.opts.lines : [];
    const li = Math.max(0, Number(r.opts.index) || 0);
    const intro = Number(r.opts.index) < 0;
    const prev = !intro && li > 0 && lines[li - 1] ? lines[li - 1].text : '';
    const next = intro ? (lines[0] && lines[0].text) || '' : (lines[li + 1] && lines[li + 1].text) || '';
    const thread = LV.chatThread(r.chunks, r.chunkIndex, { lineIndex: li, prevText: prev, nextText: next, max: box && box.portrait ? 5 : 4 });
    let lastDelay = 0;
    const bubble = (b) => {
      let inner;
      if (b.text != null) {
        inner = esc(b.text);
      } else {
        const words = (r.chunks[b.chunk] && r.chunks[b.chunk].words) || [];
        inner = words.length
          ? words
              .map((word, i) => {
                if (!b.fresh) return esc(word.text);
                const d = delayOf(word);
                lastDelay = Math.max(lastDelay, d);
                return `<span class="ls-w lch-w${i === thread.key ? ' lch-key' : ''}" style="--d:${d.toFixed(2)}s">${esc(word.text)}</span>`;
              })
              .join(' ')
          : '♪';
      }
      const meta = b.fresh && b.side === 'me' ? '<span class="lch-meta">Gesendet</span>' : '';
      return `<div class="lch-msg lch-${b.side}${b.fresh ? ' lch-fresh' : ''}"><div class="lch-bubble">${inner}</div>${meta}</div>`;
    };
    const body = thread.bubbles.map(bubble).join('');
    const typing = thread.typing
      ? `<div class="lch-msg lch-${thread.typing} lch-typing" style="--td:${(lastDelay + 0.6).toFixed(2)}s"><div class="lch-bubble"><i></i><i></i><i></i></div></div>`
      : '';
    const title = String(r.opts.title || 'CleanMusic');
    const avatar = r.opts.artwork
      ? `<img src="${esc(r.opts.artwork)}" alt="" />`
      : `<b>${esc(Array.from(title)[0] || '♪')}</b>`;
    const el = document.createElement('div');
    el.className = `lch-frame${r.chunkIndex > 0 ? ' lch-scroll' : ''}`;
    el.innerHTML = `
      <header class="lch-head"><span class="lch-avatar" aria-hidden="true">${avatar}</span><span class="lch-who"><b>${esc(title)}</b><small>${thread.typing ? 'schreibt …' : 'online'}</small></span></header>
      <div class="lch-thread">${body}${typing}</div>`;
    return el;
  }

  // Aurora (2.3.1) --------------------------------------------------------------

  function auroraEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().auroraFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lau-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lau-w${index === layout.key ? ' lau-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join('')}</div>`
          )
          .join('')
      : '<div class="lau-row"><span class="ls-w lau-w" style="--d:0s">♪</span></div>';
    const el = document.createElement('div');
    el.className = `lau-frame lau-rise-${layout.rise}${layout.stack ? ' lau-stack' : ''}`;
    el.style.setProperty('--lau-drift', `${layout.drift}deg`);
    el.innerHTML = `<div class="lau-words">${rows}</div>`;
    return el;
  }

  // Schneekugel / snowglobe (2.12) --------------------------------------------

  // Globe diameter in px (the words, the snow and the base follow it).
  function snowglobeSize(box) {
    return box ? Math.min(box.h * (box.portrait ? 0.6 : 0.78), box.w * 0.92) : 0;
  }

  function sizeSnowglobe(r) {
    const d = snowglobeSize(stageSize(r));
    if (d) r.stage.style.setProperty('--lsg-d', `${Math.round(d)}px`);
    return d;
  }

  function snowglobeEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    sizeSnowglobe(r);
    const layout = lv().snowglobeFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lsg-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lsg-w${index === layout.key ? ' lsg-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join('')}</div>`
          )
          .join('')
      : '<div class="lsg-row"><span class="ls-w lsg-w" style="--d:0s">❄</span></div>';
    const el = document.createElement('div');
    el.className = `lsg-frame lsg-sway-${layout.sway}${layout.stack ? ' lsg-stack' : ''}`;
    el.style.setProperty('--lsg-tilt', `${layout.tilt}deg`);
    el.innerHTML = `<div class="lsg-words">${rows}</div>`;
    return el;
  }

  // Reels / phone / drive / arcade / aquarium (2.13) ---------------------------

  // Shared word rows for the screen styles: one row per caption line, every
  // word keeps its timestamp.
  function lyricRows(chunk, layout, delayOf, rowClass, wordClass, keyClass) {
    const words = Array.isArray(chunk && chunk.words) ? chunk.words : [];
    if (!words.length) {
      return `<div class="${rowClass}"><span class="ls-w ${wordClass}" style="--d:0s">♪</span></div>`;
    }
    return layout.rows
      .map(
        (row) =>
          `<div class="${rowClass}">${row
            .map(
              (index) =>
                `<span class="ls-w ${wordClass}${index === layout.key ? ` ${keyClass}` : ''}" style="--d:${delayOf(words[index]).toFixed(
                  2
                )}s">${esc(words[index].text)}</span>`
            )
            .join(' ')}</div>`
      )
      .join('');
  }

  function clockText(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  function paintReels(r) {
    const progress = r.stage.querySelector('.lrl-progress');
    if (!progress) return;
    const total = Math.max(1, Math.min(12, ((r.opts && r.opts.lines) || []).length || 1));
    if (progress.children.length !== total) progress.innerHTML = Array.from({ length: total }, () => '<i></i>').join('');
    const at = Math.max(0, Number(r.opts && r.opts.index) || 0);
    Array.from(progress.children).forEach((seg, i) => {
      seg.classList.toggle('done', i < at);
      seg.classList.toggle('now', i === at);
    });
  }

  function reelsEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const lines = Array.isArray(r.opts.lines) ? r.opts.lines : [];
    const layout = lv().reelsFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      lineIndex: r.opts.index,
      total: lines.length,
      frame: r.frameBase + r.chunkIndex,
      title: r.opts.title,
      artist: r.opts.artist,
    });
    const rows = lyricRows(chunk, layout, delayOf, 'lrl-row', 'lrl-w', 'lrl-key');
    const tags = layout.tags.map((tag) => `<span class="lrl-tag">${esc(tag)}</span>`).join('');
    const el = document.createElement('div');
    el.className = `lrl-frame${layout.stack ? ' lrl-stack' : ''}`;
    el.style.setProperty('--lrl-tilt', `${layout.tilt}deg`);
    el.innerHTML = `<div class="lrl-caption"><div class="lrl-words">${rows}</div><div class="lrl-tags">${tags}</div></div>`;
    const set = (selector, text) => {
      const node = r.stage.querySelector(selector);
      if (node) node.textContent = text;
    };
    set('.lrl-likes', layout.likesText);
    set('.lrl-comments', layout.commentsText);
    set('.lrl-shares', layout.sharesText);
    set('.lrl-handle', `@${layout.handle}`);
    set('.lrl-sound', `♪ ${layout.sound}`);
    paintReels(r);
    return el;
  }

  // Phone height/width in px (the notifications and words follow it).
  function phoneSize(box) {
    if (!box) return null;
    const w = box.portrait
      ? Math.min(box.w * 0.94, box.h * 0.5)
      : Math.min(box.w * 0.4, box.h * 0.5);
    const h = Math.min(box.h * 0.94, w * 2.05);
    return { w: Math.round(w), h: Math.round(h) };
  }

  function sizePhone(r) {
    const size = phoneSize(stageSize(r));
    if (!size) return null;
    r.stage.style.setProperty('--lph-w', `${size.w}px`);
    r.stage.style.setProperty('--lph-h', `${size.h}px`);
    return size;
  }

  function phoneEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    sizePhone(r);
    const lines = Array.isArray(r.opts.lines) ? r.opts.lines : [];
    const prev = r.opts.index > 0 && lines[r.opts.index - 1] ? lines[r.opts.index - 1].text : '';
    const layout = lv().phoneFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      lineIndex: r.opts.index,
      time: currentTime(r),
      text: r.lineText,
      prevText: prev,
      title: r.opts.title,
      artist: r.opts.artist,
    });
    const rows = lyricRows(chunk, layout, delayOf, 'lph-word-row', 'lph-w', 'lph-key');
    const fresh = layout.notices.find((note) => note.fresh);
    const older = layout.notices
      .filter((note) => !note.fresh)
      .map(
        (note) =>
          `<article class="lph-note lph-old"><span class="lph-app lph-tone-${note.tone}">${phoneIcon(note.icon)}</span><div class="lph-note-body"><div class="lph-note-head"><b>${esc(
            note.app
          )}</b><span>${esc(note.ago)}</span></div><p>${esc(note.text)}</p></div></article>`
      )
      .join('');
    const el = document.createElement('div');
    el.className = 'lph-frame';
    el.innerHTML = `
      <article class="lph-note lph-fresh">
        <span class="lph-app lph-tone-${layout.notices[0] ? layout.notices[0].tone : 'pink'}">${phoneIcon(layout.icon)}</span>
        <div class="lph-note-body">
          <div class="lph-note-head"><b>${esc(layout.app)}</b><span>jetzt</span></div>
          <div class="lph-words">${rows}</div>
        </div>
      </article>${older}`;
    const set = (selector, text) => {
      const node = r.stage.querySelector(selector);
      if (node) node.textContent = text;
    };
    set('.lph-clock', layout.clock);
    set('.lph-bigclock', layout.clock);
    set('.lph-date', layout.date);
    set('.lph-song b', String(r.opts.title || layout.app || 'CleanMusic').slice(0, 40));
    set('.lph-song small', String(r.opts.artist || 'Single').slice(0, 40));
    set('.lph-pos', clockText(currentTime(r)));
    const batt = r.stage.querySelector('.lph-batt b');
    if (batt) batt.style.setProperty('--lph-charge', `${layout.battery}%`);
    const sig = r.stage.querySelector('.lph-sig');
    if (sig) sig.dataset.bars = String(layout.signal);
    if (fresh) el.dataset.app = fresh.app;
    return el;
  }

  function driveEl(r, chunk, seed, delayOf) {
    const layout = lv().driveFrame(chunk, seed, {
      lineIndex: r.opts.index,
      text: r.lineText,
      title: r.opts.title,
      artist: r.opts.artist,
    });
    r.stage.dataset.weather = layout.weather;
    const rows = lyricRows(chunk, layout, delayOf, 'ldr-row', 'ldr-w', 'ldr-key');
    const label = layout.weather === 'rain' ? 'REGEN' : layout.weather === 'snow' ? 'SCHNEE' : layout.weather === 'fog' ? 'NEBEL' : 'KLAR';
    const el = document.createElement('div');
    el.className = `ldr-frame${layout.stack ? ' ldr-stack' : ''}`;
    el.style.setProperty('--ldr-drift', `${layout.drift}deg`);
    el.innerHTML = `
      <div class="ldr-sign">
        <span class="ldr-kicker">AUSFAHRT ${esc(layout.exit)}</span>
        <div class="ldr-words">${rows}</div>
        <span class="ldr-sub">${esc(label)} · ${esc(layout.station)}</span>
      </div>`;
    const set = (selector, text) => {
      const node = r.stage.querySelector(selector);
      if (node) node.textContent = text;
    };
    set('.ldr-speed b', layout.speedText);
    set('.ldr-gear', layout.gear);
    set('.ldr-fm', layout.station);
    return el;
  }

  function arcadeEl(r, chunk, seed, delayOf) {
    const layout = lv().arcadeFrame(chunk, seed, {
      lineIndex: r.opts.index,
      frame: r.frameBase + r.chunkIndex,
      title: r.opts.title,
    });
    const rows = lyricRows(chunk, layout, delayOf, 'lar-row', 'lar-w', 'lar-key');
    const el = document.createElement('div');
    el.className = `lar-frame${layout.stack ? ' lar-stack' : ''}`;
    el.innerHTML = `
      <div class="lar-stage">
        ${layout.coin ? '<span class="lar-coin" aria-hidden="true">+100</span>' : ''}
        <div class="lar-words">${rows}</div>
        <i class="lar-sprite" style="--x:${layout.sprite}%" aria-hidden="true">${arcadeInvader()}</i>
      </div>`;
    const set = (selector, text) => {
      const node = r.stage.querySelector(selector);
      if (node) node.textContent = text;
    };
    set('.lar-score', layout.scoreText);
    set('.lar-hi', layout.hiText);
    set('.lar-level', String(layout.level).padStart(2, '0'));
    set('.lar-combo', `COMBO x${layout.combo}`);
    set('.lar-hint', layout.intro ? 'PRESS START' : 'INSERT COIN');
    const lives = r.stage.querySelector('.lar-lives');
    if (lives) lives.innerHTML = '♥'.repeat(layout.lives) + `<span class="lar-lost">${'♥'.repeat(3 - layout.lives)}</span>`;
    const power = r.stage.querySelector('.lar-power i');
    if (power) power.style.setProperty('--lar-power', String(layout.power));
    return el;
  }

  function aquariumEl(r, chunk, seed, delayOf) {
    const layout = lv().aquariumFrame(chunk, seed, { lineIndex: r.opts.index, title: r.opts.title });
    const rows = lyricRows(chunk, layout, delayOf, 'laq-row', 'laq-w', 'laq-key');
    const el = document.createElement('div');
    el.className = `laq-frame${layout.stack ? ' laq-stack' : ''}`;
    el.innerHTML = `<div class="laq-words">${rows}</div>`;
    const set = (selector, text) => {
      const node = r.stage.querySelector(selector);
      if (node) node.textContent = text;
    };
    set('.laq-depth', `${layout.depth.toFixed(1).replace('.', ',')} m`);
    const o2 = r.stage.querySelector('.laq-o2');
    if (o2) {
      o2.innerHTML = `<i><b style="--laq-o2:${layout.oxygen}%"></b></i>O₂ ${layout.oxygen} %`;
    }
    r.stage.style.setProperty('--laq-temp', `${layout.temp}°C`);
    return el;
  }

  // Bühne / concert (2.3.1) -----------------------------------------------------

  function concertEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().concertFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lcn-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lcn-w${index === layout.key ? ' lcn-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join('')}</div>`
          )
          .join('')
      : '<div class="lcn-row"><span class="ls-w lcn-w" style="--d:0s">♪</span></div>';
    const beams = layout.beams
      .map(
        (beam, i) =>
          `<i class="lcn-beam lcn-t${beam.tone}" style="--x:${beam.x}%;--a:${beam.angle}deg;--bw:${beam.width}vmax;--i:${i}"></i>`
      )
      .join('');
    const keyWord = layout.key >= 0 && words[layout.key] ? words[layout.key] : null;
    const flash = layout.flash && keyWord ? `<div class="lcn-flash" style="--d:${delayOf(keyWord).toFixed(2)}s" aria-hidden="true"></div>` : '';
    const el = document.createElement('div');
    el.className = `lcn-frame${layout.stack ? ' lcn-stack' : ''}`;
    el.innerHTML = `<div class="lcn-beams" aria-hidden="true">${beams}</div>${flash}<div class="lcn-words">${rows}</div>`;
    return el;
  }

  // Raster / Swiss (2.3.1) ------------------------------------------------------

  function swissEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().swissFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      lineIndex: Math.max(0, Number(r.opts.index) || 0),
      text: r.lineText,
    });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row, rowIndex) =>
              `<div class="lsw-row" style="--r:${rowIndex}">${row
                .map(
                  (index) =>
                    `<span class="ls-w lsw-w${index === layout.key ? ' lsw-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lsw-row"><span class="ls-w lsw-w" style="--d:0s">♪</span></div>';
    const b = layout.block;
    const el = document.createElement('div');
    el.className = `lsw-frame lsw-slide-${layout.slide}${layout.stack ? ' lsw-stack' : ''}`;
    el.innerHTML = `
      <div class="lsw-block lsw-${b.kind}" style="--bx:${b.x}%;--by:${b.y}%;--bs:${b.size}vmin" aria-hidden="true"></div>
      <div class="lsw-number" aria-hidden="true">${esc(layout.number)}</div>
      <div class="lsw-meta" aria-hidden="true"><span>ZEILE ${esc(layout.number)}</span><span>${esc(layout.label)}</span><span>${esc(String(r.opts.title || '').slice(0, 40))}</span></div>
      <div class="lsw-words">${rows}</div>`;
    return el;
  }

  // Inferno (2.6.1) -----------------------------------------------------------

  function infernoEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().infernoFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lfi-row">${row
                .map((index) => {
                  const lane = layout.lanes[index] ? 1 : 0;
                  const text = esc(words[index].text);
                  return `<span class="ls-w lfi-w lfi-tone-${lane} lfi-from-${lane}${index === layout.key ? ' lfi-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s"><span class="lfi-edge" aria-hidden="true">${text}</span><span class="lfi-fill">${text}</span></span>`;
                })
                .join('')}</div>`
          )
          .join('')
      : '<div class="lfi-row"><span class="ls-w lfi-w lfi-tone-0 lfi-from-0" style="--d:0s"><span class="lfi-edge" aria-hidden="true">♪</span><span class="lfi-fill">♪</span></span></div>';
    const el = document.createElement('div');
    el.className = `lfi-frame${layout.stack ? ' lfi-stack' : ''}`;
    el.style.setProperty('--lfi-tilt', `${layout.tilt}deg`);
    r.stage.style.setProperty('--lfi-split', `${layout.split}%`);
    const impact = layout.impact
      ? `<div class="lfi-shock" aria-hidden="true"></div>${layout.sparks
          .map((spark) => `<i class="lfi-spark" style="--dx:${spark.dx};--dy:${spark.dy};--sd:${spark.delay}s" aria-hidden="true"></i>`)
          .join('')}`
      : '';
    if (layout.impact && words[layout.key]) el.style.setProperty('--kd', `${delayOf(words[layout.key]).toFixed(2)}s`);
    el.innerHTML = `${impact}<div class="lfi-words">${rows}</div>`;
    return el;
  }

  // Warp (2.6.3) ---------------------------------------------------------------

  function warpEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().warpFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      energy: r.beat,
    });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lwp-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lwp-w${index === layout.key ? ' lwp-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lwp-row"><span class="ls-w lwp-w" style="--d:0s">♪</span></div>';
    const el = document.createElement('div');
    el.className = `lwp-frame${layout.stack ? ' lwp-stack' : ''}`;
    el.style.setProperty('--lwp-tilt', `${layout.tilt}deg`);
    el.style.setProperty('--lwp-roll', `${layout.roll}deg`);
    el.style.setProperty('--lwp-drift', String(layout.drift));
    el.style.setProperty('--lwp-speed', String(layout.speed));
    el.innerHTML = `<div class="lwp-words">${rows}</div>`;
    return el;
  }

  // Vinyl (2.6.3) --------------------------------------------------------------

  function vinylEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const lines = Array.isArray(r.opts.lines) ? r.opts.lines : [];
    const lineIndex = Math.max(0, Number(r.opts.index) || 0);
    const layout = lv().vinylFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      lineIndex,
      bpm: r.opts.bpm,
      title: r.opts.title,
      nextLines: lines.slice(lineIndex + 1, lineIndex + 4).map((line) => line && line.text),
    });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row, rowIndex) =>
              `<div class="lvn-row" style="--r:${rowIndex}">${row
                .map(
                  (index) =>
                    `<span class="ls-w lvn-w${index === layout.key ? ' lvn-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lvn-row"><span class="ls-w lvn-w" style="--d:0s">♪</span></div>';
    const el = document.createElement('div');
    el.className = `lvn-frame${layout.stack ? ' lvn-stack' : ''}`;
    el.style.setProperty('--lvn-tilt', `${layout.tilt}deg`);
    el.style.setProperty('--lvn-spin', `${Math.round((60 / layout.rpm) * 10) / 10}s`);
    const next = layout.nextTracks.length
      ? `<ol class="lvn-next" aria-hidden="true">${layout.nextTracks
          .map(
            (text, i) =>
              `<li><b>${String((Number(layout.trackNo) || 1) + i + 1).padStart(2, '0')}</b><span>${esc(text)}</span></li>`
          )
          .join('')}</ol>`
      : '';
    el.innerHTML = `
      <div class="lvn-sleeve">
        <header class="lvn-sleeve-head"><span>SEITE ${esc(layout.side)}</span><span>TRACK ${esc(layout.trackNo)}</span><span>${layout.rpm} RPM</span><span>${esc(layout.catalog)}</span></header>
        <div class="lvn-words">${rows}</div>
        ${next}
        <footer class="lvn-foot"><i></i><span>${esc(String(r.opts.title || 'CleanMusic').slice(0, 48))}</span></footer>
      </div>`;
    return el;
  }

  // Confetti (2.6.3) -----------------------------------------------------------

  function confettiEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().confettiFrame(chunk, seed, { portrait: Boolean(box && box.portrait) });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lcf-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lcf-w${index === layout.key ? ' lcf-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lcf-row"><span class="ls-w lcf-w" style="--d:0s">♪</span></div>';
    const keyWord = layout.key >= 0 && words[layout.key] ? words[layout.key] : null;
    const burst =
      layout.burst && keyWord
        ? `<div class="lcf-burst" style="--bd:${delayOf(keyWord).toFixed(2)}s" aria-hidden="true">${Array.from(
            { length: layout.burstCount || 10 },
            (_value, i) => `<i style="--i:${i}"></i>`
          ).join('')}</div>`
        : '';
    const el = document.createElement('div');
    el.className = `lcf-frame${layout.stack ? ' lcf-stack' : ''}`;
    el.style.setProperty('--lcf-tilt', `${layout.tilt}deg`);
    el.style.setProperty('--lcf-bounce', String(layout.bounce));
    el.innerHTML = `${burst}<div class="lcf-words">${rows}</div>`;
    return el;
  }

  // Film strip (2.7) ----------------------------------------------------------

  function filmEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().filmFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      lineIndex: Math.max(0, Number(r.opts.index) || 0),
    });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lfm-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lfm-w${index === layout.key ? ' lfm-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lfm-row"><span class="ls-w lfm-w" style="--d:0s">♪</span></div>';
    const photo = currentPhoto(r);
    const still = photo
      ? `<img src="${esc(photo)}" alt="" loading="lazy" draggable="false" />`
      : '<i class="lfm-blank"></i>';
    const el = document.createElement('div');
    el.className = `lfm-frame lfm-${layout.gate}${layout.stack ? ' lfm-stack' : ''}`;
    el.style.setProperty('--lfm-tilt', `${layout.tilt}deg`);
    el.style.setProperty('--lfm-leader', String(layout.leader));
    el.innerHTML = `
      <div class="lfm-strip">
        <div class="lfm-cell lfm-side lfm-side-l"><span>${still}</span></div>
        <div class="lfm-cell lfm-main">
          <div class="lfm-leader" aria-hidden="true"><i></i><b>${layout.leader}</b></div>
          <div class="lfm-words">${rows}</div>
          <footer class="lfm-meta"><span>${esc(String(r.opts.title || 'CleanMusic').slice(0, 34))}</span><span>${String(layout.lineNo).padStart(2, '0')}</span><span>${layout.gate.toUpperCase()}</span></footer>
        </div>
        <div class="lfm-cell lfm-side lfm-side-r"><span>${still}</span></div>
      </div>`;
    return el;
  }

  // Cassette (2.7) ------------------------------------------------------------

  function tapeEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().tapeFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      lineIndex: Math.max(0, Number(r.opts.index) || 0),
      time: currentTime(r),
    });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lta-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lta-w${index === layout.key ? ' lta-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lta-row"><span class="ls-w lta-w" style="--d:0s">♪</span></div>';
    const el = document.createElement('div');
    el.className = `lta-frame${layout.stack ? ' lta-stack' : ''}`;
    el.style.setProperty('--lta-tilt', `${layout.labelTilt}deg`);
    el.style.setProperty('--lta-reel-a', `${layout.reelA}s`);
    el.style.setProperty('--lta-reel-b', `${layout.reelB}s`);
    el.innerHTML = `
      <div class="lta-jcard">
        <header class="lta-head"><span>SEITE ${esc(layout.side)}</span><span>TRACK ${esc(layout.trackNo)}</span><span>${esc(layout.counter)}</span></header>
        <div class="lta-words">${rows}</div>
        <footer class="lta-foot"><i></i><span>${esc(String(r.opts.title || 'CleanMusic').slice(0, 42))}</span><b>${esc(String(r.opts.artist || '').slice(0, 18))}</b></footer>
      </div>`;
    return el;
  }

  // Polaroid (2.7) ------------------------------------------------------------

  function polaroidEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().polaroidFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      text: r.lineText,
    });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lpo-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lpo-w${index === layout.key ? ' lpo-key' : ''}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lpo-row"><span class="ls-w lpo-w" style="--d:0s">♪</span></div>';
    const photo = currentPhoto(r);
    const motif = lv().motifOf(r.lineText || '', seed);
    const image = photo
      ? `<img src="${esc(photo)}" alt="" loading="lazy" draggable="false" />`
      : `<i class="lpo-blank">${iconSvg(motif.icon, 'lpo-motif')}</i>`;
    const el = document.createElement('div');
    el.className = `lpo-frame${layout.stack ? ' lpo-stack' : ''}`;
    el.style.setProperty('--lpo-tilt', `${layout.tilt}deg`);
    el.style.setProperty('--lpo-rot', `${layout.cards[0] ? layout.cards[0].rot : 0}deg`);
    el.innerHTML = `
      <div class="lpo-card lpo-main">
        <i class="lpo-tape" aria-hidden="true"></i>
        <div class="lpo-photo">${image}</div>
        <div class="lpo-words">${rows}</div>
        <div class="lpo-caption">${esc(String(r.opts.artist || r.opts.title || 'CleanMusic').slice(0, 38))}</div>
      </div>`;
    return el;
  }

  // VHS (2.7) -----------------------------------------------------------------

  function vhsEl(r, chunk, seed, delayOf) {
    const box = stageSize(r);
    const layout = lv().vhsFrame(chunk, seed, {
      portrait: Boolean(box && box.portrait),
      lineIndex: Math.max(0, Number(r.opts.index) || 0),
      time: currentTime(r),
      title: r.opts.title,
    });
    const words = chunk.words;
    const rows = words.length
      ? layout.rows
          .map(
            (row) =>
              `<div class="lvh-row">${row
                .map(
                  (index) =>
                    `<span class="ls-w lvh-w${index === layout.key ? ' lvh-key' : ''}" data-lvh="${esc(words[index].text)}" style="--d:${delayOf(words[index]).toFixed(2)}s">${esc(words[index].text)}</span>`
                )
                .join(' ')}</div>`
          )
          .join('')
      : '<div class="lvh-row"><span class="ls-w lvh-w" data-lvh="♪" style="--d:0s">♪</span></div>';
    const el = document.createElement('div');
    el.className = `lvh-frame${layout.stack ? ' lvh-stack' : ''}`;
    el.style.setProperty('--lvh-tilt', `${layout.tilt}deg`);
    el.style.setProperty('--lvh-chroma', `${layout.chroma}em`);
    el.innerHTML = `<div class="lvh-words">${rows}</div>`;
    r.stage.style.setProperty('--lvh-track', `${layout.tracking}%`);
    const clock = r.stage.querySelector('.lvh-clock');
    const count = r.stage.querySelector('.lvh-count');
    if (clock) clock.textContent = layout.clock;
    if (count) count.textContent = `SP ${layout.tapeNo}:${layout.counter}`;
    const play = r.stage.querySelector('.lvh-play');
    if (play) play.textContent = layout.label;
    return el;
  }

  function drawSpectrum(r, bands) {
    const canvas = r.stage.querySelector('.lc-spectrum');
    if (!canvas) return;
    const ratio = Math.min(perf() === 'saver' ? 1 : 1.5, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * ratio);
    const h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (!Array.isArray(bands) || !bands.length) return;
    const c = r.cinema || {};
    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, c.key || '#f8d51c');
    grad.addColorStop(0.35, c.ember || '#ff9a2e');
    grad.addColorStop(1, c.glow || '#e4561a');
    ctx.fillStyle = grad;
    // Symmetric: the bass in the middle, the highs towards both edges.
    const n = bands.length;
    const slot = w / 2 / n;
    const bar = Math.max(1, slot * 0.42);
    for (let i = 0; i < n; i += 1) {
      const v = Math.max(0, Math.min(1, Number(bands[i]) || 0));
      const height = Math.max(ratio, v ** 1.6 * h);
      const offset = (i + 0.5) * slot;
      ctx.globalAlpha = 0.35 + v * 0.65;
      ctx.fillRect(w / 2 - offset - bar / 2, h - height, bar, height);
      ctx.fillRect(w / 2 + offset - bar / 2, h - height, bar, height);
    }
    ctx.globalAlpha = 1;
  }

  /* --- Lyric Video (stacked blocks) --------------------------------------------- */

  function renderStacked(r) {
    const LV = lv();
    const { stage } = r;
    const lines = Array.isArray(r.opts.lines) ? r.opts.lines : [];
    const index = r.opts.index;
    const line = lines[index];
    const next = lines[index + 1];
    const text = String((line && line.text) || '♪');
    const layout = LV.layoutLine(text, seedOf(text));
    const saver = perf() === 'saver';
    const reduced = r.reduced;
    const dur = line && next ? Math.max(0.6, Math.min(10, next.time - line.time || 4)) : 4;

    stage.className = `ly-kinetic ly-k-lyricvideo lv-stage ls-fit ${layout.dark ? 'lv-dark' : 'lv-light'}${
      layout.single ? ' lv-single' : ''
    }${reduced ? ' lv-reduced ls-reduced' : ''}`;
    r.dark = layout.dark;

    const flat = [];
    layout.blocks.forEach((block) => block.forEach((word) => flat.push(word)));
    const times = line ? LV.wordTimes(line, next ? next.time : undefined) : [];
    const start = line ? Number(line.time) || 0 : 0;

    const wordHtml = (word, at) => {
      const delay = times[at]
        ? Math.max(0, Math.min(dur * 0.65, times[at].time - start))
        : (at / Math.max(1, flat.length)) * Math.min(2.4, dur * 0.65);
      const cls = `lv-word lv-${word.style} lv-s${word.size}`;
      const dir = seedOf(`${word.text}:${at}`) % 4;
      const vars = reduced
        ? `--lv-delay:${delay.toFixed(2)}s`
        : `--lv-delay:${delay.toFixed(2)}s;--lv-dx:${dir === 0 ? '-46vw' : dir === 1 ? '46vw' : '0'};--lv-dy:${
            dir === 2 ? '-30vh' : dir === 3 ? '30vh' : '0'
          };--lv-skew:${(seedOf(word.text) % 21) - 10}deg;--lv-blur:${saver ? '0px' : '12px'}`;
      const inner = word.style === 'vertical' ? Array.from(word.text).map((ch) => `<i>${esc(ch)}</i>`).join('') : esc(word.text);
      const time = times[at] ? Number(times[at].time) || 0 : start;
      return `<span class="${cls}" data-lw-time="${time.toFixed(2)}" style="${vars}">${inner}</span>`;
    };

    let body;
    if (layout.single) {
      const word = flat[0] ? Object.assign({}, flat[0], { style: 'accent', size: 3 }) : { text, style: 'accent', size: 3 };
      body = `<div class="lv-frame lv-frame-single">${wordHtml(word, 0)}</div>`;
    } else {
      let at = 0;
      body = layout.blocks.map((block) => `<div class="lv-block">${block.map((word) => wordHtml(word, at++)).join('')}</div>`).join('');
    }

    const artwork = r.opts.artwork;
    const silhouette = !saver && artwork ? `<img class="lv-silhouette" src="${esc(artwork)}" alt="" aria-hidden="true" />` : '';
    const deco = saver
      ? ''
      : `<svg class="lv-deco" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <g class="lv-lines">
          <line x1="0" y1="11" x2="100" y2="4" />
          <line x1="0" y1="30" x2="100" y2="23" />
          <line x1="6" y1="99" x2="100" y2="91" />
          <line x1="0" y1="72" x2="100" y2="65" />
        </g>
        <path class="lv-flame lv-flame-a" d="M12 6 C 19 14 22 20 22 27 A 10 10 0 1 1 2 27 C 2 20 5 14 12 6 Z" />
        <path class="lv-flame lv-flame-b" d="M92 74 C 97 80 99 85 99 91 A 7 7 0 1 1 85 91 C 85 85 87 80 92 74 Z" />
        <circle class="lv-circle" cx="80" cy="18" r="6" />
      </svg>`;

    stage.innerHTML = `<div class="lv-body">${body}</div>${silhouette}${deco}<p class="ly-k-next">${esc((next && next.text) || '')}</p>`;
    fitStacked(r);
  }

  function pulseStacked(r, now, viz) {
    const energy = viz.energy ? viz.energy() : 0;
    const level = viz.level ? viz.level() : 0;
    r.stage.style.setProperty('--lv-pulse', (1 + Math.min(1, level * 1.5) * 0.035).toFixed(4));
    r.stage.style.setProperty('--lv-shake', `${(energy * 2).toFixed(2)}px`);
    // Strong beat flips light/dark with a minimum gap – no strobing.
    if (energy > 0.82 && now - r.lastFlip > 900) {
      r.lastFlip = now;
      r.dark = !r.dark;
      r.stage.classList.toggle('lv-dark', r.dark);
      r.stage.classList.toggle('lv-light', !r.dark);
    }
  }

  /* --- Fitting: as big as the screen allows ------------------------------------- */

  function stageSize(r) {
    const w = r.stage.clientWidth;
    const h = r.stage.clientHeight;
    return w > 40 && h > 40 ? { w, h, portrait: h > w * 1.15 } : null;
  }

  // Font size (px) so that `el` (measured at 100px) fills maxW × maxH.
  function fitSize(el, maxW, maxH, cap) {
    if (!el) return 0;
    el.style.fontSize = '100px';
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (!w || !h) return 0;
    const size = Math.min((maxW / w) * 100, (maxH / h) * 100, cap);
    el.style.fontSize = `${Math.max(12, size).toFixed(1)}px`;
    return size;
  }

  // Measures the union of the word boxes (rotations included) with the
  // entrance animations switched off – otherwise a mid-animation scale would
  // make the words too big.
  function fitGroup(r, el, maxW, maxH, cap, selector) {
    if (!el) return 0;
    r.stage.classList.add('ls-measuring');
    el.style.fontSize = '100px';
    const rects = Array.from(el.querySelectorAll(selector))
      .map((node) => node.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
    if (!rects.length) {
      // No word boxes (hidden frame): at least do not leave the measuring size.
      el.style.fontSize = `${Math.max(12, Math.min(maxW, maxH) * 0.24).toFixed(1)}px`;
      r.stage.classList.remove('ls-measuring');
      return 0;
    }
    const left = Math.min(...rects.map((rect) => rect.left));
    const right = Math.max(...rects.map((rect) => rect.right));
    const top = Math.min(...rects.map((rect) => rect.top));
    const bottom = Math.max(...rects.map((rect) => rect.bottom));
    const width = right - left;
    const height = bottom - top;
    let size = 0;
    if (width > 0 && height > 0) {
      size = Math.min((maxW * 0.95 / width) * 100, (maxH * 0.95 / height) * 100, cap);
      el.style.fontSize = `${Math.max(12, size).toFixed(1)}px`;
    }
    r.stage.classList.remove('ls-measuring');
    return size;
  }

  function fitStacked(r) {
    const box = stageSize(r);
    const body = r.stage.querySelector('.lv-body');
    if (!box || !body) return;
    // The size lives on the stage element, so the stage HTML stays stable.
    r.stage.style.setProperty('--lv-size', '100px');
    const w = body.offsetWidth;
    const h = body.offsetHeight;
    if (!w || !h) return;
    const size = Math.min(((box.w * 0.88) / w) * 100, ((box.h * 0.8) / h) * 100, box.h * 0.7) * r.scale;
    r.stage.style.setProperty('--lv-size', `${Math.max(16, size).toFixed(1)}px`);
  }

  function fitFrame(r, el) {
    const box = stageSize(r);
    if (!box || !el || !el.isConnected) return;
    const s = r.scale;
    if (r.style === 'poster') {
      const cover = (Number(el.dataset.cover) || 1.1) * (box.portrait ? 1.25 : 1);
      fitSize(el.querySelector('.lp-bigword'), box.w * cover * s, box.h * 0.96, box.h * 0.94);
      fitSize(el.querySelector('.lp-small'), box.w * 0.64 * s, box.h * 0.3, box.h * 0.2 * s);
    } else if (r.style === 'brush') {
      const single = el.querySelectorAll('.lb-row').length <= 1;
      fitSize(el.querySelector('.lb-rows'), box.w * 0.88 * s, box.h * (single ? 0.9 : 0.8), box.h * (single ? 0.78 : 0.5) * s);
    } else if (r.style === 'cinema') {
      const cover = (Number(el.dataset.cover) || 1) * (box.portrait ? 1.15 : 1);
      const stacked = el.classList.contains('lc-stack');
      fitSize(el.querySelector('.lc-drift'), box.w * (stacked ? 0.9 : cover) * s, box.h * (stacked ? 0.62 : 0.5), box.h * (stacked ? 0.22 : 0.42) * s);
    } else if (r.style === 'glitch') {
      const stacked = Boolean(el.querySelector('.lg-words.lg-stack'));
      fitGroup(r, el.querySelector('.lg-words'), box.w * 0.9 * s, box.h * (stacked ? 0.6 : 0.34), box.h * (stacked ? 0.26 : 0.4) * s, '.lg-w');
    } else if (r.style === 'collage') {
      const stacked = Boolean(el.querySelectorAll('.lk-row').length > 1);
      fitGroup(r, el.querySelector('.lk-rows'), box.w * 0.86 * s, box.h * (stacked ? 0.72 : 0.55), box.h * (stacked ? 0.28 : 0.34) * s, '.lk-letter');
    } else if (r.style === 'synthwave') {
      const stacked = Boolean(el.querySelector('.ly-rows.ly-stack'));
      fitGroup(r, el.querySelector('.ly-rows'), box.w * 0.9 * s, box.h * (stacked ? 0.62 : 0.42), box.h * (stacked ? 0.28 : 0.42) * s, '.ly-w');
    } else if (r.style === 'comic') {
      const stacked = Boolean(el.querySelector('.lcm-frame.lcm-stack'));
      fitGroup(r, el.querySelector('.lcm-words'), box.w * (stacked ? 0.8 : 0.82) * s, box.h * (stacked ? 0.62 : 0.42), box.h * (stacked ? 0.28 : 0.46) * s, '.lcm-w');
    } else if (r.style === 'cards') {
      const stacked = el.classList.contains('lcd-stack') || el.classList.contains('lcd-portrait');
      fitGroup(r, el.querySelector('.lcd-words'), box.w * (stacked ? 0.86 : 0.42) * s, box.h * (stacked ? 0.34 : 0.56), box.h * (stacked ? 0.2 : 0.36) * s, '.lcd-w');
    } else if (r.style === 'revolt') {
      const stacked = el.classList.contains('lr-stack');
      fitGroup(r, el.querySelector('.lr-words'), box.w * 0.84 * s, box.h * (stacked ? 0.58 : 0.44), box.h * (stacked ? 0.28 : 0.44) * s, '.lr-w');
    } else if (r.style === 'story') {
      const stacked = el.classList.contains('ls2-stack');
      fitGroup(r, el.querySelector('.ls2-words'), box.w * (stacked ? 0.86 : 0.45) * s, box.h * (stacked ? 0.3 : 0.5), box.h * (stacked ? 0.18 : 0.34) * s, '.ls2-w');
    } else if (r.style === 'diary') {
      const stacked = el.classList.contains('ldy-stack');
      fitGroup(r, el.querySelector('.ldy-words'), box.w * (stacked ? 0.86 : 0.58) * s, box.h * (stacked ? 0.4 : 0.5), box.h * (stacked ? 0.24 : 0.34) * s, '.ldy-w');
    } else if (r.style === 'news') {
      const stacked = el.classList.contains('lnw-stack');
      fitGroup(r, el.querySelector('.lnw-headline'), box.w * 0.9 * s, box.h * (stacked ? 0.55 : 0.3), box.h * (stacked ? 0.17 : 0.26) * s, '.lnw-w');
    } else if (r.style === 'terminal') {
      const stacked = el.classList.contains('ltm-stack');
      fitGroup(r, el.querySelector('.ltm-words'), box.w * 0.86 * s, box.h * (stacked ? 0.52 : 0.3), box.h * (stacked ? 0.18 : 0.26) * s, '.ltm-w');
    } else if (r.style === 'tunnel') {
      const stacked = el.classList.contains('ltn-stack');
      fitGroup(r, el.querySelector('.ltn-words'), box.w * (stacked ? 0.86 : 0.8) * s, box.h * (stacked ? 0.62 : 0.4), box.h * (stacked ? 0.2 : 0.34) * s, '.ltn-w');
    } else if (r.style === 'chat') {
      // The whole thread scales together; bubbles never wrap (short groups).
      fitGroup(r, el.querySelector('.lch-thread'), box.w * (box.portrait ? 0.92 : 0.86) * s, box.h * (box.portrait ? 0.66 : 0.68), box.h * (box.portrait ? 0.06 : 0.085) * s, '.lch-bubble, .lch-meta');
    } else if (r.style === 'snowglobe') {
      // Words float in front of the glass and may reach a little past its rim.
      const stacked = el.classList.contains('lsg-stack');
      const d = snowglobeSize(box);
      fitGroup(r, el.querySelector('.lsg-words'), Math.min(box.w * 0.86, d * 1.12) * s, d * (stacked ? 0.66 : 0.4), d * (stacked ? 0.21 : 0.28) * s, '.lsg-w');
    } else if (r.style === 'aurora') {
      const stacked = el.classList.contains('lau-stack');
      fitGroup(r, el.querySelector('.lau-words'), box.w * 0.84 * s, box.h * (stacked ? 0.66 : 0.4), box.h * (stacked ? 0.2 : 0.34) * s, '.lau-w');
    } else if (r.style === 'concert') {
      const stacked = el.classList.contains('lcn-stack');
      fitGroup(r, el.querySelector('.lcn-words'), box.w * 0.86 * s, box.h * (stacked ? 0.5 : 0.36), box.h * (stacked ? 0.2 : 0.32) * s, '.lcn-w');
    } else if (r.style === 'swiss') {
      const stacked = el.classList.contains('lsw-stack');
      fitGroup(r, el.querySelector('.lsw-words'), box.w * (box.portrait ? 0.84 : 0.78) * s, box.h * (stacked ? 0.72 : 0.42), box.h * (stacked ? 0.27 : 0.42) * s, '.lsw-w');
    } else if (r.style === 'inferno') {
      const stacked = el.classList.contains('lfi-stack');
      fitGroup(r, el.querySelector('.lfi-words'), box.w * (box.portrait ? 0.88 : 0.8) * s, box.h * (stacked ? 0.64 : 0.42), box.h * (stacked ? 0.29 : 0.42) * s, '.lfi-w');
    } else if (r.style === 'warp') {
      const stacked = el.classList.contains('lwp-stack');
      fitGroup(r, el.querySelector('.lwp-words'), box.w * 0.84 * s, box.h * (stacked ? 0.64 : 0.4), box.h * (stacked ? 0.24 : 0.4) * s, '.lwp-w');
    } else if (r.style === 'vinyl') {
      const stacked = el.classList.contains('lvn-stack');
      fitGroup(r, el.querySelector('.lvn-words'), box.w * (box.portrait ? 0.82 : 0.5) * s, box.h * (stacked ? (box.portrait ? 0.38 : 0.5) : 0.34), box.h * (stacked ? 0.16 : 0.26) * s, '.lvn-w');
    } else if (r.style === 'confetti') {
      const stacked = el.classList.contains('lcf-stack');
      fitGroup(r, el.querySelector('.lcf-words'), box.w * 0.86 * s, box.h * (stacked ? 0.6 : 0.4), box.h * (stacked ? 0.24 : 0.38) * s, '.lcf-w');
    } else if (r.style === 'film') {
      const stacked = el.classList.contains('lfm-stack');
      fitGroup(r, el.querySelector('.lfm-words'), box.w * (box.portrait ? 0.8 : 0.56) * s, box.h * (stacked ? 0.4 : 0.3), box.h * (stacked ? 0.22 : 0.34) * s, '.lfm-w');
    } else if (r.style === 'tape') {
      const stacked = el.classList.contains('lta-stack');
      fitGroup(r, el.querySelector('.lta-words'), box.w * (box.portrait ? 0.8 : 0.58) * s, box.h * (stacked ? 0.36 : 0.3), box.h * (stacked ? 0.22 : 0.3) * s, '.lta-w');
    } else if (r.style === 'polaroid') {
      const stacked = el.classList.contains('lpo-stack');
      fitGroup(r, el.querySelector('.lpo-words'), box.w * (box.portrait ? 0.74 : 0.46) * s, box.h * (stacked ? 0.28 : 0.22), box.h * (stacked ? 0.18 : 0.2) * s, '.lpo-w');
    } else if (r.style === 'vhs') {
      const stacked = el.classList.contains('lvh-stack');
      fitGroup(r, el.querySelector('.lvh-words'), box.w * 0.8 * s, box.h * (stacked ? 0.56 : 0.4), box.h * (stacked ? 0.2 : 0.36) * s, '.lvh-w');
    } else if (r.style === 'reels') {
      const stacked = el.classList.contains('lrl-stack');
      const wide = box.portrait ? 0.78 : 0.52;
      fitGroup(r, el.querySelector('.lrl-words'), box.w * wide * s, box.h * (stacked ? 0.4 : 0.24), box.h * (stacked ? 0.135 : 0.17) * s, '.lrl-w');
    } else if (r.style === 'phone') {
      const size = sizePhone(r) || phoneSize(box);
      const stacked = el.classList.contains('lph-stack') || Boolean(el.querySelectorAll('.lph-word-row').length > 1);
      if (size) {
        fitGroup(r, el.querySelector('.lph-words'), size.w * 0.72 * s, size.h * (stacked ? 0.24 : 0.16), size.h * (stacked ? 0.085 : 0.11) * s, '.lph-w');
      }
    } else if (r.style === 'drive') {
      const stacked = el.classList.contains('ldr-stack');
      fitGroup(r, el.querySelector('.ldr-words'), box.w * (box.portrait ? 0.78 : 0.62) * s, box.h * (stacked ? 0.32 : 0.22), box.h * (stacked ? 0.11 : 0.15) * s, '.ldr-w');
    } else if (r.style === 'arcade') {
      const stacked = el.classList.contains('lar-stack');
      fitGroup(r, el.querySelector('.lar-words'), box.w * 0.78 * s, box.h * (stacked ? 0.46 : 0.26), box.h * (stacked ? 0.16 : 0.22) * s, '.lar-w');
    } else if (r.style === 'aquarium') {
      const stacked = el.classList.contains('laq-stack');
      fitGroup(r, el.querySelector('.laq-words'), box.w * 0.82 * s, box.h * (stacked ? 0.46 : 0.28), box.h * (stacked ? 0.15 : 0.2) * s, '.laq-w');
    }
  }

  function refit(r) {
    if (!r || r !== run || !r.stage.isConnected) return;
    if (r.style === 'lyricvideo') {
      fitStacked(r);
      return;
    }
    // A resize/rotation changes side-by-side versus stacked layouts: rebuild
    // the current frame instead of only scaling the old one.
    const box = stageSize(r);
    if (box && r.portrait !== null && box.portrait !== r.portrait) {
      showChunk(r, r.chunkIndex);
      return;
    }
    const frames = r.stage.querySelectorAll('.ls-frames > :not(.lc-out)');
    frames.forEach((el) => fitFrame(r, el));
  }

  // For the smoke test: what is on stage right now.
  function snapshot() {
    if (!run) return null;
    const stage = run.stage;
    return {
      style: run.style,
      chunks: run.chunks.length,
      chunk: run.chunkIndex,
      words: stage.querySelectorAll('.ls-w, .lv-word').length,
      frames: stage.querySelectorAll('.ls-frames > :not(.lc-out)').length,
      cast: stage.querySelectorAll('.ls-cast-char').length,
      photos: stage.querySelectorAll('.ls-photos img').length,
      photoSlot: stage.querySelectorAll('.ldy-photo img, .lnw-photo-img').length,
      font: (() => {
        const word = stage.querySelector('.ls-w, .lv-word');
        return word ? parseFloat(getComputedStyle(word).fontSize) || 0 : 0;
      })(),
      watching: run.watching,
      perf: frameStats(),
    };
  }

  // E1 (2.6.3): measured frame rate of the running stage over the last 5 s.
  // Ring buffer (≤180 frames) resets whenever render() builds a new style, so
  // every entry describes the style that is on stage right now. (Not named
  // `perf`: that is already the performance-profile helper above.)
  function frameStats() {
    if (!run) return { style: '', fps: 0, p95: 0, frames: 0, at: Date.now() };
    const last = run.stamps.length ? run.stamps[run.stamps.length - 1] : 0;
    const recent = last ? run.stamps.filter((stamp) => last - stamp <= 5000) : [];
    const intervals = [];
    for (let i = 1; i < recent.length; i += 1) intervals.push(recent[i] - recent[i - 1]);
    intervals.sort((a, b) => a - b);
    const span = recent.length > 1 ? last - recent[0] : 0;
    const fps = span > 0 ? ((recent.length - 1) * 1000) / span : 0;
    const p95 = intervals.length
      ? intervals[Math.min(intervals.length - 1, Math.ceil(intervals.length * 0.95) - 1)]
      : 0;
    return {
      style: run.style,
      fps: Math.round(fps * 10) / 10,
      p95: Math.round(p95 * 100) / 100,
      frames: recent.length,
      at: Date.now(),
    };
  }

  return {
    render,
    stop,
    setScene,
    snapshot,
    perf: frameStats,
    setMeasuring: (on) => {
      measuring = Boolean(on);
    },
    setSuspended: (on) => {
      suspended = Boolean(on);
      return suspended;
    },
    refit: () => refit(run),
    STYLES: (window.CMLyricVideo && window.CMLyricVideo.STYLES) || ['lyricvideo', 'poster', 'brush', 'cinema'],
  };
})();
