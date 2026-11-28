'use strict';

/* CleanMusic · Flow – prototype behaviour only (no app code). */
(() => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const GRADS = {
    g1: 'radial-gradient(120% 120% at 18% 8%, #7d93ff, #263556 58%, #121a29)',
    g2: 'radial-gradient(120% 120% at 82% 8%, #63e6c3, #1c4b4c 58%, #0e2023)',
    g3: 'radial-gradient(120% 120% at 30% 92%, #ff8fbe, #5c2545 58%, #22101b)',
    g4: 'radial-gradient(120% 120% at 70% 18%, #f2c078, #5b3d1d 58%, #221608)',
    g5: 'radial-gradient(120% 120% at 40% 20%, #b79cff, #3c2c67 58%, #171127)',
  };
  const SUN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.4M12 19.6V22M2 12h2.4M19.6 12H22M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M19.1 4.9l-1.7 1.7M6.6 17.4l-1.7 1.7"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>';
  const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z"/></svg>';
  const PAUSE = '<svg viewBox="0 0 24 24"><rect x="7" y="5" width="3.6" height="14" rx="1"/><rect x="13.4" y="5" width="3.6" height="14" rx="1"/></svg>';

  const SET = { title: 'Berlin After Hours', artist: 'Nils Hoffmann · Live-Set', art: 'DJ', g: 'g3', dur: 8048, pos: 3372, source: 'Live-Set' };

  const state = {
    view: 'start',
    playing: false,
    pos: 134,
    dur: 467,
    track: { title: 'Let It Happen', artist: 'Tame Impala · Currents', art: 'TI', g: 'g5', source: 'Vorschau' },
  };

  // ── helpers ────────────────────────────────────────────────
  function fmt(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  }
  function parseTime(text) {
    const parts = String(text || '').trim().split(':').map(Number);
    if (parts.some((n) => Number.isNaN(n))) return 0;
    return parts.reduce((sum, part) => sum * 60 + part, 0);
  }
  function fmtHuman(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return h ? `${h} Std. ${m} Min.` : `${m} Min.`;
  }
  function initials(text) {
    const words = String(text || '').replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '♪';
    return words.slice(0, 2).map((word) => word[0].toUpperCase()).join('');
  }
  function gradientFor(text) {
    let hash = 0;
    for (const char of String(text || '')) hash = (hash * 31 + char.codePointAt(0)) % 997;
    return ['g1', 'g2', 'g3', 'g4', 'g5'][hash % 5];
  }
  function toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ── player rendering ───────────────────────────────────────
  function updateProgress() {
    const pct = state.dur ? Math.min(100, (state.pos / state.dur) * 100) : 0;
    $('#pbar i').style.width = `${pct}%`;
    $('#nv-bar i').style.width = `${pct}%`;
    $('#p-cur').textContent = fmt(state.pos);
    $('#p-dur').textContent = state.dur ? fmt(state.dur) : '--:--';
    $('#nv-cur').textContent = fmt(state.pos);
    $('#nv-dur').textContent = state.dur ? fmt(state.dur) : '--:--';
    if (state.track.title === SET.title) {
      $('#hero-fill').style.width = `${pct}%`;
      $('#hero-heard').textContent = `${fmt(state.pos)} gehört`;
      $('#hero-left').textContent = `noch ${fmtHuman(Math.max(0, state.dur - state.pos))}`;
    }
  }

  function setPlaying(playing) {
    state.playing = Boolean(playing);
    $('#play').innerHTML = state.playing ? PAUSE : PLAY;
    $('#nv-play').innerHTML = state.playing ? PAUSE : PLAY;
    document.querySelector('.disc').classList.toggle('paused', !state.playing);
    if (state.track.title === SET.title) {
      $('#hero-play').innerHTML = state.playing ? `${PAUSE}Pause` : `${PLAY}Weiter bei ${fmt(state.pos)}`;
    } else {
      $('#hero-play').innerHTML = `${PLAY}Weiter bei 56:12`;
    }
    updateProgress();
  }

  function syncPlayer() {
    const t = state.track;
    $('#np-title').textContent = t.title;
    $('#np-artist').textContent = t.artist;
    const npArt = $('#np-art');
    npArt.textContent = t.art;
    npArt.style.background = GRADS[t.g] || GRADS.g5;
    $('#nv-title').textContent = t.title;
    $('#nv-artist').textContent = t.artist;
    const nvArt = $('#nv-art');
    nvArt.textContent = t.art;
    nvArt.style.background = GRADS[t.g] || GRADS.g5;
    const bg = $('#nv-bg');
    bg.className = `nv-bg ${t.g}`;
    bg.style.background = GRADS[t.g] || GRADS.g5;
    $('#nv-source').textContent = t.source || 'Vorschau';
    $('#nv-safe').hidden = t.source !== 'Stream-sicher';
    setPlaying(state.playing);
  }

  function markRow(el) {
    $$('.track.playing').forEach((row) => row.classList.remove('playing'));
    if (el && el.classList && el.classList.contains('track')) el.classList.add('playing');
  }

  function playItem(item) {
    state.track = {
      title: item.title,
      artist: item.artist,
      art: item.art || initials(item.artist || item.title),
      g: item.g || gradientFor(item.title),
      source: item.source || 'Vorschau',
    };
    state.dur = Number(item.dur) || 0;
    state.pos = Number(item.pos) || 0;
    state.playing = true;
    markRow(item.el);
    if (item.title !== SET.title) {
      $('#hero-fill').style.width = '42%';
      $('#hero-heard').textContent = '56:12 gehört';
      $('#hero-left').textContent = 'noch 1 Std. 18 Min.';
    }
    syncPlayer();
    toast(`Wiedergabe: ${item.title}`);
  }

  // click a card / row / tile
  document.addEventListener('click', (event) => {
    const mix = event.target.closest('.mix');
    if (mix) {
      const art = mix.querySelector('.mix-art');
      const g = [...art.classList].find((name) => name.startsWith('g')) || gradientFor(mix.textContent);
      playItem({
        title: mix.querySelector('.mix-body strong').textContent.trim(),
        artist: mix.querySelector('.mix-body small').textContent.trim(),
        g,
        dur: 0,
        source: 'Mix',
        el: mix,
      });
      return;
    }
    const track = event.target.closest('.track');
    if (track) {
      if (track.closest('[data-page="library"]')) {
        toast(`${track.querySelector('strong').textContent.trim()} öffnen`);
        return;
      }
      const tag = track.querySelector('.tag');
      playItem({
        title: track.querySelector('.t strong').textContent.trim(),
        artist: track.querySelector('.t small').textContent.trim(),
        g: gradientFor(track.querySelector('.t strong').textContent),
        dur: parseTime(track.querySelector('.dur').textContent),
        source: tag ? tag.textContent.trim() : 'Vorschau',
        el: track,
      });
      return;
    }
    const album = event.target.closest('.album');
    if (album) {
      const radio = Boolean(album.closest('[data-page="radio"]'));
      const art = album.querySelector('.album-art');
      const g = [...art.classList].find((name) => name.startsWith('g')) || gradientFor(album.textContent);
      playItem({
        title: album.querySelector('strong').textContent.trim(),
        artist: album.querySelector('small').textContent.trim(),
        g,
        dur: radio ? 0 : 210,
        source: radio ? 'Live' : 'Vorschau',
        el: album,
      });
    }
  });

  // ── transport ──────────────────────────────────────────────
  $('#play').addEventListener('click', () => setPlaying(!state.playing));
  $('#nv-play').addEventListener('click', () => setPlaying(!state.playing));

  $('#hero-play').addEventListener('click', () => {
    if (state.track.title === SET.title) {
      setPlaying(!state.playing);
      toast(state.playing ? `Weiter bei ${fmt(state.pos)}` : 'Pausiert');
      return;
    }
    playItem({ ...SET, el: null });
  });
  document.querySelector('.hero-actions .btn-quiet').addEventListener('click', () => {
    if (state.track.title === SET.title) {
      state.pos = 0;
      updateProgress();
      toast('Von vorn');
      return;
    }
    toast('Von vorn');
  });

  $('#like').addEventListener('click', () => {
    const on = $('#like').classList.toggle('on');
    toast(on ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt');
  });

  // progress ticks while "playing"
  setInterval(() => {
    if (!state.playing || !state.dur) return;
    state.pos = Math.min(state.dur, state.pos + 1);
    if (state.pos >= state.dur) setPlaying(false);
    updateProgress();
  }, 1000);

  function wireSeek(selector) {
    $(selector).addEventListener('click', (event) => {
      if (!state.dur) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = (event.clientX - rect.left) / rect.width;
      state.pos = Math.max(0, Math.min(state.dur, ratio * state.dur));
      updateProgress();
    });
  }
  wireSeek('#pbar');
  wireSeek('#nv-bar');

  $('#vol').addEventListener('input', (event) => {
    $('.vol-range').setAttribute('aria-valuenow', event.target.value);
  });

  // ── player panel (queue / lyrics) ─────────────────────────
  const panel = $('#panel');
  function openPanel(tab) {
    if (!nowview.hidden) closeNow();
    panel.hidden = false;
    document.body.classList.add('panel-open');
    selectPanelTab(tab || 'queue');
  }
  function closePanel() {
    panel.hidden = true;
    document.body.classList.remove('panel-open');
  }
  function selectPanelTab(name) {
    $$('#panel .tabs button').forEach((btn) => btn.classList.toggle('on', btn.dataset.tab === name));
    $$('#panel [data-tab-page]').forEach((page) => { page.hidden = page.dataset.tabPage !== name; });
  }
  $$('#panel .tabs button').forEach((btn) => btn.addEventListener('click', () => selectPanelTab(btn.dataset.tab)));
  $('#open-queue').addEventListener('click', () => {
    if (!panel.hidden) closePanel();
    else openPanel('queue');
  });
  $('#close-panel').addEventListener('click', closePanel);

  // ── large now playing ─────────────────────────────────────
  const nowview = $('#nowview');
  function openNow() {
    closePanel();
    syncPlayer();
    nowview.hidden = false;
    document.body.classList.add('now-open');
  }
  function closeNow() {
    nowview.hidden = true;
    document.body.classList.remove('now-open');
  }
  $('#expand').addEventListener('click', openNow);
  $('#np').addEventListener('click', (event) => {
    if (event.target.closest('#like')) return;
    openNow();
  });
  $('#nv-close').addEventListener('click', closeNow);
  $$('#nv-tabs button').forEach((btn) => btn.addEventListener('click', () => {
    $$('#nv-tabs button').forEach((other) => other.classList.toggle('on', other === btn));
    $$('#nowview [data-nvpage]').forEach((page) => { page.hidden = page.dataset.nvpage !== btn.dataset.nvtab; });
  }));

  // ── pages ─────────────────────────────────────────────────
  function showPage(name) {
    state.view = name;
    $$('.nav button').forEach((btn) => btn.classList.toggle('on', btn.dataset.page === name));
    $$('.mobile-nav button').forEach((btn) => btn.classList.toggle('on', btn.dataset.page === name));
    $$('.side-nav button').forEach((btn) => btn.classList.toggle('on', btn.dataset.page === name));
    $$('.page').forEach((page) => { page.hidden = page.dataset.page !== name; });
    const title = { start: 'Start', discover: 'Entdecken', library: 'Bibliothek', radio: 'Radio' }[name] || 'Start';
    $('#top-title').textContent = title;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $$('.nav button, .mobile-nav button, .side-nav button').forEach((btn) =>
    btn.addEventListener('click', () => showPage(btn.dataset.page))
  );

  // chips filter the cards below them
  const TAGS = {
    'Die With A Smile': ['charts'],
    'Birds of a Feather': ['charts'],
    'Self Aware': ['neu', 'freunde'],
    "Choosin' Texas": ['charts'],
    Starboy: ['charts'],
    'Fluffing a Duck': ['frei'],
    'Get Lucky': ['charts'],
    Nightcall: ['neu', 'freunde'],
    '1LIVE': ['pop'],
    'Sunshine Live': ['electronic'],
    'Radio Bob': ['rock'],
    'Jazz Radio': ['jazz'],
    Chillhop: ['chill'],
    Deutschlandfunk: ['pop'],
  };
  const CHIP_TAG = {
    Alles: 'all', Charts: 'charts', Neu: 'neu', Freunde: 'freunde', 'Freie Musik': 'frei',
    Beliebt: 'all', Pop: 'pop', Rock: 'rock', Electronic: 'electronic', Jazz: 'jazz', Chill: 'chill',
  };
  $$('.chips').forEach((group) => {
    const buttons = Array.from(group.querySelectorAll('button'));
    buttons.forEach((btn) => btn.addEventListener('click', () => {
      buttons.forEach((other) => other.classList.toggle('on', other === btn));
      const tag = CHIP_TAG[btn.textContent.trim()] || 'all';
      const scope = group.closest('.page');
      scope.querySelectorAll('.album').forEach((card) => {
        const title = card.querySelector('strong').textContent.trim();
        const tags = TAGS[title] || [];
        card.hidden = !(tag === 'all' || tags.includes(tag));
      });
    }));
  });

  // ── search ─────────────────────────────────────────────────
  const overlay = $('#overlay');
  const input = $('#q');
  const results = $('#results');
  const items = [
    { group: 'Titel', art: 'OM', title: 'One More Time', sub: 'Daft Punk · Discovery', hint: 'Vorschau', dur: 320, g: 'g1' },
    { group: 'Titel', art: 'GL', title: 'Get Lucky', sub: 'Daft Punk, Pharrell Williams', hint: 'Vorschau', dur: 369, g: 'g4' },
    { group: 'Titel', art: 'SB', title: 'Starboy', sub: 'The Weeknd, Daft Punk', hint: 'Vorschau', dur: 230, g: 'g5' },
    { group: 'Titel', art: 'KM', title: 'Fluffing a Duck', sub: 'Kevin MacLeod · CC BY 4.0', hint: 'Stream-sicher', dur: 67, g: 'g2', source: 'Stream-sicher' },
    { group: 'Bibliothek', art: 'PL', title: 'Fokus & Arbeit', sub: 'Playlist · 32 Titel', hint: 'Öffnen' },
    { group: 'Bibliothek', art: 'FA', title: 'Daft Punk', sub: 'Artist · 18 Favoriten', hint: 'Künstler' },
    { group: 'Aktionen', art: '⏱', title: 'Schlaf-Timer: 30 Minuten', sub: 'Sanft ausblenden, dann pausieren', hint: 'Befehl' },
    { group: 'Aktionen', art: '☰', title: 'Warteschlange anzeigen', sub: 'Als Nächstes und Songwünsche', hint: 'Befehl' },
  ];
  let shown = [];
  let selected = 0;
  function render(query = '') {
    const needle = query.trim().toLowerCase();
    shown = items.filter((item) => !needle || `${item.title} ${item.sub} ${item.group}`.toLowerCase().includes(needle));
    selected = 0;
    if (!shown.length) {
      results.innerHTML = '<div class="group">Nichts gefunden</div>';
      return;
    }
    let group = '';
    results.innerHTML = shown.map((item, index) => {
      const head = item.group !== group ? `<div class="group">${item.group}</div>` : '';
      group = item.group;
      return `${head}<button class="hit${index === 0 ? ' sel' : ''}" data-hit="${index}">
        <span class="art">${item.art}</span>
        <span class="t"><strong>${item.title}</strong><small>${item.sub}</small></span>
        <span class="hint">${item.hint}</span>
      </button>`;
    }).join('');
    $$('[data-hit]').forEach((btn) => btn.addEventListener('click', () => choose(Number(btn.dataset.hit))));
  }
  function choose(index) {
    const item = shown[index];
    if (!item) return;
    closeSearch();
    if (item.group === 'Titel') {
      playItem({ ...item, artist: item.sub, el: null });
      return;
    }
    if (item.title.startsWith('Warteschlange')) {
      openPanel('queue');
      return;
    }
    if (item.title.startsWith('Schlaf-Timer')) {
      toast('Schlaf-Timer: 30 Minuten · sanftes Ausblenden');
      return;
    }
    toast(`Prototyp: ${item.title}`);
  }
  function openSearch() {
    overlay.hidden = false;
    input.value = '';
    render('');
    setTimeout(() => input.focus(), 20);
  }
  function closeSearch() {
    overlay.hidden = true;
  }
  $('#open-search').addEventListener('click', openSearch);
  input.addEventListener('input', () => render(input.value));
  overlay.addEventListener('click', (event) => { if (event.target === overlay) closeSearch(); });
  function moveSelection(delta) {
    if (!shown.length) return;
    selected = (selected + delta + shown.length) % shown.length;
    $$('.hit').forEach((btn) => btn.classList.toggle('sel', Number(btn.dataset.hit) === selected));
    const active = $(`.hit[data-hit="${selected}"]`);
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  // ── navigation choice ──────────────────────────────────────
  const NAV_KEY = 'cmflow.nav';
  function setNav(mode, options = {}) {
    const next = mode === 'side' ? 'side' : 'top';
    document.documentElement.dataset.nav = next;
    $$('[data-nav-mode]').forEach((btn) => btn.classList.toggle('on', btn.dataset.navMode === next));
    if (options.save !== false) {
      try { localStorage.setItem(NAV_KEY, next); } catch { /* private mode */ }
    }
  }
  $('#nav-switch').addEventListener('click', () => {
    const next = document.documentElement.dataset.nav === 'side' ? 'top' : 'side';
    setNav(next);
    toast(next === 'side' ? 'Seiten-Navigation' : 'Top-Navigation');
  });

  // ── update notice with Ko-fi + navigation choice ───────────
  const NOTICE_KEY = 'cmflow.notice.v1';
  const notice = $('#notice');
  function markNoticeSeen() {
    document.querySelector('.notice-bell').classList.remove('unseen');
    try { localStorage.setItem(NOTICE_KEY, '1'); } catch { /* private mode */ }
  }
  function showNotice() {
    notice.hidden = false;
    document.body.classList.add('notice-open');
    markNoticeSeen();
  }
  function hideNotice() {
    notice.hidden = true;
    document.body.classList.remove('notice-open');
  }
  $('#open-notice').addEventListener('click', showNotice);
  $('#notice-close').addEventListener('click', hideNotice);
  $('#notice-ok').addEventListener('click', hideNotice);
  $('#notice-later').addEventListener('click', hideNotice);
  $$('[data-nav-mode]').forEach((btn) => btn.addEventListener('click', () => {
    setNav(btn.dataset.navMode);
    $('#nav-hint').textContent =
      btn.dataset.navMode === 'side'
        ? 'Seitliche Navigation aktiv – schließen zeigt sie.'
        : 'Top-Navigation aktiv – ruhig und aufgeräumt.';
    toast(btn.dataset.navMode === 'side' ? 'Seiten-Navigation gewählt' : 'Top-Navigation gewählt');
  }));

  // ── theme / keys ───────────────────────────────────────────
  $('#theme').addEventListener('click', () => {
    const light = document.documentElement.dataset.theme === 'light';
    document.documentElement.dataset.theme = light ? 'dark' : 'light';
    $('#theme').innerHTML = light ? SUN : MOON;
    toast(light ? 'Dunkles Design' : 'Helles Design');
  });

  document.addEventListener('keydown', (event) => {
    if (!notice.hidden) {
      if (event.key === 'Escape') hideNotice();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      overlay.hidden ? openSearch() : closeSearch();
      return;
    }
    if (!overlay.hidden) {
      if (event.key === 'ArrowDown') { event.preventDefault(); moveSelection(1); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); moveSelection(-1); }
      else if (event.key === 'Enter') { event.preventDefault(); choose(selected); }
      else if (event.key === 'Escape') closeSearch();
      return;
    }
    if (event.key === 'Escape') {
      if (!nowview.hidden) closeNow();
      else closePanel();
      return;
    }
    if (event.code === 'Space' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
      event.preventDefault();
      setPlaying(!state.playing);
    }
  });

  window.addEventListener('scroll', () => $('#top').classList.toggle('scrolled', window.scrollY > 6));

  // ── boot ───────────────────────────────────────────────────
  syncPlayer();
  setPlaying(false);
  try {
    setNav(localStorage.getItem(NAV_KEY) || 'top', { save: false });
    if (localStorage.getItem(NOTICE_KEY) === '1') {
      document.querySelector('.notice-bell').classList.remove('unseen');
    } else {
      setTimeout(showNotice, 600);
    }
  } catch {
    setNav('top', { save: false });
  }
})();
