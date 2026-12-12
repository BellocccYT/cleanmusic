/* CleanMusic – readable colours (2.15).
 *
 * Pure helpers (window.CMContrast): WCAG contrast between two colours and a
 * colour moved just far enough toward another until it reads on every given
 * background. app.js uses it per theme for text shades (muted, subtle, accent,
 * status colours) and for the fill behind on-accent text, so every theme keeps
 * its hues but text stays at ≥ 4.5:1. Also loaded by tests via require().
 */
(function (root) {
  'use strict';

  const MIN = 4.5;

  // '#rgb', '#rrggbb' or [r, g, b] → [r, g, b] (0–255), otherwise null.
  function parse(color) {
    if (Array.isArray(color) && color.length >= 3) {
      const rgb = color.slice(0, 3).map(Number);
      return rgb.every((v) => Number.isFinite(v)) ? rgb.map((v) => Math.max(0, Math.min(255, v))) : null;
    }
    const text = String(color || '').trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(text)) return text.split('').map((ch) => parseInt(ch + ch, 16));
    if (/^[0-9a-f]{6}$/i.test(text)) return [0, 2, 4].map((i) => parseInt(text.slice(i, i + 2), 16));
    return null;
  }

  function hex(rgb) {
    const value = parse(rgb);
    if (!value) return '';
    return `#${value.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  }

  function channel(value) {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function luminance(color) {
    const rgb = parse(color);
    if (!rgb) return 0;
    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  }

  function ratio(a, b) {
    const x = luminance(a);
    const y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }

  // Linear mix: t = 0 → a, t = 1 → b.
  function mix(a, b, t) {
    const x = parse(a);
    const y = parse(b);
    if (!x || !y) return x || y || [0, 0, 0];
    const k = Math.max(0, Math.min(1, Number(t) || 0));
    return x.map((v, i) => Math.round(v + (y[i] - v) * k));
  }

  // Lowest contrast of a colour against a list of backgrounds.
  function worst(color, backgrounds) {
    const list = (Array.isArray(backgrounds) && !parse(backgrounds) ? backgrounds : [backgrounds])
      .map(parse)
      .filter(Boolean);
    if (!list.length) return Infinity;
    return Math.min(...list.map((bg) => ratio(color, bg)));
  }

  // Black or white – whichever stands out more against the first background.
  function extreme(background) {
    const bg = parse(background) || [0, 0, 0];
    return ratio([0, 0, 0], bg) >= ratio([255, 255, 255], bg) ? [0, 0, 0] : [255, 255, 255];
  }

  /**
   * The colour itself when it already reads on all backgrounds, otherwise the
   * smallest step toward `toward` (default black/white) that does. Never moves
   * further than `toward`; if even that is not enough, returns the better of
   * the two extremes so text never ends up below what is possible.
   */
  function readable(color, backgrounds, options) {
    const opts = options || {};
    const min = Number(opts.min) > 0 ? Number(opts.min) : MIN;
    const base = parse(color);
    const list = (Array.isArray(backgrounds) && !parse(backgrounds) ? backgrounds : [backgrounds])
      .map(parse)
      .filter(Boolean);
    if (!base) return [0, 0, 0];
    if (!list.length || worst(base, list) >= min) return base;
    const target = parse(opts.toward) || extreme(list[0]);
    for (let step = 1; step <= 40; step += 1) {
      const candidate = mix(base, target, step / 40);
      if (worst(candidate, list) >= min) return candidate;
    }
    const black = worst([0, 0, 0], list);
    const white = worst([255, 255, 255], list);
    return black >= white ? [0, 0, 0] : [255, 255, 255];
  }

  const api = { MIN, parse, hex, luminance, ratio, mix, worst, extreme, readable };
  if (root) root.CMContrast = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : null);
