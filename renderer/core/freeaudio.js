'use strict';

/**
 * Free audio for the cutter mode – licence check and one item shape for all
 * sources (2.8).
 *
 * Every hit must carry its licence per file, taken from the source:
 *   - Openverse (Freesound, Jamendo, Wikimedia) – `license` + `license_url`,
 *   - Wikimedia Commons – extmetadata `License`, `LicenseShortName`, `LicenseUrl`,
 *   - Internet Archive (netlabel releases) – item `licenseurl`,
 *   - incompetech.com (Kevin MacLeod) – the whole catalogue is published under
 *     CC BY 4.0 (stated on every page of the site, same as the curated list).
 * Only CC0, CC BY and Public Domain pass. NC, ND, SA, sampling licences, own
 * licences and anything unclear are rejected – never guessed. Contradicting
 * statements (e.g. code "cc0" but name "CC BY-SA") are rejected too.
 *
 *   - license(input, { allow }) → { key: cc0|by|pd, label, version, url } | null
 *   - fromOpenverse / fromCommons / fromArchive / fromIncompetech → item | null
 *   - openverseUrl / commonsUrl / archiveSearchUrl / archiveMetaUrl: request plans
 *   - incompetechSearch(pieces, options): search the catalogue (feel, genre, words)
 *   - merge(lists): interleave, drop duplicates
 *   - filterItems(items, { length, license, source }): the cutter filters
 *   - isChallenge(answer): a Cloudflare challenge page instead of JSON
 *
 * Pure logic (no DOM, no network): loaded before app.js as window.CMFreeAudio,
 * required by main.js, tested in test/freeaudio.test.js.
 */

