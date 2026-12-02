'use strict';

/**
 * Podcasts (2.9) – window.CMPodcasts.
 *
 * Public podcast feeds are streamed, never downloaded. This module holds the
 * pure rules; the bridges (main.js, mobile/src/native.js, web/bridge.js) only
 * fetch bytes and hand them to parseFeed():
 *
 *   - parseXml(text): a small, tolerant XML reader (no DTD, no entity
 *     expansion beyond the XML/HTML basics, bounded node count and depth),
 *   - parseFeed(xml, feedUrl): RSS 2.0 (with iTunes/Media/Content tags), RDF
 *     and Atom → { podcast, episodes } – episodes need an audio enclosure,
 *   - htmlToText: descriptions as plain text (the UI escapes it, no HTML runs),
 *   - parseDuration / parseDate: "1:02:03", "3723", "45 min" / RFC 822, ISO,
 *     German month names and time-zone abbreviations,
 *   - fromItunes / searchUrl: the public iTunes Search API (media=podcast),
 *   - episodeEntry: an episode as player entry (`kind: 'podcast'`),
 *   - subscriptions, "new episodes" (inbox), the check schedule,
 *   - progress: continue where you stopped, "played" marks, next episode,
 *   - playback speed 0.75–2×, backup merge,
 *   - feedUrlOk / isPrivateHost: http(s) only, no local or private targets.
 *
 * Stored under cleanmusic.podcasts.v1 (see normalizeState):
 *   { subs: [{ feedUrl, title, author, artwork, link, addedAt, checkedAt,
 *              newestAt, error }],
 *     progress: { episodeId: { pos, duration, at, done, entry } },
 *     inbox: [entry + foundAt], checkedAt, speed, sort }
 *
 * Pure logic (no DOM): loaded before app.js, required by main.js, tested in
 * test/podcasts.test.js.
 */
