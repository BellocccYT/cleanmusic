'use strict';

/**
 * Cosmetic extras (2.12) – window.CMCosmetics.
 *
 * Pure data and helpers for the four new kinds of extras next to themes,
 * backgrounds, lyric effects and visualizer styles:
 *
 *   playerSkin  – look of the player bar and the mini player (html[data-skin])
 *   appIcon     – window/taskbar/tray icon (renderer/assets/app-icons/<id>.png)
 *   avatarFrame – ring around the own avatar (html[data-avatar-frame])
 *   cardDesign  – colours and decoration of the share images (review, wrapped)
 *
 * Which of them are locked lives in core/supporter.js (LOCKED, SEASONS,
 * GIFT_PACKS) – this file only knows names, palettes and valid ids.
 * Loaded before app.js; tested in test/cosmetics.test.js.
 */
(function () {
  const PLAYER_SKINS = [
    { id: 'default', label: 'Standard', labelEn: 'Default' },
    { id: 'minimal', label: 'Minimal', labelEn: 'Minimal' },
    { id: 'glass', label: 'Glas', labelEn: 'Glass' },
    { id: 'cassette', label: 'Kassette', labelEn: 'Cassette' },
    { id: 'radio', label: 'Retro-Radio', labelEn: 'Retro radio' },
    { id: 'gold', label: 'Gold', labelEn: 'Gold' },
    { id: 'holo', label: 'Holo', labelEn: 'Holo' },
    { id: 'ember', label: 'Glut', labelEn: 'Ember' },
    { id: 'galaxy', label: 'Galaxie', labelEn: 'Galaxy' },
  ];

  const APP_ICONS = [
    { id: 'default', label: 'Standard', labelEn: 'Default' },
    { id: 'dark', label: 'Dunkel', labelEn: 'Dark' },
    { id: 'neon', label: 'Neon', labelEn: 'Neon' },
    { id: 'pixel', label: 'Pixel', labelEn: 'Pixel' },
    { id: 'frost', label: 'Frost', labelEn: 'Frost' },
    { id: 'gold', label: 'Gold', labelEn: 'Gold' },
    { id: 'holo', label: 'Holo', labelEn: 'Holo' },
    { id: 'ember', label: 'Glut', labelEn: 'Ember' },
    { id: 'galaxy', label: 'Galaxie', labelEn: 'Galaxy' },
  ];

  const AVATAR_FRAMES = [
    { id: 'none', label: 'Kein Rahmen', labelEn: 'No frame' },
    { id: 'ring', label: 'Ring', labelEn: 'Ring' },
    { id: 'neon', label: 'Neon', labelEn: 'Neon' },
    { id: 'rainbow', label: 'Regenbogen', labelEn: 'Rainbow' },
    { id: 'frost', label: 'Frost', labelEn: 'Frost' },
    { id: 'gold', label: 'Gold', labelEn: 'Gold' },
    { id: 'diamond', label: 'Diamant', labelEn: 'Diamond' },
    { id: 'holo', label: 'Holo', labelEn: 'Holo' },
    { id: 'ember', label: 'Glut', labelEn: 'Ember' },
    { id: 'galaxy', label: 'Galaxie', labelEn: 'Galaxy' },
  ];

  const CARD_DESIGNS = [
    { id: 'theme', label: 'Wie das Theme', labelEn: 'Like the theme' },
    { id: 'neon', label: 'Neon', labelEn: 'Neon' },
    { id: 'paper', label: 'Papier', labelEn: 'Paper' },
    { id: 'frost', label: 'Frost', labelEn: 'Frost' },
    { id: 'gold', label: 'Gold', labelEn: 'Gold' },
    { id: 'holo', label: 'Holo', labelEn: 'Holo' },
    { id: 'ember', label: 'Glut', labelEn: 'Ember' },
    { id: 'galaxy', label: 'Galaxie', labelEn: 'Galaxy' },
  ];

  const LISTS = {
    playerSkin: PLAYER_SKINS,
    appIcon: APP_ICONS,
    avatarFrame: AVATAR_FRAMES,
    cardDesign: CARD_DESIGNS,
  };

  const DEFAULTS = { playerSkin: 'default', appIcon: 'default', avatarFrame: 'none', cardDesign: 'theme' };

  // Review image (renderer/app.js reviewImageDataUrl): the same slots the
  // theme gives it. `deco` picks one extra decoration.
  const CARD_PALETTES = {
    neon: {
      bg: '#0b0618', panel: '#1a1030', text: '#f7f2ff', muted: '#bfb0de',
      accent: '#ff4fb0', accentRgb: '255, 79, 176', accent2Rgb: '0, 229, 255', deco: 'neon',
    },
    paper: {
      bg: '#f4ecdc', panel: '#fffaf0', text: '#2a2118', muted: '#5f5040',
      accent: '#b23a0a', accentRgb: '178, 58, 10', accent2Rgb: '21, 128, 61', deco: 'paper',
    },
    frost: {
      bg: '#0a1a2e', panel: '#12304d', text: '#eef8ff', muted: '#a9cbe6',
      accent: '#8fdcff', accentRgb: '143, 220, 255', accent2Rgb: '210, 238, 255', deco: 'snow',
    },
    gold: {
      bg: '#14100a', panel: '#261d10', text: '#fff6e0', muted: '#d6c290',
      accent: '#f5c451', accentRgb: '245, 196, 81', accent2Rgb: '255, 226, 140', deco: 'gold',
    },
    holo: {
      bg: '#0d0b1a', panel: '#1a1630', text: '#f6f2ff', muted: '#b9b0dd',
      accent: '#ff7ae0', accentRgb: '255, 122, 224', accent2Rgb: '122, 242, 255', deco: 'holo',
    },
    ember: {
      bg: '#120805', panel: '#22120a', text: '#fff1e6', muted: '#d6ab90',
      accent: '#ff7a2b', accentRgb: '255, 122, 43', accent2Rgb: '255, 209, 102', deco: 'ember',
    },
    galaxy: {
      bg: '#060722', panel: '#12163f', text: '#f0f2ff', muted: '#a9b0e0',
      accent: '#9b7bff', accentRgb: '155, 123, 255', accent2Rgb: '90, 209, 255', deco: 'galaxy',
    },
  };

  // Wrapped share card (renderer/wrapped-story.js shareImage): its own slots.
  const WRAPPED_PALETTES = {
    neon: { bg1: '#14052e', bg2: '#03141f', shape: '#ff4fb0', accent: '#00e5ff', ink: '#ffffff', deco: 'neon' },
    paper: { bg1: '#f7efdf', bg2: '#e9d6b2', shape: '#e7a170', accent: '#a8350a', ink: '#2a2118', deco: 'paper' },
    frost: { bg1: '#0b2340', bg2: '#1b5684', shape: '#bfe9ff', accent: '#8fdcff', ink: '#ffffff', deco: 'snow' },
    gold: { bg1: '#1a1208', bg2: '#3a2a0f', shape: '#f5c451', accent: '#ffd877', ink: '#fff6e0', deco: 'gold' },
    holo: { bg1: '#1a0f33', bg2: '#08243a', shape: '#ff7ae0', accent: '#7af2ff', ink: '#ffffff', deco: 'holo' },
    ember: { bg1: '#1f0904', bg2: '#4a1607', shape: '#ff7a2b', accent: '#ffd166', ink: '#ffffff', deco: 'ember' },
    galaxy: { bg1: '#070826', bg2: '#1d1452', shape: '#9b7bff', accent: '#5ad1ff', ink: '#ffffff', deco: 'galaxy' },
  };

  function list(kind) {
    return LISTS[kind] || [];
  }

  function known(kind, id) {
    return list(kind).some((entry) => entry.id === String(id));
  }

  // A valid id for this kind (unknown or broken values → the default).
  function clean(kind, id) {
    return known(kind, id) ? String(id) : DEFAULTS[kind] || '';
  }

  function find(kind, id) {
    return list(kind).find((entry) => entry.id === String(id)) || null;
  }

  function label(kind, id, lang) {
    const entry = find(kind, id);
    if (!entry) return String(id || '');
    return lang === 'en' && entry.labelEn ? entry.labelEn : entry.label;
  }

  // null = "use the theme colours".
  function cardPalette(id) {
    return CARD_PALETTES[id] || null;
  }

  function wrappedPalette(id) {
    return WRAPPED_PALETTES[id] || null;
  }

  // Decoration of a share image on a 2D canvas context. Deterministic (the
  // snow uses a fixed seed), drawn behind the text.
  // Small deterministic random source for the decorations.
  function seeded(start) {
    let seed = start;
    return () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  }

  function drawDeco(ctx, deco, width, height, colors) {
    if (!ctx || !deco) return;
    const accent = (colors && colors.accent) || '#ffffff';
    const accent2 = (colors && colors.accent2) || accent;
    ctx.save();
    if (deco === 'neon') {
      ctx.lineWidth = 6;
      ctx.shadowBlur = 30;
      [[accent, 0.16], [accent2, 0.86]].forEach(([color, at]) => {
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.moveTo(-20, height * at + 160);
        ctx.lineTo(width + 20, height * at - 160);
        ctx.stroke();
      });
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 4;
      ctx.strokeStyle = accent;
      ctx.shadowColor = accent;
      ctx.strokeRect(26, 26, width - 52, height - 52);
    } else if (deco === 'paper') {
      ctx.globalAlpha = 0.14;
      ctx.strokeStyle = accent2;
      ctx.lineWidth = 2;
      for (let y = 180; y < height; y += 56) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.moveTo(52, 0);
      ctx.lineTo(52, height);
      ctx.stroke();
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#efd28c';
      ctx.translate(width - 230, 34);
      ctx.rotate(0.16);
      ctx.fillRect(0, 0, 200, 48);
    } else if (deco === 'snow') {
      const rand = seeded(7);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 150; i += 1) {
        const radius = 1.5 + rand() * 4.5;
        ctx.globalAlpha = 0.15 + rand() * 0.45;
        ctx.beginPath();
        ctx.arc(rand() * width, rand() * height, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (deco === 'gold') {
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 6;
      ctx.strokeRect(28, 28, width - 56, height - 56);
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2;
      ctx.strokeRect(46, 46, width - 92, height - 92);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = accent;
      [[28, 28], [width - 28, 28], [28, height - 28], [width - 28, height - 28]].forEach(([x, y]) => {
        ctx.beginPath();
        ctx.moveTo(x, y - 16);
        ctx.lineTo(x + 16, y);
        ctx.lineTo(x, y + 16);
        ctx.lineTo(x - 16, y);
        ctx.closePath();
        ctx.fill();
      });
    } else if (deco === 'holo') {
      // Soft iridescent bands across the card plus a thin shimmering frame.
      const bands = ['#ff7ae0', '#7af2ff', '#ffe98c', '#9b7bff'];
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = height * 0.06;
      bands.forEach((color, index) => {
        ctx.strokeStyle = color;
        ctx.beginPath();
        const y = height * (0.12 + index * 0.24);
        ctx.moveTo(-40, y + 220);
        ctx.lineTo(width + 40, y - 220);
        ctx.stroke();
      });
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 5;
      bands.forEach((color, index) => {
        ctx.strokeStyle = color;
        const side = index % 2 ? width - 30 : 30;
        ctx.beginPath();
        ctx.moveTo(side, 30 + index * (height / 4));
        ctx.lineTo(side, 30 + (index + 1) * (height / 4) - 60);
        ctx.stroke();
      });
    } else if (deco === 'ember') {
      // Glowing embers rising from the bottom edge.
      const rand = seeded(11);
      const glow = ctx.createLinearGradient ? ctx.createLinearGradient(0, height, 0, height * 0.55) : null;
      if (glow && glow.addColorStop) {
        glow.addColorStop(0, 'rgba(255, 106, 43, 0.38)');
        glow.addColorStop(1, 'rgba(255, 106, 43, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, height * 0.55, width, height * 0.45);
      }
      ctx.shadowBlur = 12;
      for (let i = 0; i < 90; i += 1) {
        const y = height - Math.pow(rand(), 1.8) * height * 0.85;
        const color = rand() > 0.5 ? accent : accent2;
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.globalAlpha = 0.25 + rand() * 0.6;
        ctx.beginPath();
        ctx.arc(rand() * width, y, 1.5 + rand() * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (deco === 'galaxy') {
      // A faint nebula, many small stars and a few bright ones with a cross.
      const rand = seeded(23);
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.ellipse
        ? ctx.ellipse(width * 0.7, height * 0.28, width * 0.42, height * 0.12, -0.5, 0, Math.PI * 2)
        : ctx.arc(width * 0.7, height * 0.28, width * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accent2;
      ctx.beginPath();
      ctx.ellipse
        ? ctx.ellipse(width * 0.25, height * 0.78, width * 0.38, height * 0.1, 0.4, 0, Math.PI * 2)
        : ctx.arc(width * 0.25, height * 0.78, width * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 220; i += 1) {
        ctx.globalAlpha = 0.2 + rand() * 0.6;
        ctx.beginPath();
        ctx.arc(rand() * width, rand() * height, 0.8 + rand() * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i += 1) {
        const x = rand() * width;
        const y = rand() * height;
        const size = 10 + rand() * 14;
        ctx.beginPath();
        ctx.moveTo(x - size, y);
        ctx.lineTo(x + size, y);
        ctx.moveTo(x, y - size);
        ctx.lineTo(x, y + size);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // WCAG contrast ratio of two #rrggbb colours (for the tests).
  function luminance(hex) {
    const value = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(value)) return 0;
    const [r, g, b] = [0, 2, 4].map((i) => {
      const c = parseInt(value.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a, b) {
    const one = luminance(a);
    const two = luminance(b);
    return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
  }

  window.CMCosmetics = {
    PLAYER_SKINS,
    APP_ICONS,
    AVATAR_FRAMES,
    CARD_DESIGNS,
    LISTS,
    DEFAULTS,
    CARD_PALETTES,
    WRAPPED_PALETTES,
    list,
    known,
    clean,
    find,
    label,
    cardPalette,
    wrappedPalette,
    drawDeco,
    contrast,
  };
})();