(function () {
  // Hosts the files may come from. main.js uses the same list for downloads,
  // analysis and redirects (plus the hosts it already allowed before).
  const HOSTS = ['incompetech.com', 'freesound.org', 'jamendo.com', 'wikimedia.org', 'archive.org'];

  const SOURCES = [
    { id: 'openverse', label: 'Openverse', kinds: ['music', 'sfx'], site: 'https://openverse.org/' },
    { id: 'commons', label: 'Wikimedia Commons', kinds: ['music', 'sfx'], site: 'https://commons.wikimedia.org/' },
    { id: 'archive', label: 'Internet Archive', kinds: ['music'], site: 'https://archive.org/details/netlabels' },
    { id: 'incompetech', label: 'incompetech', kinds: ['music'], site: 'https://incompetech.com/' },
  ];

  const OPENVERSE_LABELS = {
    freesound: 'Freesound',
    jamendo: 'Jamendo',
    wikimedia_audio: 'Wikimedia Commons',
  };

  const PAGE = { openverse: 20, commons: 20, archive: 8, archiveTracks: 3, incompetech: 30 };

  const LENGTHS = [
    { id: 'any', min: 0, max: Infinity },
    { id: 'short', min: 0, max: 10 },
    { id: 'medium', min: 10, max: 60 },
    { id: 'long', min: 60, max: 240 },
    { id: 'xl', min: 240, max: Infinity },
  ];
  const LICENSES = ['all', 'cc0', 'by', 'pd'];

  const INCOMPETECH_BASE = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';
  const INCOMPETECH_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';

  /* --- small helpers -------------------------------------------------- */

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

  function stripHtml(value) {
    return String(value == null ? '' : value)
      .replace(/<[^>]*>/g, ' ')
      .replace(/&(#?\w+);/g, (match, name) => {
        if (ENTITIES[name] != null) return ENTITIES[name];
        const code = /^#x([0-9a-f]+)$/i.exec(name) || /^#(\d+)$/.exec(name);
        if (!code) return match;
        const number = parseInt(code[1], /^#x/i.test(name) ? 16 : 10);
        return number > 31 && number < 0x110000 ? String.fromCodePoint(number) : ' ';
      });
  }

  function text(value, max = 200) {
    return stripHtml(value)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  function first(value) {
    return Array.isArray(value) ? value[0] : value;
  }

  // "316.47", "05:16", "00:05:07", 93.6 → seconds (0 when unknown).
  function seconds(value) {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0;
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return 0;
    if (/^\d+(\.\d+)?$/.test(raw)) return Number(raw);
    const parts = raw.split(':');
    if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d+(\.\d+)?$/.test(part))) return 0;
    return parts.reduce((total, part) => total * 60 + Number(part), 0);
  }

  function hostAllowed(url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      return HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
    } catch {
      return false;
    }
  }

  function httpsUrl(value) {
    const url = String(value == null ? '' : value).trim();
    return /^https:\/\/[^\s"'<>]+$/i.test(url) ? url : '';
  }

  // Search words for an API: no query syntax, at most 80 characters.
  function cleanQuery(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/[:()[\]{}"\\/^~*?!&|+<>=]/g, ' ')
      .replace(/(^|\s)-+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  }

  /* --- licences ------------------------------------------------------- */

  // Anything with NonCommercial, NoDerivatives, ShareAlike or a sampling
  // licence is out – in codes, URLs and names.
  function restricted(value) {
    const lower = String(value || '').toLowerCase();
    return (
      /(^|[^a-z])(nc|nd|sa)([^a-z]|$)/.test(lower) ||
      /non-?\s?commercial|no-?\s?deriv|share-?\s?alike|sampling|all rights reserved|fair use|copyrighted/.test(lower)
    );
  }

  function parseOne(raw, version) {
    const value = String(raw || '').trim();
    const lower = value.toLowerCase();
    if (!lower) return null;

    const url = /^https?:\/\/(?:www\.)?creativecommons\.org\/(?:licenses\/by\/(\d+(?:\.\d+)?)(?:\/([a-z]{2,3}))?|publicdomain\/(zero|mark)\/1\.0)\/?(?:(?:legalcode|deed)(?:\.[a-z-]+)?\/?)?$/.exec(
      lower
    );
    if (url) {
      if (url[3] === 'zero') return { key: 'cc0', version: '1.0' };
      if (url[3] === 'mark') return { key: 'pd', mark: true };
      return { key: 'by', version: url[1], port: url[2] || '' };
    }
    if (/^https?:\/\//.test(lower)) return null;

    // Openverse codes.
    if (lower === 'by') return { key: 'by', version: version ? String(version) : '' };
    if (lower === 'pdm') return { key: 'pd', mark: true };

    // Commons codes and names.
    if (/^(cc0|cc-zero|cc0-1\.0|cc0 1\.0|cc zero)$/.test(lower)) return { key: 'cc0', version: '1.0' };
    if (/^(pd|public domain|public-domain|publicdomain)$/.test(lower)) return { key: 'pd' };
    if (/^(public domain mark|pdm 1\.0|public domain mark 1\.0)$/.test(lower)) return { key: 'pd', mark: true };

    const code = /^cc-by-(\d+(?:\.\d+)?)(?:-([a-z]{2,3}))?$/.exec(lower);
    if (code) return { key: 'by', version: code[1], port: code[2] || '' };

    const name = /^cc[ -]by(?:[ -](\d+(?:\.\d+)?))?(?:[ -]([a-z]{2,3}))?$/.exec(lower);
    if (name) return { key: 'by', version: name[1] || '', port: name[2] || '' };

    // ccMixter "Attribution (3.0)", "Creative Commons Attribution 4.0 International".
    const words = /^(?:creative commons:? )?(?:by )?attribution(?: \(?(\d+(?:\.\d+)?)\)?)?(?: (?:international|unported|generic))?(?: licen[cs]e)?$/.exec(
      lower
    );
    if (words) return { key: 'by', version: words[1] || '' };
    return null;
  }

  function licenseLabel(key, version) {
    if (key === 'cc0') return 'CC0';
    if (key === 'pd') return 'Public Domain';
    return `CC BY${version ? ` ${version}` : ''}`;
  }

  /**
   * One licence from one or more statements of the source. Everything stated
   * must agree; NC/ND/SA anywhere rejects. `allow` limits the accepted keys.
   */
  function license(input, options = {}) {
    const object = input && typeof input === 'object' ? input : { name: input };
    const texts = [object.code, object.url, object.name]
      .map((value) => (value == null ? '' : String(value).trim()))
      .filter(Boolean);
    if (!texts.length) return null;
    if (texts.some(restricted)) return null;

    const known = texts.map((value) => parseOne(value, object.version)).filter(Boolean);
    if (!known.length) return null;
    if (known.some((entry) => entry.key !== known[0].key)) return null;

    const key = known[0].key;
    const allow = Array.isArray(options.allow) && options.allow.length ? options.allow : ['cc0', 'by', 'pd'];
    if (!allow.includes(key)) return null;

    let version = '';
    let port = '';
    if (key === 'by') {
      const versions = Array.from(new Set(known.map((entry) => entry.version).filter(Boolean)));
      if (versions.length > 1) return null;
      version = versions[0] || '';
      port = (known.find((entry) => entry.port) || {}).port || '';
    }
    let url = '';
    if (key === 'cc0') url = 'https://creativecommons.org/publicdomain/zero/1.0/';
    else if (key === 'pd' && known.some((entry) => entry.mark)) url = 'https://creativecommons.org/publicdomain/mark/1.0/';
    else if (key === 'by' && version) url = `https://creativecommons.org/licenses/by/${version}/${port ? `${port}/` : ''}`;
    return { key, label: licenseLabel(key, version), version: key === 'cc0' ? '1.0' : version, url };
  }

  // The licence group of a stored label ("CC0", "CC BY 4.0", "Public Domain").
  function licenseGroup(label) {
    const lower = String(label || '').toLowerCase().trim();
    if (lower === 'cc0') return 'cc0';
    if (lower === 'public domain') return 'pd';
    if (/^cc by(?: [0-9.]+)?$/.test(lower)) return 'by';
    return null;
  }

  function credit(item) {
    const title = text(item.title, 200) || 'Untitled';
    const who = item.artist ? ` by ${text(item.artist, 200)}` : '';
    const source = item.link ? `\nSource: ${item.link}` : '';
    const group = licenseGroup(item.license);
    if (group === 'cc0') {
      return `"${title}"${who} is marked with CC0 1.0. To view the terms, visit https://creativecommons.org/publicdomain/zero/1.0/.${source}`;
    }
    if (group === 'pd') {
      return `"${title}"${who} is in the public domain${item.licenseUrl ? ` (${item.licenseUrl})` : ''}.${source}`;
    }
    return `"${title}"${who} is licensed under ${item.license}.${
      item.licenseUrl ? ` To view a copy of this license, visit ${item.licenseUrl}.` : ''
    }${source}`;
  }

  // Placeholders are no author: "default artist", "unknown", "various artists" …
  const NO_AUTHOR = /^(default artist|unknown( artist| author)?|various( artists)?|va|n\/?a|none|anonymous|-+|\?+)$/i;

  // Shared end of every normaliser: allowed host, a title, an author for CC BY.
  function finish(raw, lic) {
    if (!lic || !raw.url || !hostAllowed(raw.url)) return null;
    const title = text(raw.title, 200);
    const named = text(raw.artist, 120);
    const artist = NO_AUTHOR.test(named) ? '' : named;
    if (!title) return null;
    if (lic.key === 'by' && !artist) return null; // CC BY needs a name to credit
    const item = {
      id: String(raw.id),
      origin: raw.origin,
      source: raw.source,
      sourceLabel: raw.sourceLabel,
      title,
      artist,
      duration: Math.max(0, Math.round(Number(raw.duration) || 0)),
      url: raw.url,
      link: httpsUrl(raw.link),
      artwork: httpsUrl(raw.artwork),
      license: lic.label,
      licenseUrl: lic.url,
      credit: '',
      tags: (Array.isArray(raw.tags) ? raw.tags : [])
        .map((tag) => text(tag, 30))
        .filter(Boolean)
        .slice(0, 4),
    };
    if (raw.album) item.album = text(raw.album, 200);
    if (raw.bpm) item.bpm = Math.round(Number(raw.bpm)) || 0;
    item.credit = text(raw.credit, 600)
      ? String(raw.credit)
          .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
          .trim()
          .slice(0, 600)
      : credit(item);
    return item;
  }

  /* --- Openverse ------------------------------------------------------ */

  function openverseUrl(kind, query, page = 1) {
    const params = new URLSearchParams({
      q: cleanQuery(query),
      license: 'cc0,by,pdm',
      page_size: String(PAGE.openverse), // anonymous Openverse limit
      page: String(Math.max(1, Math.min(10, Number(page) || 1))),
      mature: 'false',
    });
    if (kind === 'sfx') {
      params.set('source', 'freesound');
      params.set('length', 'short');
    } else if (kind === 'music') {
      params.set('category', 'music');
    }
    return `https://api.openverse.org/v1/audio/?${params}`;
  }

  function fromOpenverse(item, kind) {
    if (!item || typeof item !== 'object' || item.mature) return null;
    const lic = license({ code: item.license, url: item.license_url, version: item.license_version });
    const source = String(item.source || item.provider || 'openverse');
    return finish(
      {
        id: `ov:${item.id}`,
        origin: 'openverse',
        source,
        sourceLabel: OPENVERSE_LABELS[source] || 'Openverse',
        title: item.title || '',
        artist: item.creator || '',
        duration: (Number(item.duration) || 0) / 1000,
        url: httpsUrl(item.url),
        link: item.foreign_landing_url,
        artwork: kind === 'sfx' ? '' : item.thumbnail,
        credit: item.attribution,
        tags: (Array.isArray(item.tags) ? item.tags : []).map((tag) => tag && tag.name),
      },
      lic
    );
  }

  /* --- Wikimedia Commons ---------------------------------------------- */

  function commonsUrl(_kind, query, page = 1) {
    const offset = (Math.max(1, Math.min(20, Number(page) || 1)) - 1) * PAGE.commons;
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      generator: 'search',
      // Structured-data licence filter: CC0/PD ("unrestricted") or CC BY ("attribution").
      gsrsearch: `${cleanQuery(query)} filetype:audio haslicense:unrestricted|attribution`,
      gsrnamespace: '6',
      gsrlimit: String(PAGE.commons),
      gsroffset: String(offset),
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata',
      iiextmetadatafilter: 'LicenseShortName|License|LicenseUrl|Artist|ObjectName',
      iiextmetadatalanguage: 'en',
    });
    return `https://commons.wikimedia.org/w/api.php?${params}`;
  }

  const COMMONS_MIME = /^(audio\/(mpeg|mp3|ogg|wav|x-wav|wave|flac|x-flac|webm|opus)|application\/ogg)$/i;

  // Word pronunciations and spoken articles are not cutter material.
  function commonsJunk(title, name) {
    const raw = String(name || '').replace(/^file:/i, '');
    if (/^ll-q\d+/i.test(raw)) return true; // Lingua Libre
    if (/^[a-z]{2,3}(-[a-z]{2,4})?-[^\s_]+\.(ogg|oga|opus|wav|mp3|flac)$/i.test(raw)) return true; // En-us-happy.ogg
    return /pronunciation|aussprache|spoken wikipedia|gesprochene wikipedia|audio article/i.test(`${title} ${raw}`);
  }

  function fromCommons(page, kind) {
    if (!page || typeof page !== 'object') return null;
    const info = Array.isArray(page.imageinfo) ? page.imageinfo[0] : null;
    if (!info || !COMMONS_MIME.test(String(info.mime || ''))) return null;
    const meta = info.extmetadata || {};
    const value = (field) => (meta[field] && meta[field].value != null ? meta[field].value : '');
    const lic = license({ code: value('License'), name: value('LicenseShortName'), url: value('LicenseUrl') });
    const url = httpsUrl(String(info.url || '').split('?')[0]);
    const name = String(page.title || '');
    const title = text(value('ObjectName'), 200) || name.replace(/^file:/i, '').replace(/\.[a-z0-9]+$/i, '');
    if (commonsJunk(title, name)) return null;
    const duration = Number(info.duration) || 0;
    if (kind === 'music' && duration && (duration < 20 || duration > 20 * 60)) return null;
    if (kind === 'sfx' && duration > 600) return null;
    return finish(
      {
        id: `wc:${page.pageid}`,
        origin: 'commons',
        source: 'wikimedia',
        sourceLabel: 'Wikimedia Commons',
        title,
        artist: value('Artist'),
        duration,
        url,
        link: info.descriptionurl,
      },
      lic
    );
  }

  function commonsPages(json) {
    const pages = json && json.query && json.query.pages ? Object.values(json.query.pages) : [];
    return pages.sort((a, b) => (Number(a.index) || 0) - (Number(b.index) || 0));
  }

  /* --- Internet Archive (netlabels) ----------------------------------- */

  function archiveSearchUrl(query, page = 1) {
    const words = cleanQuery(query);
    // Only netlabel releases with CC0 or CC BY on the item. The licence is
    // checked again per item from the metadata (public-domain marks on the
    // Archive are set by uploaders and are not accepted here).
    const q = [
      words ? `(${words})` : '',
      'mediatype:(audio)',
      'collection:(netlabels)',
      '(licenseurl:*publicdomain\\/zero* OR licenseurl:*licenses\\/by\\/*)',
    ]
      .filter(Boolean)
      .join(' AND ');
    const params = new URLSearchParams({ q, rows: String(PAGE.archive), page: String(Math.max(1, Math.min(20, Number(page) || 1))), output: 'json' });
    ['identifier', 'title', 'creator', 'licenseurl'].forEach((field) => params.append('fl[]', field));
    params.append('sort[]', 'downloads desc');
    return `https://archive.org/advancedsearch.php?${params}`;
  }

  function archiveMetaUrl(identifier) {
    return `https://archive.org/metadata/${encodeURIComponent(String(identifier || ''))}`;
  }

  function archiveIds(json) {
    const docs = json && json.response && Array.isArray(json.response.docs) ? json.response.docs : [];
    return docs.map((doc) => String((doc && doc.identifier) || '')).filter((id) => /^[A-Za-z0-9._-]{1,100}$/.test(id));
  }

  function archiveMore(json, page = 1) {
    const found = Number(json && json.response && json.response.numFound) || 0;
    return Math.max(1, Number(page) || 1) * PAGE.archive < found;
  }

  function trackTitle(name) {
    return String(name || '')
      .split('/')
      .pop()
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/^\s*\d{1,3}\s*[-._)]\s*/, '')
      .replace(/_/g, ' ');
  }

  function fromArchive(meta, kind) {
    if (!meta || typeof meta !== 'object' || !meta.metadata) return [];
    const info = meta.metadata;
    if (String(first(info.mediatype) || '') !== 'audio') return [];
    const identifier = String(first(info.identifier) || '');
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(identifier)) return [];
    const urls = (Array.isArray(info.licenseurl) ? info.licenseurl : [info.licenseurl]).filter(Boolean);
    if (urls.length !== 1) return [];
    const lic = license({ url: urls[0] }, { allow: ['cc0', 'by'] });
    if (!lic) return [];
    const creator = text(first(info.creator), 120);
    const album = text(first(info.title), 200);
    const files = (Array.isArray(meta.files) ? meta.files : []).filter(
      (file) =>
        file &&
        typeof file.name === 'string' &&
        !file.private &&
        !/[\u0000-\u001f]/.test(file.name) &&
        /\.(mp3|ogg)$/i.test(file.name) &&
        /^(vbr mp3|mp3|128kbps mp3|64kbps mp3|ogg vorbis)$/i.test(String(file.format || ''))
    );
    // One format per track: prefer MP3, fall back to Ogg.
    const byStem = new Map();
    files.forEach((file) => {
      const stem = file.name.replace(/\.[a-z0-9]+$/i, '');
      const known = byStem.get(stem);
      if (!known || (/\.ogg$/i.test(known.name) && /\.mp3$/i.test(file.name))) byStem.set(stem, file);
    });
    const out = [];
    Array.from(byStem.values())
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
      .forEach((file) => {
        if (out.length >= PAGE.archiveTracks) return;
        const duration = seconds(file.length);
        if (duration && (duration > 20 * 60 || (kind !== 'sfx' && duration < 20))) return;
        const item = finish(
          {
            id: `ia:${identifier}/${file.name}`.slice(0, 200),
            origin: 'archive',
            source: 'archive',
            sourceLabel: 'Internet Archive',
            title: text(file.title, 200) || trackTitle(file.name),
            artist: text(file.artist || file.creator, 120) || creator,
            album,
            duration,
            url: `https://archive.org/download/${encodeURIComponent(identifier)}/${file.name
              .split('/')
              .map(encodeURIComponent)
              .join('/')}`,
            link: `https://archive.org/details/${encodeURIComponent(identifier)}`,
            artwork: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
          },
          lic
        );
        if (item) out.push(item);
      });
    return out;
  }

  /* --- incompetech (Kevin MacLeod) ------------------------------------ */

  function classicId(title) {
    return `classic:${String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  }

  function genreNames(genres) {
    const names = {};
    (Array.isArray(genres) ? genres : []).forEach((entry) => {
      if (entry && entry.id != null && entry.genre) names[String(entry.id)] = text(entry.genre, 40);
    });
    return names;
  }

  function fromIncompetech(piece, names = {}) {
    if (!piece || typeof piece !== 'object') return null;
    const filename = String(piece.filename || '');
    if (!/^[^/\\]{1,160}\.mp3$/i.test(filename)) return null;
    const title = text(piece.title, 200);
    const feel = String(piece.feel || '')
      .split(',')
      .map((word) => text(word, 30))
      .filter(Boolean);
    const genre = names[String(piece.genre)] || '';
    const url = `${INCOMPETECH_BASE}${encodeURIComponent(filename)}`;
    return finish(
      {
        id: classicId(title),
        origin: 'incompetech',
        source: 'incompetech',
        sourceLabel: 'incompetech',
        title,
        artist: 'Kevin MacLeod',
        duration: seconds(piece.length),
        url,
        link: url,
        bpm: Number(piece.bpm) > 0 && Number(piece.bpm) < 400 ? Number(piece.bpm) : 0,
        tags: [genre].concat(feel).filter(Boolean),
        credit:
          `"${title}" Kevin MacLeod (incompetech.com)\n` +
          'Licensed under Creative Commons: By Attribution 4.0 License\n' +
          'http://creativecommons.org/licenses/by/4.0/',
      },
      { key: 'by', label: 'CC BY 4.0', version: '4.0', url: INCOMPETECH_LICENSE_URL }
    );
  }

  function fold(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '');
  }

  /**
   * Search the catalogue: feel ("Dark"), genre ("Horror") and/or words in
   * title, description, instruments, feel and genre. Title hits first, then
   * the catalogue order (newest first). Pages of PAGE.incompetech.
   */
  function incompetechSearch(pieces, options = {}) {
    const names = genreNames(options.genres);
    const feel = fold(options.feel);
    const genre = fold(options.genre);
    const words = fold(cleanQuery(options.query)).split(' ').filter((word) => word.length > 1);
    const size = Math.max(1, Math.min(100, Number(options.size) || PAGE.incompetech));
    const page = Math.max(1, Number(options.page) || 1);
    const hits = [];
    (Array.isArray(pieces) ? pieces : []).forEach((piece, index) => {
      if (!piece) return;
      const feels = fold(piece.feel)
        .split(',')
        .map((word) => word.trim());
      const genreName = fold(names[String(piece.genre)] || '');
      if (feel && !feels.includes(feel)) return;
      if (genre && genreName !== genre) return;
      let rank = 0;
      if (words.length) {
        const title = fold(piece.title);
        const hay = `${title} ${fold(piece.description)} ${fold(piece.instruments)} ${feels.join(' ')} ${genreName}`;
        if (!words.every((word) => hay.includes(word))) return;
        rank = words.every((word) => title.includes(word)) ? 0 : 1;
      }
      hits.push({ piece, rank, index });
    });
    hits.sort((a, b) => a.rank - b.rank || a.index - b.index);
    const items = hits
      .slice((page - 1) * size, page * size)
      .map((hit) => fromIncompetech(hit.piece, names))
      .filter(Boolean);
    return { items, more: page * size < hits.length, total: hits.length };
  }

  /* --- merging and filters -------------------------------------------- */

  function keysOf(item) {
    const keys = [];
    if (item.url) keys.push(`u:${String(item.url).split('?')[0].toLowerCase()}`);
    const title = fold(item.title).replace(/[^a-z0-9]+/g, '');
    const artist = fold(item.artist).replace(/[^a-z0-9]+/g, '');
    if (title && artist) keys.push(`t:${title}|${artist}`);
    keys.push(`i:${item.id}`);
    return keys;
  }

  // Round robin over the source lists, without duplicates (also against `seen`).
  function merge(lists, seen) {
    const known = new Set();
    (Array.isArray(seen) ? seen : []).forEach((item) => item && keysOf(item).forEach((key) => known.add(key)));
    const queues = (Array.isArray(lists) ? lists : []).map((list) => (Array.isArray(list) ? list.slice() : []));
    const out = [];
    for (let round = 0; queues.some((queue) => queue.length); round += 1) {
      queues.forEach((queue) => {
        const item = queue.shift();
        if (!item) return;
        const keys = keysOf(item);
        if (keys.some((key) => known.has(key))) return;
        keys.forEach((key) => known.add(key));
        out.push(item);
      });
      if (round > 2000) break;
    }
    return out;
  }

  function lengthOf(id) {
    return LENGTHS.find((entry) => entry.id === id) || LENGTHS[0];
  }

  /**
   * The cutter filters. Unknown lengths only show under "any"; licence groups
   * cc0 / by / pd; source = sourceLabel ("Freesound", "Wikimedia Commons" …).
   */
  function filterItems(items, filter = {}) {
    const length = lengthOf(filter.length);
    const lic = LICENSES.includes(filter.license) ? filter.license : 'all';
    const source = filter.source && filter.source !== 'all' ? String(filter.source) : '';
    return (Array.isArray(items) ? items : []).filter((item) => {
      if (!item) return false;
      if (length.id !== 'any') {
        const duration = Number(item.duration) || 0;
        if (!duration || duration < length.min || duration >= length.max) return false;
      }
      if (lic !== 'all' && licenseGroup(item.license) !== lic) return false;
      if (source && (item.sourceLabel || '') !== source) return false;
      return true;
    });
  }

  function sourceLabels(items) {
    const labels = [];
    (Array.isArray(items) ? items : []).forEach((item) => {
      const label = item && item.sourceLabel;
      if (label && !labels.includes(label)) labels.push(label);
    });
    return labels;
  }

  // Which sources answer for a kind (music, sfx, both), optionally limited.
  function sourcesFor(kind, wanted) {
    const list = Array.isArray(wanted) && wanted.length ? wanted : null;
    return SOURCES.filter(
      (source) => (kind === 'both' || source.kinds.includes(kind)) && (!list || list.includes(source.id))
    ).map((source) => source.id);
  }

  // A Cloudflare challenge ("Just a moment…") instead of the API answer.
  function isChallenge(answer) {
    const status = Number(answer && answer.status) || 0;
    const mitigated = String((answer && answer.cfMitigated) || '').toLowerCase();
    const type = String((answer && answer.contentType) || '').toLowerCase();
    if (mitigated === 'challenge' || mitigated === 'block') return true;
    return (status === 403 || status === 503) && type.startsWith('text/html');
  }

  const api = {
    HOSTS,
    SOURCES,
    PAGE,
    LENGTHS,
    LICENSES,
    stripHtml,
    text,
    seconds,
    hostAllowed,
    cleanQuery,
    restricted,
    license,
    licenseGroup,
    credit,
    openverseUrl,
    fromOpenverse,
    commonsUrl,
    commonsPages,
    commonsJunk,
    fromCommons,
    archiveSearchUrl,
    archiveMetaUrl,
    archiveIds,
    archiveMore,
    fromArchive,
    classicId,
    genreNames,
    fromIncompetech,
    incompetechSearch,
    keysOf,
    merge,
    filterItems,
    sourceLabels,
    sourcesFor,
    isChallenge,
  };

  if (typeof window !== 'undefined') window.CMFreeAudio = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
