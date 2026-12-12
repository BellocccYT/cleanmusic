'use strict';

(() => {
  const $ = (selector) => document.querySelector(selector);
  // The language arrives with the first state (main process mirrors it).
  const TEXT = {
    de: {
      title: 'CleanMusic Mini-Player',
      nothing: 'Nichts ausgewählt',
      backToMain: 'Zurück zum Hauptfenster',
      close: 'Schließen',
      previous: 'Zurück',
      playPause: 'Wiedergabe',
      next: 'Weiter',
      position: 'Position',
      volume: 'Lautstärke',
      alwaysOnTop: 'Immer im Vordergrund',
      lyrics: 'Songtext',
    },
    en: {
      title: 'CleanMusic mini player',
      nothing: 'Nothing selected',
      backToMain: 'Back to the main window',
      close: 'Close',
      previous: 'Previous',
      playPause: 'Playback',
      next: 'Next',
      position: 'Position',
      volume: 'Volume',
      alwaysOnTop: 'Always on top',
      lyrics: 'Lyrics',
    },
  };
  let lang = 'de';
  const t = (key) => TEXT[lang][key] || TEXT.de[key] || key;
  let appliedLang = '';
  function applyLanguage(value) {
    const next = value === 'en' ? 'en' : 'de';
    if (next === appliedLang) return;
    appliedLang = next;
    lang = next;
    document.documentElement.lang = next;
    document.title = t('title');
    const close = $('#close');
    close.title = t('backToMain');
    close.setAttribute('aria-label', t('close'));
    document.querySelector('[data-command="previous"]').title = t('previous');
    $('#play').title = t('playPause');
    document.querySelector('[data-command="next"]').title = t('next');
    $('#seek').setAttribute('aria-label', t('position'));
    $('#volume').setAttribute('aria-label', t('volume'));
    $('#topmost-label').textContent = t('alwaysOnTop');
    $('#lyrics').setAttribute('aria-label', t('lyrics'));
    if (!window.miniTrack) $('#title').textContent = t('nothing');
  }
  const format = (seconds) => {
    const value = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  };

  document.querySelectorAll('[data-command]').forEach((button) => {
    button.addEventListener('click', () => window.mini.command(button.dataset.command));
  });
  $('#close').addEventListener('click', () => window.mini.command('restore'));
  // The state broadcast arrives several times per second – no update may
  // overwrite the thumb while the user is dragging, and it must not snap back
  // before the app has applied the seek.
  let seekHeld = false;
  let seekTarget = null;
  let seekAt = 0;
  const seek = $('#seek');
  const paintRange = (input) => {
    const max = Number(input.max) || 0;
    const value = Number(input.value) || 0;
    input.style.setProperty('--fill', `${max ? Math.max(0, Math.min(1, value / max)) * 100 : 0}%`);
  };
  const releaseSeek = () => {
    seekHeld = false;
    seekTarget = null;
  };
  seek.addEventListener('pointerdown', () => {
    seekHeld = true;
  });
  seek.addEventListener('input', () => paintRange(seek));
  seek.addEventListener('change', (event) => {
    seekTarget = Number(event.target.value) || 0;
    seekAt = Date.now();
    seekHeld = true;
    window.mini.command('seek', seekTarget);
  });
  seek.addEventListener('pointerup', () => {
    // A click without a value change never fires `change`.
    if (seekTarget === null) releaseSeek();
  });
  seek.addEventListener('blur', releaseSeek);
  $('#volume').addEventListener('input', (event) => {
    paintRange(event.target);
    window.mini.command('volume', Number(event.target.value));
  });
  $('#topmost').addEventListener('change', (event) => window.mini.command('alwaysOnTop', event.target.checked));

  // The current lyric line and the next one. Long lines scroll once instead
  // of being cut off (no movement when the system asks for reduced motion).
  let shownLyric = '';
  let lastLyric = null;
  function renderLyrics(lyric) {
    lastLyric = lyric;
    const line = lyric && typeof lyric === 'object' && lyric.line ? String(lyric.line) : '';
    const next = lyric && typeof lyric === 'object' && lyric.next ? String(lyric.next) : '';
    const box = $('#lyrics');
    box.hidden = !line;
    if (!line) {
      shownLyric = '';
      $('#lyric-text').textContent = '';
      $('#lyric-next').textContent = '';
      return;
    }
    const row = $('#lyric-line');
    const text = $('#lyric-text');
    if (line !== shownLyric) {
      shownLyric = line;
      text.textContent = line;
      row.classList.remove('scroll');
      row.style.removeProperty('--marquee-shift');
      row.style.removeProperty('--marquee-dur');
      // Hidden mini windows report 0 – measure again when they become visible.
      if (row.clientWidth > 10) {
        const overflow = text.scrollWidth - row.clientWidth;
        if (overflow > 6) {
          row.style.setProperty('--marquee-shift', `-${Math.ceil(overflow + 18)}px`);
          row.style.setProperty('--marquee-dur', `${Math.max(6, Math.min(28, Math.round((overflow + 18) / 18)))}s`);
          row.classList.add('scroll');
        }
      }
    }
    $('#lyric-next').textContent = next;
  }
  const remeasureLyric = () => {
    if (!shownLyric) return;
    shownLyric = '';
    renderLyrics(lastLyric);
  };
  window.addEventListener('resize', remeasureLyric);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) remeasureLyric();
  });

  const SKINS = ['default', 'minimal', 'glass', 'cassette', 'radio', 'gold', 'holo', 'ember', 'galaxy'];

  window.mini.onState((state) => {
    applyLanguage(state.lang);
    // 2.12: the player skin extra from the main window.
    const skin = SKINS.includes(state.skin) ? state.skin : 'default';
    if (document.documentElement.dataset.skin !== skin) document.documentElement.dataset.skin = skin;
    const track = state.track;
    window.miniTrack = Boolean(track);
    $('#title').textContent = track ? track.title : t('nothing');
    $('#artist').textContent = track ? track.artist || 'CleanMusic' : 'CleanMusic';
    renderLyrics(state.lyric);
    const cover = $('#cover');
    const art = track && track.artwork ? track.artwork : '';
    if (cover.dataset.src !== art) {
      cover.dataset.src = art;
      cover.textContent = '';
      if (art) {
        const image = document.createElement('img');
        image.src = art;
        image.alt = '';
        cover.append(image);
      } else cover.textContent = '♪';
    }
    const backdrop = $('#bg-art');
    if (backdrop) {
      if (backdrop.dataset.src !== art) {
        backdrop.dataset.src = art;
        if (art) backdrop.src = art;
        else backdrop.removeAttribute('src');
      }
      backdrop.hidden = !art;
    }
    const play = $('#play');
    const playing = Boolean(state.playing);
    if (play.dataset.playing !== (playing ? '1' : '0')) play.dataset.playing = playing ? '1' : '0';
    play.title = t('playPause');
    const duration = Math.max(0, Number(state.duration) || 0);
    const position = Math.min(duration, Number(state.position) || 0);
    if (seekHeld && seekTarget !== null) {
      // Keep the user's target until the reported position is close to it (or
      // the seek clearly did not happen).
      if (Math.abs(position - seekTarget) < 1.5 || Date.now() - seekAt > 2500) releaseSeek();
    }
    $('#seek').max = String(duration);
    if (!seekHeld) $('#seek').value = String(position);
    $('#seek').disabled = !state.duration;
    // Thin gradient track instead of the browser default.
    $('#seek').style.setProperty('--fill', `${duration ? Math.max(0, Math.min(1, position / duration)) * 100 : 0}%`);
    $('#time').textContent = `${format(state.position)} / ${format(state.duration)}`;
    const volume = Math.max(0, Math.min(1.5, Number(state.volume) || 0));
    $('#volume').value = String(volume);
    $('#volume').style.setProperty('--fill', `${(volume / 1.5) * 100}%`);
    $('#topmost').checked = Boolean(state.alwaysOnTop);
  });
})();