(function () {
  const DAY = 24 * 60 * 60 * 1000;
  const LIMITS = Object.freeze({
    feedBytes: 10 * 1024 * 1024, // decompressed feed size
    redirects: 3,
    timeoutMs: 15000,
    nodes: 250000, // XML elements per feed
    depth: 64,
    nodeText: 200000, // characters kept per element
    episodes: 500, // newest episodes kept per feed
    description: 2000, // characters per episode description
    podcastDescription: 4000,
    searchResults: 30,
    subs: 200,
    inbox: 60,
    progress: 400,
    inProgress: 12,
    concurrency: 3, // feeds checked at the same time
  });
  const RULES = Object.freeze({
    minPos: 15, // seconds – earlier positions are "not started"
    rewind: 3, // seconds of context when continuing
    tailMax: 45, // the last seconds (outro) count as "played"
    tailShare: 0.05,
    checkGap: 4 * 60 * 60 * 1000, // while running: at most every 4 hours
    startupGap: 30 * 60 * 1000, // on start: unless checked in the last 30 min
    newDays: 30, // only episodes from the last 30 days are "new"
    inboxDays: 21, // a new episode stays on the home page this long
  });
  const SPEEDS = Object.freeze([0.75, 1, 1.25, 1.5, 1.75, 2]);
  const SORTS = Object.freeze(['newest', 'oldest', 'unplayed']);

  /* ---------------------------------------------------------------- *
   * Small helpers
   * ---------------------------------------------------------------- */

  function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function cleanLine(value, max = 300) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  // cyrb53 – short, stable ids for feeds and episodes (not a security hash).
  function hashText(text) {
    const str = String(text || '');
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i += 1) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  function feedKey(feedUrl) {
    return hashText(String(feedUrl || '').trim());
  }

  /* ---------------------------------------------------------------- *
   * Hosts and URLs
   * ---------------------------------------------------------------- */

  // Local, private and link-local names/addresses (hostnames or IPs).
  function isPrivateHost(host) {
    let name = String(host || '')
      .trim()
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/\.$/, '');
    if (!name) return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(name);
    if (mapped) name = mapped[1];
    if (name === 'localhost' || name.endsWith('.localhost') || name.endsWith('.local') || name.endsWith('.internal')) return true;
    if (name === '::' || name === '::1' || name === '0:0:0:0:0:0:0:1' || name === '0:0:0:0:0:0:0:0') return true;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) {
      const parts = name.split('.').map(Number);
      if (parts.some((part) => part > 255)) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
      if (a >= 224) return true; // multicast/reserved
      return false;
    }
    if (/^[0-9a-f:]+$/.test(name) && name.includes(':')) {
      if (name.startsWith('fc') || name.startsWith('fd') || name.startsWith('fe8') || name.startsWith('fe9') ||
        name.startsWith('fea') || name.startsWith('feb') || name.startsWith('ff')) return true;
    }
    return false;
  }

  /** A feed or enclosure address worth asking for: http(s), no login, no private host. */
  function feedUrlOk(value, options = {}) {
    const text = String(value == null ? '' : value).trim();
    if (!text || text.length > 2048) return '';
    let url;
    try {
      url = new URL(text);
    } catch {
      return '';
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (url.username || url.password) return '';
    if (!options.allowPrivate && isPrivateHost(url.hostname)) return '';
    url.hash = '';
    return url.href;
  }

  /** https first; an http feed is only fetched over http if https fails. */
  function candidateUrls(value, options = {}) {
    const href = feedUrlOk(value, options);
    if (!href) return [];
    if (href.startsWith('https:')) return [href];
    return ['https:' + href.slice(5), href];
  }

  /* ---------------------------------------------------------------- *
   * XML
   * ---------------------------------------------------------------- */

  const NAMED = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
    eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à', ccedil: 'ç', ntilde: 'ñ',
    hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
    bdquo: '„', sbquo: '‚', laquo: '«', raquo: '»', euro: '€', copy: '©', reg: '®',
    trade: '™', bull: '•', middot: '·', deg: '°', times: '×', shy: '',
  };

  function decodeEntities(text) {
    const str = String(text || '');
    if (str.indexOf('&') < 0) return str;
    return str.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,8});/gi, (all, code) => {
      if (code[0] === '#') {
        const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return '';
        if (n < 32 && n !== 9 && n !== 10 && n !== 13) return '';
        return String.fromCodePoint(n);
      }
      return Object.prototype.hasOwnProperty.call(NAMED, code) ? NAMED[code] : all;
    });
  }

  // Finds the end of a tag, honouring quoted attribute values.
  function tagEnd(src, from) {
    let quote = '';
    for (let i = from; i < src.length; i += 1) {
      const ch = src[i];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        return i;
      }
    }
    return -1;
  }

  function parseAttrs(text) {
    const attrs = {};
    const pattern = /([^\s=/"'<>]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let match;
    let count = 0;
    while ((match = pattern.exec(text)) && count < 40) {
      const name = match[1].toLowerCase();
      const value = match[2] !== undefined ? match[2] : match[3] !== undefined ? match[3] : match[4] || '';
      if (!Object.prototype.hasOwnProperty.call(attrs, name)) attrs[name] = decodeEntities(value);
      count += 1;
    }
    return attrs;
  }

  // Always empty – some feeds forget the "/" (and HTML in descriptions).
  const EMPTY_TAGS = new Set([
    'enclosure', 'itunes:image', 'atom:link', 'media:thumbnail', 'podcast:locked',
    'br', 'img', 'hr', 'wbr', 'input', 'source', 'area', 'col', 'embed', 'param', 'track',
  ]);

  /**
   * Reads XML into { name, attrs, children, parts, text } nodes (names lower-case,
   * prefixes kept: "itunes:duration"). Tolerant: unclosed tags close with
   * their parent, stray closing tags are ignored. A DOCTYPE (and any
   * internal subset) is skipped – entities are never expanded from it.
   */
  function parseXml(input, limits = LIMITS) {
    let src = String(input || '');
    if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
    const root = { name: '#root', attrs: {}, children: [], parts: [], text: '' };
    const stack = [root];
    let nodes = 0;
    let i = 0;
    const maxNodes = limits.nodes || LIMITS.nodes;
    const maxDepth = limits.depth || LIMITS.depth;
    const maxText = limits.nodeText || LIMITS.nodeText;

    const addText = (value) => {
      const node = stack[stack.length - 1];
      if (!value || node.text.length >= maxText) return;
      const piece = value.slice(0, maxText - node.text.length);
      node.text += piece;
      node.parts.push(piece);
    };

    while (i < src.length) {
      const lt = src.indexOf('<', i);
      if (lt < 0) {
        addText(decodeEntities(src.slice(i)));
        break;
      }
      if (lt > i) addText(decodeEntities(src.slice(i, lt)));

      if (src.startsWith('<!--', lt)) {
        const end = src.indexOf('-->', lt + 4);
        i = end < 0 ? src.length : end + 3;
        continue;
      }
      if (src.startsWith('<![CDATA[', lt)) {
        const end = src.indexOf(']]>', lt + 9);
        addText(src.slice(lt + 9, end < 0 ? src.length : end));
        i = end < 0 ? src.length : end + 3;
        continue;
      }
      if (src.startsWith('<?', lt)) {
        const end = src.indexOf('?>', lt + 2);
        i = end < 0 ? src.length : end + 2;
        continue;
      }
      if (src.startsWith('<!', lt)) {
        // <!DOCTYPE …> possibly with an internal subset [ … ] – skipped whole.
        const bracket = src.indexOf('[', lt);
        const close = src.indexOf('>', lt);
        if (bracket >= 0 && (close < 0 || bracket < close)) {
          const subsetEnd = src.indexOf(']', bracket);
          const end = subsetEnd < 0 ? -1 : src.indexOf('>', subsetEnd);
          i = end < 0 ? src.length : end + 1;
        } else {
          i = close < 0 ? src.length : close + 1;
        }
        continue;
      }
      if (src[lt + 1] === '/') {
        const end = src.indexOf('>', lt + 2);
        const name = src
          .slice(lt + 2, end < 0 ? src.length : end)
          .trim()
          .toLowerCase();
        for (let k = stack.length - 1; k > 0; k -= 1) {
          if (stack[k].name === name) {
            stack.length = k;
            break;
          }
        }
        i = end < 0 ? src.length : end + 1;
        continue;
      }

      const end = tagEnd(src, lt + 1);
      if (end < 0) break;
      let inner = src.slice(lt + 1, end);
      const selfClosing = /\/\s*$/.test(inner);
      if (selfClosing) inner = inner.replace(/\/\s*$/, '');
      const nameMatch = /^[^\s/>]+/.exec(inner);
      i = end + 1;
      if (!nameMatch) {
        addText('<');
        i = lt + 1;
        continue;
      }
      nodes += 1;
      if (nodes > maxNodes) break;
      const node = {
        name: nameMatch[0].toLowerCase(),
        attrs: parseAttrs(inner.slice(nameMatch[0].length)),
        children: [],
        parts: [],
        text: '',
      };
      const parent = stack[stack.length - 1];
      parent.children.push(node);
      parent.parts.push(node);
      if (!selfClosing && !EMPTY_TAGS.has(node.name) && stack.length < maxDepth) stack.push(node);
    }
    return root;
  }

  function child(node, ...names) {
    if (!node) return null;
    for (const name of names) {
      const found = node.children.find((item) => item.name === name);
      if (found) return found;
    }
    return null;
  }

  function childrenOf(node, name) {
    return node ? node.children.filter((item) => item.name === name) : [];
  }

  function textOf(node) {
    if (!node) return '';
    if (!node.children.length) return node.text;
    // Text with inline elements (unescaped HTML in a description), in order.
    return node.parts.map((part) => (typeof part === 'string' ? part : ` ${textOf(part)} `)).join('');
  }

  function childText(node, ...names) {
    for (const name of names) {
      const found = child(node, name);
      const text = found ? textOf(found).trim() : '';
      if (text) return text;
    }
    return '';
  }

  function findElement(node, names, depth = 0) {
    if (!node || depth > 3) return null;
    for (const item of node.children) {
      if (names.includes(item.name)) return item;
    }
    for (const item of node.children) {
      const found = findElement(item, names, depth + 1);
      if (found) return found;
    }
    return null;
  }

  /** Charset of a feed: XML declaration first, then the HTTP header, else UTF-8. */
  function detectEncoding(head, contentType) {
    const start = String(head || '').slice(0, 400);
    const declared = /<\?xml[^>]*encoding\s*=\s*["']([A-Za-z0-9._-]+)["']/i.exec(start);
    const header = /charset\s*=\s*"?([A-Za-z0-9._-]+)/i.exec(String(contentType || ''));
    const label = ((declared && declared[1]) || (header && header[1]) || 'utf-8').toLowerCase();
    if (label === 'utf8') return 'utf-8';
    if (label === 'latin1' || label === 'iso-8859-1' || label === 'us-ascii' || label === 'ascii') return 'windows-1252';
    return label;
  }

  /* ---------------------------------------------------------------- *
   * Text, durations and dates
   * ---------------------------------------------------------------- */

  /** HTML (or plain text) → plain text with paragraph breaks, at most `max` characters. */
  function htmlToText(value, max = LIMITS.description) {
    let text = String(value == null ? '' : value);
    if (!text) return '';
    text = text
      .replace(/<(script|style|iframe|noscript|svg)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n• ')
      .replace(/<\/(p|div|ul|ol|h[1-6]|blockquote|tr|section|article)\s*>/gi, '\n')
      .replace(/<(p|div|h[1-6]|blockquote|ul|ol|tr)\b[^>]*>/gi, '\n')
      .replace(/<[^>]*>/g, '');
    text = decodeEntities(text)
      .replace(/<[^>]*>/g, '') // escaped HTML that only now became tags
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .split('\n')
      .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (text.length <= max) return text;
    const cut = text.slice(0, max);
    const space = cut.lastIndexOf(' ');
    return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
  }

  /** Titles are text: entities once more (double-escaped feeds), simple inline tags out. */
  function titleText(value, max = 300) {
    return cleanLine(
      decodeEntities(String(value == null ? '' : value)).replace(/<\/?(b|i|em|strong|span|br|p|a|u|small|font|sup|sub)[^>]*>/gi, ''),
      max
    );
  }

  /** The first sentence or two – for list rows. */
  function shortText(value, max = 220) {
    const text = htmlToText(value, 4000).replace(/\s*\n+\s*/g, ' ');
    return text.length <= max ? text : htmlToText(text, max);
  }

  /** Seconds from "1:02:03", "62:03", "3723", "3723.5", "1h 2m 3s", "45 min". 0 if unknown. */
  function parseDuration(value) {
    if (typeof value === 'number') return value > 0 && value < 172800 ? Math.round(value) : 0;
    const text = String(value == null ? '' : value).trim().toLowerCase();
    if (!text) return 0;
    let secs = 0;
    if (/^\d+(?:[.,]\d+)?$/.test(text)) {
      secs = Number(text.replace(',', '.'));
    } else if (/^\d{1,3}(?::\d{1,2}){1,2}(?:[.,]\d+)?$/.test(text)) {
      secs = text
        .replace(',', '.')
        .split(':')
        .reduce((total, part) => total * 60 + Number(part), 0);
    } else {
      const units = { h: 3600, std: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600, stunde: 3600, stunden: 3600,
        m: 60, min: 60, mins: 60, minute: 60, minutes: 60, minuten: 60,
        s: 1, sec: 1, secs: 1, sek: 1, second: 1, seconds: 1, sekunden: 1 };
      const pattern = /(\d+(?:[.,]\d+)?)\s*([a-zä]+)/g;
      let match;
      let found = false;
      while ((match = pattern.exec(text))) {
        const factor = units[match[2]];
        if (!factor) continue;
        secs += Number(match[1].replace(',', '.')) * factor;
        found = true;
      }
      if (!found) return 0;
    }
    return Number.isFinite(secs) && secs > 0 && secs < 172800 ? Math.round(secs) : 0;
  }

  const MONTHS = {
    jan: 0, januar: 0, january: 0, jän: 0, feb: 1, februar: 1, february: 1, mar: 2, mär: 2, mrz: 2, märz: 2,
    march: 2, apr: 3, april: 3, may: 4, mai: 4, jun: 5, juni: 5, june: 5, jul: 6, juli: 6, july: 6,
    aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, okt: 9, oktober: 9, october: 9,
    nov: 10, november: 10, dec: 11, dez: 11, dezember: 11, december: 11,
  };
  const ZONES = {
    gmt: 0, ut: 0, utc: 0, z: 0, wet: 0, bst: 60, cet: 60, mez: 60, cest: 120, mesz: 120, eet: 120, eest: 180,
    est: -300, edt: -240, cst: -360, cdt: -300, mst: -420, mdt: -360, pst: -480, pdt: -420,
    aest: 600, aedt: 660, jst: 540, ist: 330,
  };

  /** Milliseconds since 1970 from RFC 822 / ISO 8601 / German dates; 0 if unknown. */
  function parseDate(value) {
    const text = cleanLine(value, 80);
    if (!text) return 0;
    // ISO 8601 (Atom) – a missing zone counts as UTC (tests must not depend on the machine).
    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i.exec(text);
    if (iso) {
      let at = Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] || 0), +(iso[5] || 0), +(iso[6] || 0));
      if (iso[7] && iso[7].toUpperCase() !== 'Z') {
        const sign = iso[7][0] === '-' ? -1 : 1;
        const digits = iso[7].slice(1).replace(':', '');
        at -= sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4))) * 60000;
      }
      return Number.isFinite(at) && at > 0 ? at : 0;
    }
    const rfc = /(\d{1,2})\.?\s+([a-zäA-ZÄ]{3,9})\.?,?\s+(\d{2,4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*(?:([+-]\d{2}:?\d{2})|([A-Za-z]{1,5}))?/.exec(text);
    if (rfc) {
      const month = MONTHS[rfc[2].toLowerCase()];
      if (month !== undefined) {
        let year = Number(rfc[3]);
        if (year < 100) year += year < 70 ? 2000 : 1900;
        let at = Date.UTC(year, month, Number(rfc[1]), Number(rfc[4] || 0), Number(rfc[5] || 0), Number(rfc[6] || 0));
        let offset = 0;
        if (rfc[7]) {
          const digits = rfc[7].slice(1).replace(':', '');
          offset = (rfc[7][0] === '-' ? -1 : 1) * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4)));
        } else if (rfc[8] && ZONES[rfc[8].toLowerCase()] !== undefined) {
          offset = ZONES[rfc[8].toLowerCase()];
        }
        at -= offset * 60000;
        return Number.isFinite(at) && at > 0 ? at : 0;
      }
    }
    // Numeric German dates: 02.12.2026 (10:00)
    const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(text);
    if (de) {
      const at = Date.UTC(+de[3], +de[2] - 1, +de[1], +(de[4] || 0), +(de[5] || 0));
      return Number.isFinite(at) && at > 0 ? at : 0;
    }
    return 0;
  }

  /* ---------------------------------------------------------------- *
   * Feeds
   * ---------------------------------------------------------------- */

  function absoluteUrl(value, base) {
    const text = cleanLine(value, 2048);
    if (!text) return '';
    try {
      const url = base ? new URL(text, base) : new URL(text);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
      if (url.username || url.password) return '';
      return url.href;
    } catch {
      return '';
    }
  }

  function imageUrl(value, base) {
    const url = absoluteUrl(value, base);
    return url.startsWith('https:') ? url : '';
  }

  function isAudioType(type, url) {
    const kind = String(type || '').toLowerCase();
    if (kind.startsWith('audio/')) return true;
    if (kind.startsWith('video/') || kind.startsWith('image/') || kind.startsWith('text/')) return false;
    if (kind && kind !== 'application/octet-stream' && kind !== 'binary/octet-stream') return false;
    return /\.(mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac|mp4|mpga)(?:$|[?#])/i.test(String(url || '')) || !kind;
  }

  // The best audio file of an RSS item / Atom entry.
  function enclosureOf(node, base) {
    const candidates = [];
    childrenOf(node, 'enclosure').forEach((item) => {
      candidates.push({ url: item.attrs.url, type: item.attrs.type, size: item.attrs.length });
    });
    childrenOf(node, 'link').forEach((item) => {
      if ((item.attrs.rel || '').toLowerCase() === 'enclosure') {
        candidates.push({ url: item.attrs.href, type: item.attrs.type, size: item.attrs.length });
      }
    });
    const media = [];
    childrenOf(node, 'media:content').forEach((item) => media.push(item));
    childrenOf(node, 'media:group').forEach((group) => childrenOf(group, 'media:content').forEach((item) => media.push(item)));
    media.forEach((item) => {
      const medium = (item.attrs.medium || '').toLowerCase();
      if (medium && medium !== 'audio') return;
      candidates.push({ url: item.attrs.url, type: item.attrs.type || (medium === 'audio' ? 'audio/mpeg' : ''), size: item.attrs.filesize, duration: item.attrs.duration });
    });
    const pick = (accept) => {
      for (const candidate of candidates) {
        const url = absoluteUrl(candidate.url, base);
        if (!url || !accept(candidate.type, url)) continue;
        return {
          url,
          type: cleanLine(candidate.type, 60).toLowerCase(),
          size: Math.max(0, Math.round(num(candidate.size))),
          duration: parseDuration(candidate.duration),
        };
      }
      return null;
    };
    // Audio first; a video podcast still plays its sound in the audio element.
    return pick(isAudioType) || pick((type) => /^video\/(mp4|x-m4v|quicktime)$/i.test(String(type || '')));
  }

  function linkOf(node, base) {
    const links = childrenOf(node, 'link');
    for (const item of links) {
      const rel = (item.attrs.rel || 'alternate').toLowerCase();
      if (item.attrs.href && rel === 'alternate') return absoluteUrl(item.attrs.href, base);
    }
    for (const item of links) {
      if (!item.attrs.href) {
        const url = absoluteUrl(textOf(item), base);
        if (url) return url;
      }
    }
    return '';
  }

  function imageOf(node, base) {
    const itunes = child(node, 'itunes:image');
    if (itunes && (itunes.attrs.href || itunes.attrs.url)) {
      const url = imageUrl(itunes.attrs.href || itunes.attrs.url, base);
      if (url) return url;
    }
    const image = child(node, 'image');
    if (image) {
      const url = imageUrl(childText(image, 'url') || image.attrs.href || textOf(image), base);
      if (url) return url;
    }
    const thumb = child(node, 'media:thumbnail');
    if (thumb && thumb.attrs.url) {
      const url = imageUrl(thumb.attrs.url, base);
      if (url) return url;
    }
    const logo = childText(node, 'logo', 'icon');
    return logo ? imageUrl(logo, base) : '';
  }

  function authorOf(node) {
    const owner = child(node, 'itunes:owner');
    const author = child(node, 'author');
    return cleanLine(
      childText(node, 'itunes:author', 'dc:creator', 'googleplay:author') ||
        (author ? childText(author, 'name') || textOf(author) : '') ||
        (owner ? childText(owner, 'itunes:name') : '') ||
        childText(node, 'managingeditor'),
      160
    );
  }

  function episodeOf(node, podcast, base) {
    const enclosure = enclosureOf(node, base);
    if (!enclosure) return null;
    const title = titleText(childText(node, 'title', 'itunes:title'), 300);
    const guid = cleanLine(childText(node, 'guid', 'id'), 500) || enclosure.url;
    const published = parseDate(childText(node, 'pubdate', 'published', 'dc:date', 'updated', 'issued'));
    const rawDescription =
      childText(node, 'itunes:summary') || childText(node, 'description', 'summary') ||
      childText(node, 'content:encoded', 'content') || childText(node, 'itunes:subtitle', 'media:description');
    const kind = cleanLine(childText(node, 'itunes:episodetype'), 20).toLowerCase();
    return {
      id: `pod:${podcast.key}:${hashText(guid)}`,
      guid,
      title: title || cleanLine(enclosure.url.split('/').pop().split('?')[0], 120) || 'Folge',
      published,
      duration: parseDuration(childText(node, 'itunes:duration', 'duration')) || enclosure.duration,
      url: enclosure.url,
      type: enclosure.type,
      size: enclosure.size,
      description: htmlToText(rawDescription, LIMITS.description),
      artwork: imageOf(node, base),
      link: linkOf(node, base),
      season: Math.max(0, Math.round(num(childText(node, 'itunes:season')))),
      number: Math.max(0, Math.round(num(childText(node, 'itunes:episode')))),
      episodeType: ['full', 'trailer', 'bonus'].includes(kind) ? kind : 'full',
    };
  }

  /**
   * RSS 2.0 / RDF / Atom → { ok, podcast, episodes } (newest first, at most
   * LIMITS.episodes). Without a single playable episode `ok` is false.
   */
  function parseFeed(xml, feedUrl) {
    const url = absoluteUrl(feedUrl) || String(feedUrl || '').trim();
    const doc = parseXml(xml);
    const top = findElement(doc, ['rss', 'rdf:rdf', 'feed']);
    if (!top) return { ok: false, error: 'kein-feed', podcast: null, episodes: [] };
    const atom = top.name === 'feed';
    const channel = atom ? top : child(top, 'channel') || top;
    const items = atom
      ? childrenOf(top, 'entry')
      : childrenOf(channel, 'item').concat(channel === top ? [] : childrenOf(top, 'item'));
    const selfLink = childrenOf(channel, 'atom:link').find((item) => (item.attrs.rel || '') === 'self');
    const podcast = {
      key: feedKey(url),
      feedUrl: url,
      title: titleText(childText(channel, 'title', 'itunes:title'), 200) || 'Podcast',
      author: authorOf(channel),
      description: htmlToText(
        childText(channel, 'itunes:summary') || childText(channel, 'description', 'subtitle') || childText(channel, 'itunes:subtitle'),
        LIMITS.podcastDescription
      ),
      artwork: imageOf(channel, url),
      link: linkOf(channel, url),
      language: cleanLine(childText(channel, 'language'), 20).toLowerCase(),
      self: selfLink ? absoluteUrl(selfLink.attrs.href, url) : '',
    };
    const seen = new Set();
    const episodes = [];
    items.forEach((node) => {
      const episode = episodeOf(node, podcast, url);
      if (!episode || seen.has(episode.id)) return;
      seen.add(episode.id);
      episodes.push(episode);
    });
    episodes.sort((a, b) => b.published - a.published);
    const kept = episodes.slice(0, LIMITS.episodes);
    if (!kept.length) return { ok: false, error: 'keine-folgen', podcast, episodes: [] };
    return { ok: true, podcast, episodes: kept, total: episodes.length };
  }

  /* ---------------------------------------------------------------- *
   * Search (iTunes Search API, media=podcast)
   * ---------------------------------------------------------------- */

  function searchUrl(term, country = 'DE', base = 'https://itunes.apple.com/search') {
    const query = cleanLine(term, 100);
    const land = /^[A-Za-z]{2}$/.test(String(country || '')) ? String(country).toUpperCase() : 'DE';
    return `${base}?media=podcast&entity=podcast&limit=${LIMITS.searchResults}&country=${land}&term=${encodeURIComponent(query)}`;
  }

  function fromItunes(json, options = {}) {
    const results = json && Array.isArray(json.results) ? json.results : [];
    const seen = new Set();
    const out = [];
    results.forEach((row) => {
      if (!row || typeof row !== 'object') return;
      if (row.kind && row.kind !== 'podcast') return;
      const feedUrl = feedUrlOk(row.feedUrl, options);
      if (!feedUrl || seen.has(feedUrl)) return;
      seen.add(feedUrl);
      out.push({
        id: String(row.collectionId || row.trackId || hashText(feedUrl)),
        key: feedKey(feedUrl),
        feedUrl,
        title: cleanLine(row.collectionName || row.trackName, 200) || 'Podcast',
        author: cleanLine(row.artistName, 160),
        artwork: imageUrl(row.artworkUrl600 || row.artworkUrl100 || row.artworkUrl60),
        genre: cleanLine(row.primaryGenreName, 60),
        count: Math.max(0, Math.round(num(row.trackCount))),
        latest: parseDate(row.releaseDate),
        link: absoluteUrl(row.collectionViewUrl),
        explicit: row.collectionExplicitness === 'explicit',
      });
    });
    return out.slice(0, LIMITS.searchResults);
  }

  /* ---------------------------------------------------------------- *
   * Episodes as player entries
   * ---------------------------------------------------------------- */

  function episodeEntry(episode, podcast) {
    const show = podcast || {};
    return {
      id: String(episode.id),
      kind: 'podcast',
      source: 'podcast',
      sourceLabel: 'Podcast',
      title: cleanLine(episode.title, 300) || 'Folge',
      artist: cleanLine(show.title || show.author, 200),
      album: '',
      artwork: episode.artwork || show.artwork || '',
      duration: Math.max(0, Math.round(num(episode.duration))),
      url: episode.url,
      link: episode.link || show.link || '',
      feedUrl: String(show.feedUrl || episode.feedUrl || ''),
      published: Math.max(0, num(episode.published)),
    };
  }

  function isEpisode(entry) {
    return Boolean(entry && entry.kind === 'podcast');
  }

  /* ---------------------------------------------------------------- *
   * State
   * ---------------------------------------------------------------- */

  function cleanEntry(raw) {
    if (!raw || typeof raw !== 'object' || raw.kind !== 'podcast' || typeof raw.id !== 'string' || !raw.url) return null;
    const url = absoluteUrl(raw.url);
    if (!url) return null;
    return {
      id: raw.id.slice(0, 120),
      kind: 'podcast',
      source: 'podcast',
      sourceLabel: 'Podcast',
      title: cleanLine(raw.title, 300) || 'Folge',
      artist: cleanLine(raw.artist, 200),
      album: '',
      artwork: imageUrl(raw.artwork),
      duration: Math.max(0, Math.round(num(raw.duration))),
      url,
      link: absoluteUrl(raw.link),
      feedUrl: absoluteUrl(raw.feedUrl),
      published: Math.max(0, num(raw.published)),
    };
  }

  function cleanSub(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const feedUrl = absoluteUrl(raw.feedUrl);
    if (!feedUrl) return null;
    return {
      feedUrl,
      title: cleanLine(raw.title, 200) || 'Podcast',
      author: cleanLine(raw.author, 160),
      artwork: imageUrl(raw.artwork),
      link: absoluteUrl(raw.link),
      addedAt: Math.max(0, num(raw.addedAt)),
      checkedAt: Math.max(0, num(raw.checkedAt)),
      newestAt: Math.max(0, num(raw.newestAt)),
      error: cleanLine(raw.error, 160),
    };
  }

  function normalizeSpeed(value) {
    const n = num(value);
    if (!n) return 1;
    let best = 1;
    SPEEDS.forEach((speed) => {
      if (Math.abs(speed - n) < Math.abs(best - n)) best = speed;
    });
    return best;
  }

  function nextSpeed(value) {
    const at = SPEEDS.indexOf(normalizeSpeed(value));
    return SPEEDS[(at + 1) % SPEEDS.length];
  }

  function speedLabel(value) {
    const speed = normalizeSpeed(value);
    return `${String(speed).replace('.', ',')}×`;
  }

  function emptyState() {
    return { subs: [], progress: {}, inbox: [], checkedAt: 0, speed: 1, sort: 'newest' };
  }

  function normalizeState(raw) {
    const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const subs = [];
    const feeds = new Set();
    (Array.isArray(input.subs) ? input.subs : []).forEach((item) => {
      const sub = cleanSub(item);
      if (!sub || feeds.has(sub.feedUrl) || subs.length >= LIMITS.subs) return;
      feeds.add(sub.feedUrl);
      subs.push(sub);
    });

    const rows = [];
    const progress = input.progress && typeof input.progress === 'object' ? input.progress : {};
    Object.keys(progress).forEach((id) => {
      const row = progress[id];
      if (!row || typeof row !== 'object' || typeof id !== 'string' || id.length > 120) return;
      const duration = Math.max(0, num(row.duration));
      const done = row.done === true;
      const pos = Math.max(0, Math.min(duration || Infinity, num(row.pos)));
      if (!done && pos < RULES.minPos) return;
      const entry = done ? null : cleanEntry(row.entry);
      rows.push([id, { pos, duration, at: Math.max(0, num(row.at)), done, ...(entry ? { entry } : {}) }]);
    });
    rows.sort((a, b) => b[1].at - a[1].at);
    const cleanProgress = {};
    rows.slice(0, LIMITS.progress).forEach(([id, row]) => {
      cleanProgress[id] = row;
    });

    const inbox = [];
    const inboxIds = new Set();
    (Array.isArray(input.inbox) ? input.inbox : []).forEach((item) => {
      const entry = cleanEntry(item);
      if (!entry || inboxIds.has(entry.id) || !feeds.has(entry.feedUrl)) return;
      inboxIds.add(entry.id);
      inbox.push(Object.assign(entry, { foundAt: Math.max(0, num(item.foundAt)) }));
    });
    inbox.sort((a, b) => b.published - a.published);

    return {
      subs,
      progress: cleanProgress,
      inbox: inbox.slice(0, LIMITS.inbox),
      checkedAt: Math.max(0, num(input.checkedAt)),
      speed: normalizeSpeed(input.speed),
      sort: SORTS.includes(input.sort) ? input.sort : 'newest',
    };
  }

  function findSub(state, feedUrl) {
    const url = String(feedUrl || '');
    return (state && Array.isArray(state.subs) ? state.subs : []).find((sub) => sub.feedUrl === url) || null;
  }

  function isSubscribed(state, feedUrl) {
    return Boolean(findSub(state, feedUrl));
  }

  function newestOf(episodes) {
    return (Array.isArray(episodes) ? episodes : []).reduce((max, item) => Math.max(max, num(item && item.published)), 0);
  }

  /** Subscribe: what the feed has now is not "new" – only what comes later. */
  function subscribe(state, podcast, episodes, now = Date.now()) {
    const base = normalizeState(state);
    const sub = cleanSub({
      feedUrl: podcast && podcast.feedUrl,
      title: podcast && podcast.title,
      author: podcast && podcast.author,
      artwork: podcast && podcast.artwork,
      link: podcast && podcast.link,
      addedAt: now,
      checkedAt: now,
      newestAt: newestOf(episodes),
    });
    if (!sub || base.subs.some((item) => item.feedUrl === sub.feedUrl) || base.subs.length >= LIMITS.subs) return base;
    base.subs.unshift(sub);
    return base;
  }

  function unsubscribe(state, feedUrl) {
    const base = normalizeState(state);
    base.subs = base.subs.filter((sub) => sub.feedUrl !== feedUrl);
    base.inbox = base.inbox.filter((entry) => entry.feedUrl !== feedUrl);
    return base;
  }

  /** Is a check due? On start unless one ran in the last 30 min; later every 4 h. */
  function checkDue(state, now = Date.now(), options = {}) {
    const base = state && typeof state === 'object' ? state : {};
    if (!Array.isArray(base.subs) || !base.subs.length) return false;
    const gap = options.startup ? RULES.startupGap : RULES.checkGap;
    return now - num(base.checkedAt) >= gap;
  }

  /** Episodes newer than the last known one, from the last 30 days, not played yet. */
  function newEpisodes(sub, episodes, state, now = Date.now()) {
    if (!sub) return [];
    const since = Math.max(num(sub.newestAt), 0);
    return (Array.isArray(episodes) ? episodes : []).filter(
      (episode) =>
        episode &&
        num(episode.published) > since &&
        now - num(episode.published) <= RULES.newDays * DAY &&
        !isPlayed(state, episode.id)
    );
  }

  /**
   * Result of one feed check: new episodes go into the inbox, the
   * subscription remembers the newest date (and fresh title/cover).
   * Returns { state, added } – `added` are player entries.
   */
  function applyCheck(state, feedUrl, result, now = Date.now()) {
    const base = normalizeState(state);
    const sub = base.subs.find((item) => item.feedUrl === feedUrl);
    if (!sub) return { state: base, added: [] };
    sub.checkedAt = now;
    if (!result || !result.ok) {
      sub.error = cleanLine((result && result.error) || 'Feed nicht erreichbar', 160);
      return { state: base, added: [] };
    }
    sub.error = '';
    const podcast = Object.assign({}, result.podcast || {}, { feedUrl });
    if (podcast.title && podcast.title !== 'Podcast') sub.title = cleanLine(podcast.title, 200);
    if (podcast.author) sub.author = cleanLine(podcast.author, 160);
    if (podcast.artwork) sub.artwork = imageUrl(podcast.artwork) || sub.artwork;
    const fresh = newEpisodes(sub, result.episodes, base, now);
    const known = new Set(base.inbox.map((entry) => entry.id));
    const added = [];
    fresh.forEach((episode) => {
      if (known.has(episode.id)) return;
      const entry = Object.assign(episodeEntry(episode, { ...podcast, title: sub.title, artwork: sub.artwork }), { foundAt: now });
      known.add(entry.id);
      base.inbox.push(entry);
      added.push(entry);
    });
    sub.newestAt = Math.max(sub.newestAt, newestOf(result.episodes));
    base.inbox.sort((a, b) => b.published - a.published);
    base.inbox = base.inbox.slice(0, LIMITS.inbox);
    return { state: base, added };
  }

  /** Inbox without played, unsubscribed or old episodes. */
  function prune(state, now = Date.now()) {
    const base = normalizeState(state);
    const feeds = new Set(base.subs.map((sub) => sub.feedUrl));
    base.inbox = base.inbox.filter(
      (entry) =>
        feeds.has(entry.feedUrl) &&
        !isPlayed(base, entry.id) &&
        now - (num(entry.foundAt) || num(entry.published)) <= RULES.inboxDays * DAY
    );
    return base;
  }

  function dismissInbox(state, id) {
    const base = normalizeState(state);
    base.inbox = id ? base.inbox.filter((entry) => entry.id !== id) : [];
    return base;
  }

  /* ---------------------------------------------------------------- *
   * Progress: continue listening, "played", next episode
   * ---------------------------------------------------------------- */

  function tailOf(duration) {
    const total = num(duration);
    return Math.min(RULES.tailMax, Math.max(2, total * RULES.tailShare));
  }

  /** Has `pos` reached the end (outro included)? */
  function reachedEnd(pos, duration) {
    const total = num(duration);
    return total > 0 && num(pos) >= total - tailOf(total);
  }

  function progressOf(state, id) {
    const row = state && state.progress && state.progress[id];
    if (!row) return { pos: 0, duration: 0, done: false, percent: 0, started: false };
    const percent = row.done ? 100 : row.duration ? Math.max(0, Math.min(99, Math.round((row.pos / row.duration) * 100))) : 0;
    return { pos: num(row.pos), duration: num(row.duration), done: row.done === true, percent, started: !row.done && num(row.pos) >= RULES.minPos };
  }

  function isPlayed(state, id) {
    return Boolean(state && state.progress && state.progress[id] && state.progress[id].done === true);
  }

  function trimProgress(progress) {
    const ids = Object.keys(progress);
    if (ids.length <= LIMITS.progress) return progress;
    ids
      .sort((a, b) => num(progress[b].at) - num(progress[a].at))
      .slice(LIMITS.progress)
      .forEach((id) => delete progress[id]);
    return progress;
  }

  /**
   * Remember where an episode stands. Reaching the end marks it as played;
   * positions in the first 15 s are not kept (unless it was played before).
   */
  function remember(state, entry, pos, duration, now = Date.now()) {
    const base = normalizeState(state);
    if (!isEpisode(entry) || !entry.id) return base;
    const total = num(duration) || num(entry.duration);
    const at = Math.max(0, num(pos));
    const old = base.progress[entry.id];
    if (total > 0 && reachedEnd(at, total)) {
      base.progress[entry.id] = { pos: total, duration: total, at: now, done: true };
    } else if (at >= RULES.minPos) {
      const clean = cleanEntry(entry);
      base.progress[entry.id] = { pos: at, duration: total, at: now, done: false, ...(clean ? { entry: clean } : {}) };
    } else if (old && !old.done) {
      delete base.progress[entry.id];
    }
    base.progress = trimProgress(base.progress);
    return base;
  }

  function markPlayed(state, entry, played = true, now = Date.now()) {
    const base = normalizeState(state);
    const id = typeof entry === 'string' ? entry : entry && entry.id;
    if (!id) return base;
    if (played) {
      const total = num((base.progress[id] && base.progress[id].duration) || (entry && entry.duration));
      base.progress[id] = { pos: total, duration: total, at: now, done: true };
      base.inbox = base.inbox.filter((item) => item.id !== id);
    } else {
      delete base.progress[id];
    }
    base.progress = trimProgress(base.progress);
    return base;
  }

  /** Where to continue (a few seconds earlier, for context), or 0. */
  function resumePoint(state, id, duration) {
    const row = state && state.progress && state.progress[id];
    if (!row || row.done) return 0;
    const total = num(duration) || num(row.duration);
    const pos = num(row.pos);
    if (pos < RULES.minPos) return 0;
    if (total > 0 && reachedEnd(pos, total)) return 0;
    return Math.max(0, Math.round((pos - RULES.rewind) * 10) / 10);
  }

  /** Started, unfinished episodes (newest activity first) as entries with progress. */
  function inProgress(state, limit = LIMITS.inProgress) {
    const progress = state && state.progress ? state.progress : {};
    return Object.keys(progress)
      .map((id) => ({ id, row: progress[id] }))
      .filter(({ row }) => row && !row.done && row.entry && num(row.pos) >= RULES.minPos)
      .sort((a, b) => num(b.row.at) - num(a.row.at))
      .slice(0, limit)
      .map(({ id, row }) => ({
        entry: row.entry,
        pos: num(row.pos),
        duration: num(row.duration),
        percent: progressOf(state, id).percent,
      }));
  }

  /**
   * What plays after an episode: the next newer, unplayed episode of the
   * same podcast – never music. null = stop.
   */
  function nextEpisode(episodes, current, state) {
    if (!current) return null;
    const list = (Array.isArray(episodes) ? episodes : [])
      .filter((item) => item && item.id && item.url)
      .slice()
      .sort((a, b) => num(a.published) - num(b.published));
    const at = list.findIndex((item) => item.id === current.id);
    if (at < 0) return null;
    for (let i = at + 1; i < list.length; i += 1) {
      if (!isPlayed(state, list[i].id)) return list[i];
    }
    return null;
  }

  function sortEpisodes(episodes, sort = 'newest', state = null) {
    const list = (Array.isArray(episodes) ? episodes : []).slice();
    const newest = (a, b) => num(b.published) - num(a.published);
    if (sort === 'oldest') return list.sort((a, b) => num(a.published) - num(b.published));
    if (sort === 'unplayed') {
      return list.sort((a, b) => Number(isPlayed(state, a.id)) - Number(isPlayed(state, b.id)) || newest(a, b));
    }
    return list.sort(newest);
  }

  /* ---------------------------------------------------------------- *
   * Backup
   * ---------------------------------------------------------------- */

  /** Import adds: subscriptions are joined, the newer progress wins. */
  function merge(mine, theirs) {
    const base = normalizeState(mine);
    const other = normalizeState(theirs);
    let subs = 0;
    other.subs.forEach((sub) => {
      if (base.subs.some((item) => item.feedUrl === sub.feedUrl) || base.subs.length >= LIMITS.subs) return;
      base.subs.push(sub);
      subs += 1;
    });
    let progress = 0;
    Object.keys(other.progress).forEach((id) => {
      const row = other.progress[id];
      const own = base.progress[id];
      if (own && num(own.at) >= num(row.at)) return;
      base.progress[id] = row;
      progress += 1;
    });
    base.progress = trimProgress(base.progress);
    const known = new Set(base.inbox.map((entry) => entry.id));
    other.inbox.forEach((entry) => {
      if (!known.has(entry.id)) base.inbox.push(entry);
    });
    const merged = normalizeState(base);
    return { state: merged, counts: { subs, progress } };
  }

  function dateLabel(published, locale = 'de-DE', now = Date.now()) {
    const at = num(published);
    if (!at) return '';
    const date = new Date(at);
    const sameYear = new Date(now).getUTCFullYear() === date.getUTCFullYear();
    try {
      return date.toLocaleDateString(locale, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return date.toISOString().slice(0, 10);
    }
  }

  const api = {
    LIMITS,
    RULES,
    SPEEDS,
    SORTS,
    hashText,
    feedKey,
    isPrivateHost,
    feedUrlOk,
    candidateUrls,
    decodeEntities,
    parseXml,
    detectEncoding,
    htmlToText,
    titleText,
    shortText,
    parseDuration,
    parseDate,
    parseFeed,
    searchUrl,
    fromItunes,
    episodeEntry,
    isEpisode,
    normalizeSpeed,
    nextSpeed,
    speedLabel,
    emptyState,
    normalizeState,
    findSub,
    isSubscribed,
    subscribe,
    unsubscribe,
    checkDue,
    newEpisodes,
    applyCheck,
    prune,
    dismissInbox,
    reachedEnd,
    progressOf,
    isPlayed,
    remember,
    markPlayed,
    resumePoint,
    inProgress,
    nextEpisode,
    sortEpisodes,
    merge,
    dateLabel,
  };

  if (typeof window !== 'undefined') window.CMPodcasts = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
