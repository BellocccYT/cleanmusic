'use strict';

/**
 * Songtext-Abgleich (2.13.0) – window.CMLyricsMatch.
 *
 * LRCLIB findet Songtexte absichtlich großzügig: Eine Suche nach „One More
 * Time“ liefert auch eine 202-Sekunden-Fassung von einem Cover-Album, und
 * `/api/get` gibt einfach den Datensatz zurück, dessen Dauer am nächsten liegt.
 * Landet der falsche Datensatz in der App, stimmen Text **und** Zeitmarken
 * nicht – genau das „passt nicht zum Song“-Gefühl.
 *
 * Dieses Modul entscheidet anhand der Metadaten (Titel, Artist, Album, Dauer,
 * synchron/Instrumental), welcher Datensatz zu dem Titel gehört, der gerade
 * läuft. Es hört nichts ab, greift auf kein Netzwerk und kein DOM zu; main.js,
 * web/bridge.js und mobile/src/native.js nutzen dieselben Regeln, damit alle
 * drei Plattformen denselben Datensatz wählen.
 *
 * Test: test/lyrics-match.test.js
 */
(function () {
  const LIMITS = Object.freeze({
    queries: 2, // Anfragen an LRCLIB je Titel (genau + eine Suche, selten zwei)
    weakScore: 70, // darunter: nur ein Notnagel, die Zeilen sind unsicher
    closeSeconds: 2.5, // „gleiche Aufnahme“-Toleranz für die Dauer
    farSeconds: 60, // größerer Abstand: sicher eine andere Fassung
    farRatio: 0.3, // … oder mehr als 30 % der Titeldauer
  });

  // Zusatzwörter, die eine andere Fassung markieren. Der Wert ist der Abzug,
  // wenn der laufende Titel dieses Wort *nicht* selbst trägt.
  const VERSION_WORDS = [
    ['in the style of', 90],
    ['made famous', 90],
    ['originally performed', 80],
    ['karaoke', 80],
    ['tribute', 80],
    ['lullaby', 70],
    ['nightcore', 55],
    ['8d audio', 45],
    ['sped up', 45],
    ['8 bit', 45],
    ['cover', 45],
    ['instrumental', 40],
    ['slowed', 35],
    ['reverb', 30],
    ['8d', 30],
    ['live', 18],
    ['remix', 18],
    ['orchestral', 18],
    ['unplugged', 16],
    ['acoustic', 12],
    ['extended', 12],
    ['demo', 12],
    ['piano', 12],
    ['edit', 6],
    ['mono', 6],
    ['mix', 4],
    ['anniversary', 4],
    ['stereo', 3],
    ['deluxe', 3],
    ['remastered', 2],
    ['remaster', 2],
  ];

  // Fassungen, die nie als Ersatz taugen (Karaoke, Tribut, „im Stil von“ …).
  const HARD_WORDS = new Set([
    'in the style of',
    'made famous',
    'originally performed',
    'karaoke',
    'tribute',
    'lullaby',
    'nightcore',
    '8d audio',
    'sped up',
    '8 bit',
  ]);

  // Läuft ein Remix/eine Akustikfassung, ist die Studioversion die falsche
  // Aufnahme – auch wenn Titel und Länge zufällig passen.
  const REVERSE_WORDS = new Set(['remix', 'acoustic', 'unplugged', 'instrumental', 'orchestral', 'extended', 'demo']);
  const REVERSE_PENALTY = 25;

  const VERSION_PENALTY = new Map(VERSION_WORDS);

  function trimText(value, max = 300) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  // Accents and case do not matter (“Beyoncé” = “Beyonce”).
  function fold(value) {
    return String(value == null ? '' : value)
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase();
  }

  // Words in any script – Japanese titles keep their characters as one word.
  function words(value) {
    const text = fold(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return text ? text.split(' ') : [];
  }

  // “The Beatles” = “Beatles”.
  function nameKey(value) {
    const list = words(value);
    if (list.length > 1 && list[0] === 'the') list.shift();
    return list.join(' ');
  }

  function unique(list) {
    const seen = new Set();
    const out = [];
    (Array.isArray(list) ? list : []).forEach((value) => {
      if (!value || seen.has(value)) return;
      seen.add(value);
      out.push(value);
    });
    return out;
  }

  function versionMarkers(value) {
    const padded = ` ${words(value).join(' ')} `;
    const found = new Set();
    VERSION_WORDS.forEach(([phrase]) => {
      if (padded.includes(` ${phrase} `)) found.add(phrase);
    });
    return found;
  }

  function penaltyOf(marker) {
    return VERSION_PENALTY.has(marker) ? VERSION_PENALTY.get(marker) : 10;
  }

  // “Daft Punk - Topic”, “Daft PunkVEVO”, “Daft Punk; The Weeknd” → “Daft Punk”.
  function cleanArtist(value) {
    let text = trimText(value, 200);
    if (!text) return '';
    text = text.replace(/\s*[-–—|]\s*(?:topic|official|vevo|music|records|channel)\s*$/i, ' ');
    text = text.replace(/(?:vevo|official)$/i, ' ');
    text = text.split(/\s*[,;/]\s*|\s+(?:feat\.?|ft\.?|featuring|vs\.?)\s+/i)[0] || '';
    return trimText(text, 120);
  }

  // Brackets, “feat.”, “| Official Video” and trailing video words never
  // belong to the song title. The words themselves stay in the version check,
  // so “(Live)” is still recognised as a live version.
  function baseTitle(value) {
    return trimText(value, 300)
      .replace(/\s*[([{][^)\]}]*[)\]}]\s*/g, ' ')
      .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, ' ')
      .replace(/\s*[|•]\s*.*$/g, ' ')
      .replace(
        /\s*[-–—]\s*(?:official\s+)?(?:music\s+)?(?:video|videoclip|audio|lyrics?|lyric\s*video|visuali[sz]er|hd|hq|4k|mv|m\/v)\s*$/i,
        ' '
      )
      .replace(/\s+(?:official|lyric|music)\s+(?:video|audio)\s*$/i, ' ')
      .replace(/\s*[-–—]\s*(?:official|hd|hq|4k)\s*$/i, ' ')
      .replace(/[“”„"'`´]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–—]+|[\s\-–—]+$/g, '');
  }

  /**
   * Title variants, best first. A video title often carries the artist
   * (“Daft Punk - One More Time”); with a known artist the prefix goes away,
   * without one both sides of the dash stay as candidates.
   */
  function titleVariants(value, artist = '') {
    const cleaned = baseTitle(value);
    if (!cleaned) return [];
    const segments = cleaned
      .split(/\s+[-–—]\s+/)
      .map((part) => part.trim())
      .filter(Boolean);
    const artistKey = nameKey(cleanArtist(artist));
    let rest = segments;
    if (segments.length > 1 && artistKey) {
      const firstKey = nameKey(segments[0]);
      if (firstKey && (firstKey === artistKey || firstKey.endsWith(artistKey) || artistKey.endsWith(firstKey))) {
        rest = segments.slice(1);
      }
    }
    const list = [rest.join(' - ')];
    if (rest.length > 1) {
      list.push(rest[0]);
      list.push(rest.slice(1).join(' - '));
    } else if (segments.length > 1) {
      // No artist to compare: the song title is usually behind the dash.
      list.push(segments[segments.length - 1]);
      list.push(segments[0]);
    }
    return unique(list.map((part) => part.trim()).filter(Boolean));
  }

  /** The cleaned title of the playing track (best variant). */
  function cleanTitle(value, artist = '') {
    const list = titleVariants(value, artist);
    return list[0] || '';
  }

  /** Normalised description of the title that is playing. */
  function wantedOf(input) {
    const source = input && typeof input === 'object' ? input : {};
    const rawTitle = trimText(source.title, 300);
    const artist = cleanArtist(source.artist);
    const album = trimText(source.album, 200);
    const duration = Math.round(Number(source.duration) || 0);
    const variants = titleVariants(rawTitle, artist);
    const titleWords = unique(variants.flatMap((variant) => words(variant)));
    return {
      rawTitle,
      title: variants[0] || '',
      variants,
      titleWords,
      artist,
      artistKey: nameKey(artist),
      album,
      duration,
      versions: versionMarkers(`${rawTitle} ${album}`),
    };
  }

  /** Normalised description of one LRCLIB record. */
  function candidateOf(entry) {
    const source = entry && typeof entry === 'object' ? entry : {};
    const title = trimText(source.trackName || source.name, 300);
    const artist = trimText(source.artistName, 200);
    const album = trimText(source.albumName, 200);
    return {
      title,
      artist,
      album,
      duration: Math.round(Number(source.duration) || 0),
      synced: Boolean(source.syncedLyrics),
      wordSync: Boolean(source.hasWordSync),
      instrumental: Boolean(source.instrumental),
      variants: titleVariants(title, artist),
      versions: versionMarkers(`${title} ${album}`),
      artistKey: nameKey(cleanArtist(artist)),
    };
  }

  // 0 … 100. Both title variants are tried so “Artist - Song” matches “Song”.
  function titlePoints(wanted, cand) {
    const wantedList = wanted.variants.map(words).filter((list) => list.length);
    const candList = cand.variants.map(words).filter((list) => list.length);
    let best = 0;
    wantedList.forEach((want) => {
      const wantSet = new Set(want);
      candList.forEach((have) => {
        if (want.join(' ') === have.join(' ')) {
          best = 100;
          return;
        }
        const haveSet = new Set(have);
        let shared = 0;
        wantSet.forEach((word) => {
          if (haveSet.has(word)) shared += 1;
        });
        if (!shared) return;
        const cover = shared / wantSet.size;
        const back = shared / haveSet.size;
        if (cover < 0.5) return;
        best = Math.max(best, Math.round(100 * (cover * 0.72 + back * 0.28)));
      });
    });
    return best;
  }

  // “Calvin Harris & Dua Lipa”, “Simon and Garfunkel”, “A feat. B”.
  function artistHalves(value) {
    return String(value == null ? '' : value)
      .split(/\s*[,;/]\s*|\s+(?:&|\+|and|und|vs\.?|x)\s+/i)
      .map((part) => nameKey(part))
      .filter(Boolean);
  }

  // -60 … 40. A channel name is not an artist – when the artist is credited in
  // the title instead, that is neither a bonus nor a penalty.
  function artistPoints(wanted, cand) {
    if (!wanted.artistKey) return 0;
    if (!cand.artistKey) return -12;
    if (cand.artistKey === wanted.artistKey) return 40;
    const wantedHalves = artistHalves(wanted.artist);
    const candHalves = artistHalves(cand.artist);
    if (wantedHalves.includes(cand.artistKey) || candHalves.includes(wanted.artistKey)) return 22;
    const candWords = cand.artistKey.split(' ');
    if (candWords.length && candWords.every((word) => wanted.titleWords.includes(word))) return 0;
    if (candHalves.some((half) => half && wanted.titleWords.includes(half))) return 0;
    return -60;
  }

  // -60 … 30. The same length is the strongest hint that it is the same edit.
  function durationPoints(gap) {
    if (gap < 0) return 0;
    if (gap <= LIMITS.closeSeconds) return 30;
    if (gap <= 5) return 22;
    if (gap <= 10) return 10;
    if (gap <= 20) return -8;
    if (gap <= 45) return -25;
    return -60;
  }

  function albumPoints(wanted, cand) {
    const want = new Set(words(wanted.album));
    const have = new Set(words(cand.album));
    if (!want.size || !have.size) return 0;
    let shared = 0;
    want.forEach((word) => {
      if (have.has(word)) shared += 1;
    });
    return shared / want.size >= 0.5 ? 4 : 0;
  }

  /**
   * How well one LRCLIB record fits the playing title. Always an object when
   * the title overlaps at all, `reject` names the reason when it must not be
   * used (karaoke, wrong length …).
   */
  function evaluate(entry, wanted) {
    const cand = candidateOf(entry);
    const title = titlePoints(wanted, cand);
    if (!title) return null;
    const gap = wanted.duration && cand.duration ? Math.abs(wanted.duration - cand.duration) : -1;
    const artist = artistPoints(wanted, cand);
    let score = title + artist + durationPoints(gap);
    if (cand.synced) score += 16;
    if (cand.wordSync) score += 2;
    score += albumPoints(wanted, cand);

    const extra = [];
    let reject = '';
    cand.versions.forEach((marker) => {
      if (wanted.versions.has(marker)) score += 10;
      else {
        score -= penaltyOf(marker);
        extra.push(marker);
        if (HARD_WORDS.has(marker) && !reject) reject = marker;
      }
    });
    wanted.versions.forEach((marker) => {
      if (REVERSE_WORDS.has(marker) && !cand.versions.has(marker)) score -= REVERSE_PENALTY;
    });
    if (cand.instrumental && !wanted.versions.has('instrumental')) {
      score -= 140;
      if (!reject) reject = 'instrumental';
    }
    // A record that is minutes longer or shorter is a different edit – its
    // time stamps would be useless even if the words are the same.
    if (gap >= 0) {
      const far = Math.max(LIMITS.farSeconds, Math.round(wanted.duration * LIMITS.farRatio));
      if (gap > far && !reject) reject = 'duration';
    }
    return { entry, cand, title, artist, gap, score, versions: extra, reject };
  }

  /**
   * All evaluated records, best first: usable ones by score, then the closest
   * duration; rejected ones (karaoke, wrong length) go to the end.
   */
  function rank(list, wanted) {
    const subject = wanted || wantedOf({});
    const rows = [];
    (Array.isArray(list) ? list : []).forEach((entry) => {
      const row = evaluate(entry, subject);
      if (row) rows.push(row);
    });
    const gapKey = (row) => (row.gap < 0 ? 1e9 : row.gap);
    rows.sort((a, b) => {
      if (Boolean(a.reject) !== Boolean(b.reject)) return a.reject ? 1 : -1;
      if (b.score !== a.score) return b.score - a.score;
      return gapKey(a) - gapKey(b);
    });
    return rows;
  }

  /**
   * The record that should be shown. `weak` says the fit is only a guess,
   * `instrumental` says a title-matching record is explicitly instrumental
   * (better than asking the second database for lyrics that do not exist).
   */
  function pickBest(list, wanted) {
    const rows = rank(list, wanted);
    const usable = rows.filter((row) => !row.reject);
    const best = usable[0] || null;
    return {
      best,
      rows,
      weak: !best || best.score < LIMITS.weakScore,
      instrumental: rows.some((row) => row.cand.instrumental && row.title >= 50),
    };
  }

  /**
   * LRCLIB requests, cheapest first. With an artist the exact title/artist
   * search comes first, then the free-text search; without one only the
   * free-text search makes sense.
   */
  function queries(wanted) {
    const subject = wanted || wantedOf({});
    const artist = subject.artist || '';
    const out = [];
    const seen = new Set();
    const add = (params) => {
      const clean = Object.keys(params).reduce((acc, key) => {
        if (params[key]) acc[key] = params[key];
        return acc;
      }, {});
      if (!Object.keys(clean).length) return;
      const key = JSON.stringify(clean);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(clean);
    };
    const first = subject.variants[0];
    const second = subject.variants[1];
    if (first && artist) add({ track_name: first, artist_name: artist });
    if (first) add({ q: [artist, first].filter(Boolean).join(' ') });
    if (second && second !== first) add({ q: [artist, second].filter(Boolean).join(' ') });
    return out.slice(0, LIMITS.queries);
  }

  const api = {
    LIMITS,
    VERSION_WORDS,
    value: 'lyrics-match-1',
    trimText,
    fold,
    words,
    nameKey,
    cleanArtist,
    baseTitle,
    cleanTitle,
    titleVariants,
    versionMarkers,
    wantedOf,
    wanted: wantedOf,
    candidateOf,
    titlePoints,
    artistPoints,
    durationPoints,
    evaluate,
    rank,
    pickBest,
    queries,
  };

  if (typeof window !== 'undefined') window.CMLyricsMatch = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
