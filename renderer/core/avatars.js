'use strict';

/**
 * Profilbilder (2.16): the preset avatars people choose from. Illustrations,
 * not photos - every one is our own SVG in renderer/assets/avatars/.
 *
 * Pure, loaded before app.js as window.CMAvatars; tested in
 * test/avatars.test.js. The social server only stores the id; friends map it
 * back to the same picture here. Unknown ids fall back to initials.
 */
(function () {
  const LIST = [
    { id: 'eclipse', label: 'Sonnenfinsternis', labelEn: 'Eclipse' },
    { id: 'prism', label: 'Prisma', labelEn: 'Prism' },
    { id: 'orbit', label: 'Orbit', labelEn: 'Orbit' },
    { id: 'ripple', label: 'Welle', labelEn: 'Ripple' },
    { id: 'monolith', label: 'Monolith', labelEn: 'Monolith' },
    { id: 'spectrum', label: 'Spektrum', labelEn: 'Spectrum' },
    { id: 'horizon', label: 'Horizont', labelEn: 'Horizon' },
    { id: 'vinyl', label: 'Platte', labelEn: 'Vinyl' },
    { id: 'grid', label: 'Raster', labelEn: 'Grid' },
    { id: 'aurora', label: 'Aurora', labelEn: 'Aurora' },
    { id: 'topo', label: 'Topografie', labelEn: 'Topography' },
    { id: 'flare', label: 'Licht', labelEn: 'Flare' },
  ];

  const ID_RE = /^[a-z0-9-]{1,24}$/;
  const byId = new Map(LIST.map((item) => [item.id, item]));

  function normalize(value) {
    const id = String(value == null ? '' : value).trim().toLowerCase();
    return ID_RE.test(id) && byId.has(id) ? id : '';
  }

  function has(value) {
    return Boolean(normalize(value));
  }

  /** Path relative to renderer/index.html; '' for "initials". */
  function src(value) {
    const id = normalize(value);
    return id ? `assets/avatars/${id}.svg` : '';
  }

  function label(value, lang) {
    const id = normalize(value);
    if (!id) return '';
    const item = byId.get(id);
    return lang === 'en' ? item.labelEn : item.label;
  }

  function list(lang) {
    return LIST.map((item) => ({
      id: item.id,
      label: lang === 'en' ? item.labelEn : item.label,
      src: `assets/avatars/${item.id}.svg`,
    }));
  }

  /** "Daft Punk" -> "DP" (used when no picture is chosen). */
  function initials(name) {
    return (
      String(name || '')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
        .toUpperCase() || 'CM'
    );
  }

  window.CMAvatars = { LIST, ID_RE, normalize, has, src, label, list, initials };
})();
