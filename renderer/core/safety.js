'use strict';

/**
 * Safety net for everything CleanMusic keeps in localStorage (2.18.1) –
 * window.CMSafety, also required by main.js.
 *
 * Why: Chromium throws its local storage away and starts an empty one when it
 * cannot write any more (e.g. the drive was full). Listening time, history and
 * achievements were gone after the next start.
 *
 * How: the desktop app writes a daily snapshot of all cleanmusic.* keys to
 * <userData>/backups/auto-YYYY-MM-DD.json. A marker key tells a storage that
 * was created anew from one that simply has little data. Restoring happens
 * here, before app.js reads anything: it joins the snapshot with the current
 * data and never throws anything away (larger counters win, lists are joined).
 *
 * Pure apart from applyPending(), tested in test/safety.test.js.
 */
(function () {
  const KEY = 'cleanmusic.safety.v1'; // { id, at, ignore, pending, restored }
  const PREFIX = 'cleanmusic.';
  const KEEP = 7;
  const NAME_RE = /^auto-\d{4}-\d{2}-\d{2}\.json$/;
  const LIMITS = {
    checkMs: 10 * 60 * 1000, // how often the app looks (storage, free space)
    saveMs: 60 * 60 * 1000, // how often today's snapshot is refreshed
    lowDisk: 500 * 1024 * 1024, // below this CleanMusic warns
    minSecs: 600, // listening time that counts as "there was something"
    bytes: 60 * 1024 * 1024,
  };

  const key = (name, version = 1) => `${PREFIX}${name}.v${version}`;
  // Never part of a snapshot: the marker itself, caches that refill themselves
  // and bookkeeping that would be wrong later (old sync state could delete).
  const SKIP = new Set([
    KEY,
    key('sync'),
    key('syncpeers'), // comes back from the account
    key('room'),
    key('quarantine'),
    key('ovcache'),
    `${PREFIX}schema.snapshot.v1`,
  ]);
  // Part of the snapshot (needed to upgrade it), but never written back.
  const CURRENT_WINS = new Set([key('schema'), key('seenversion')]);

  function parse(raw) {
    if (typeof raw !== 'string' || !raw) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  }

  const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const list = (value) => (Array.isArray(value) ? value : []);
  const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

  /** Raw text of every cleanmusic.* key that belongs into a snapshot. */
  function collect(storage) {
    const keys = {};
    if (!storage) return keys;
    for (let index = 0; index < storage.length; index += 1) {
      const name = storage.key(index);
      if (typeof name !== 'string' || !name.startsWith(PREFIX) || SKIP.has(name)) continue;
      const raw = storage.getItem(name);
      if (typeof raw === 'string') keys[name] = raw;
    }
    return keys;
  }

  function summary(keys) {
    const source = keys || {};
    const months = (parse(source[key('stats')]) || {}).months;
    const collection = parse(source[key('collection')]) || {};
    const playlists = list(collection.playlists);
    const unlocked = (parse(source[key('achievements')]) || {}).unlocked;
    let secs = 0;
    let plays = 0;
    Object.values(isObject(months) ? months : {}).forEach((bucket) => {
      secs += num(bucket && bucket.secs);
      plays += num(bucket && bucket.plays);
    });
    return {
      secs: Math.round(secs),
      plays: Math.round(plays),
      history: list(parse(source[key('history')])).length,
      favorites: list(collection.favorites).length,
      playlists: playlists.length,
      tracks: playlists.reduce((sum, playlist) => sum + list(playlist && playlist.items).length, 0),
      awards: Array.isArray(unlocked) ? unlocked.length : Object.keys(isObject(unlocked) ? unlocked : {}).length,
    };
  }

  const items = (row) => num(row.favorites) + num(row.tracks) + num(row.history);

  function hasData(row) {
    return Boolean(row) && (num(row.secs) >= 60 || items(row) > 0);
  }

  // Listening time only ever grows, so half of it missing is never the user's doing.
  function shrunk(before, now) {
    return num(before && before.secs) >= LIMITS.minSecs && num(now && now.secs) < num(before.secs) * 0.5;
  }

  function richest(rows) {
    return rows
      .slice()
      .sort((a, b) => num(b.summary.secs) - num(a.summary.secs) || items(b.summary) - items(a.summary) || num(b.at) - num(a.at))[0] || null;
  }

  /**
   * The snapshot worth offering, or null when nothing is missing.
   * marker: parsed KEY value or null, now: summary of the current data,
   * rows: [{ name, at, summary }].
   */
  function lossOf({ marker, now, rows }) {
    const ignore = num(marker && marker.ignore);
    const usable = list(rows).filter((row) => row && num(row.at) > ignore && hasData(row.summary));
    const best = richest(usable);
    if (!best) return null;
    const current = now || {};
    const known = Boolean(marker && marker.id);
    const missing = known
      ? shrunk(best.summary, current)
      : ['secs', 'history', 'favorites', 'tracks'].some((field) => num(current[field]) < num(best.summary[field]));
    if (!missing) return null;
    // Newest one that still has the listening time.
    return usable
      .filter((row) => !shrunk(best.summary, row.summary))
      .sort((a, b) => num(b.at) - num(a.at))[0];
  }

  /** File names to delete: keep the newest `keep` and always the richest one. */
  function prune(rows, keep = KEEP) {
    const known = list(rows).filter((row) => row && NAME_RE.test(row.name));
    const best = richest(known.map((row) => Object.assign({}, row, { summary: row.summary || {} })));
    return known
      .slice()
      .sort((a, b) => (a.name < b.name ? 1 : -1))
      .slice(keep)
      .filter((row) => !best || row.name !== best.name)
      .map((row) => row.name);
  }

  function fileName(date) {
    const at = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
    const two = (value) => String(value).padStart(2, '0');
    return `auto-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}.json`;
  }

  /** Snapshot text. `summary` stands before `keys`, so a list only reads the head. */
  function build(storage, info = {}) {
    const keys = collect(storage);
    const facts = summary(keys);
    const schema = num((parse(keys[key('schema')]) || {}).version);
    const text = JSON.stringify({
      app: 'CleanMusic',
      kind: 'snapshot',
      format: 1,
      at: num(info.now) || Date.now(),
      version: String(info.version || ''),
      schema,
      summary: facts,
      keys,
    });
    return { text, summary: facts };
  }

  /** Reads the facts from the first bytes of a snapshot file. */
  function readHead(text) {
    const end = String(text || '').indexOf(',"keys":');
    const head = end > 0 ? parse(`${text.slice(0, end)}}`) : undefined;
    if (!isObject(head) || head.kind !== 'snapshot' || !isObject(head.summary)) return null;
    return { at: num(head.at), version: String(head.version || ''), schema: num(head.schema), summary: head.summary };
  }

  function check(data, schemaVersion) {
    if (!isObject(data) || data.app !== 'CleanMusic' || data.kind !== 'snapshot' || !isObject(data.keys)) {
      return { ok: false, error: 'invalid' };
    }
    if (num(data.schema) > num(schemaVersion)) return { ok: false, error: 'newer' };
    return { ok: true };
  }

  /* --- Joining two states -------------------------------------------- */

  const module_ = (name, file) => {
    if (typeof window !== 'undefined' && window[name]) return window[name];
    return typeof require === 'function' ? require(file) : null;
  };

  function byId(mine, theirs, id = (row) => row && row.id) {
    const known = new Set(list(mine).map(id));
    return list(mine).concat(list(theirs).filter((row) => id(row) && !known.has(id(row))));
  }

  function mergeHistory(mine, theirs, max = 300) {
    const rows = new Map();
    list(mine).concat(list(theirs)).forEach((row) => {
      if (!row || !row.entry || !row.entry.id) return;
      const known = rows.get(row.entry.id);
      if (!known) {
        rows.set(row.entry.id, Object.assign({}, row));
        return;
      }
      known.plays = Math.max(num(known.plays), num(row.plays)) || 1;
      known.last = Math.max(num(known.last), num(row.last));
      known.first = Math.min(num(known.first) || Infinity, num(row.first) || Infinity);
      if (!Number.isFinite(known.first)) known.first = known.last;
    });
    return Array.from(rows.values())
      .sort((a, b) => num(b.last) - num(a.last))
      .slice(0, max);
  }

  function mergeCollection(mine, theirs) {
    const playlists = list(mine.playlists).map((playlist) => {
      const other = list(theirs.playlists).find((row) => row && row.id === playlist.id);
      return other && num(other.updatedAt) > num(playlist.updatedAt) ? other : playlist;
    });
    return Object.assign({}, theirs, mine, {
      favorites: byId(mine.favorites, theirs.favorites),
      playlists: byId(playlists, theirs.playlists),
      folders: byId(mine.folders, theirs.folders),
    });
  }

  function mergeTaste(mine, theirs) {
    const newer = (a, b) => {
      const out = Object.assign({}, b);
      Object.entries(isObject(a) ? a : {}).forEach(([id, row]) => {
        if (!out[id] || num(row && row.at) >= num(out[id].at)) out[id] = row;
      });
      return out;
    };
    const skipId = (row) => row && `${row.t || ''}|${row.a || ''}|${row.at}`;
    return Object.assign({}, theirs, mine, {
      tracks: newer(mine.tracks, theirs.tracks),
      artists: newer(mine.artists, theirs.artists),
      skips: byId(theirs.skips, mine.skips, skipId)
        .sort((a, b) => num(a.at) - num(b.at))
        .slice(-300),
      revision: Math.max(num(mine.revision), num(theirs.revision)) + 1,
    });
  }

  function mergeSupporter(mine, theirs) {
    const base = theirs.unlocked || !mine.unlocked ? theirs : mine;
    const joined = list(mine.items).concat(list(theirs.items));
    return Object.assign({}, base, { items: joined.filter((item, index) => joined.indexOf(item) === index) });
  }

  // Lookup tables (id → value): both sides, the current value wins.
  const union = (mine, theirs) => Object.assign({}, theirs, mine);
  // Device sync already brought lists back: the snapshot could only revive
  // things that were deleted since, so the current lists stay.
  const unlessSynced = (rule) => (mine, theirs, context) => (context.synced ? mine : rule(mine, theirs, context));

  const RULES = {
    [key('stats')]: (mine, theirs) => module_('CMStats', './stats').mergeMax(mine, theirs),
    [key('history')]: (mine, theirs) => mergeHistory(mine, theirs),
    [key('collection')]: unlessSynced(mergeCollection),
    [key('later')]: unlessSynced((mine, theirs) => byId(mine, theirs).slice(0, 200)),
    [key('credits')]: (mine, theirs) => byId(theirs, mine),
    [key('taste')]: mergeTaste,
    [key('supporter')]: mergeSupporter,
    [key('achievements')]: (mine, theirs) =>
      Object.assign({}, module_('CMAchievements', './achievements').merge(mine, theirs), { enabled: theirs.enabled !== false, sound: theirs.sound !== false }),
    [key('follow')]: (mine, theirs) => module_('CMFollow', './follow').merge(mine, theirs),
    [key('podcasts')]: (mine, theirs) => module_('CMPodcasts', './podcasts').merge(mine, theirs).state,
    [key('social')]: (mine, theirs) => (mine.enabled ? mine : theirs),
    [key('session')]: (mine, theirs) => (list(mine.items).length ? mine : theirs),
    [key('searches')]: (mine, theirs) => mine.concat(theirs.filter((term) => !mine.includes(term))).slice(0, 20),
    [key('creatordl')]: (mine, theirs) => byId(mine, theirs, (row) => row && row.path),
    [key('matches')]: union,
    [key('bpm')]: union,
    [key('downloads')]: union,
    [key('localmoods')]: union,
    [key('lyricsoffset')]: union,
    [key('lyricscache')]: union,
  };

  /**
   * current/snapshot: { key: raw text }. Returns only the keys to write.
   * A key without a rule (settings, equalizer …) is a choice, not progress:
   * there the snapshot wins, because restoring means "as it was".
   */
  function mergeKeys(current, snapshot, context = {}) {
    const changes = {};
    Object.entries(snapshot || {}).forEach(([name, raw]) => {
      if (!name.startsWith(PREFIX) || SKIP.has(name) || CURRENT_WINS.has(name)) return;
      const theirs = parse(raw);
      if (theirs === undefined || theirs === null) return;
      const mine = parse((current || {})[name]);
      let next = raw;
      if (RULES[name] && mine !== undefined && mine !== null) {
        if (Array.isArray(mine) !== Array.isArray(theirs) || typeof mine !== typeof theirs) return;
        try {
          next = JSON.stringify(RULES[name](mine, theirs, context));
        } catch {
          return; // one odd value must not stop the rest
        }
      }
      if (next !== (current || {})[name]) changes[name] = next;
    });
    return changes;
  }

  function syncedLists(rawSync) {
    const sync = parse(rawSync);
    if (!isObject(sync) || !sync.enabled || !isObject(sync.known)) return false;
    return Object.keys(sync.known).some((name) => /^(fav|playlist|later):/.test(name));
  }

  /** Minimal localStorage over a plain object (upgrading an old snapshot). */
  function memoryStorage(keys) {
    const map = new Map(Object.entries(keys || {}));
    return {
      get length() {
        return map.size;
      },
      key: (index) => Array.from(map.keys())[index] || null,
      getItem: (name) => (map.has(name) ? map.get(name) : null),
      setItem: (name, value) => map.set(name, String(value)),
      removeItem: (name) => map.delete(name),
      dump: () => Object.fromEntries(map),
    };
  }

  function upgrade(data, migrations) {
    if (!migrations || num(data.schema) >= num(migrations.SCHEMA_VERSION)) return data.keys;
    const storage = memoryStorage(data.keys);
    migrations.run({ storage, backup: () => ({ ok: true }) });
    return storage.dump();
  }

  /** Writes the joined state. Returns { ok, written } or { ok: false, error }. */
  function restore(storage, data, migrations) {
    const verdict = check(data, migrations ? migrations.SCHEMA_VERSION : 1);
    if (!verdict.ok) return verdict;
    const changes = mergeKeys(collect(storage), upgrade(data, migrations), { synced: syncedLists(storage.getItem(key('sync'))) });
    let written = 0;
    let failed = 0;
    Object.entries(changes).forEach(([name, raw]) => {
      try {
        storage.setItem(name, raw);
        written += 1;
      } catch {
        failed += 1;
      }
    });
    return failed ? { ok: false, error: 'write', written, failed } : { ok: true, written };
  }

  function readMarker(storage) {
    const marker = parse(storage.getItem(KEY));
    return isObject(marker) ? marker : null;
  }

  function writeMarker(storage, patch) {
    const marker = Object.assign({ id: '', at: 0, ignore: 0 }, readMarker(storage), patch);
    Object.keys(marker).forEach((name) => {
      if (marker[name] === undefined) delete marker[name];
    });
    storage.setItem(KEY, JSON.stringify(marker));
    return marker;
  }

  const report = { restored: null, loss: null };

  /**
   * Runs once while the page loads, before app.js: finishes a restore the user
   * asked for, and notices a storage that was created anew (then the app asks
   * before it shows the first-start assistant).
   */
  function applyPending(storage, bridge, migrations) {
    // Files only exist in the desktop app; web and Android have no snapshots.
    if (!storage || !bridge || bridge.isElectron === false) return report;
    const marker = readMarker(storage);
    if (marker && marker.pending) {
      const name = String(marker.pending);
      // First forget the request, so a problem here can never loop.
      writeMarker(storage, { pending: undefined });
      let result = { ok: false, error: 'invalid' };
      if (NAME_RE.test(name) && typeof bridge.snapshotReadSync === 'function') {
        const text = bridge.snapshotReadSync(name);
        const data = parse(text);
        result = data ? restore(storage, data, migrations) : result;
      }
      report.restored = Object.assign({ name }, result);
      if (result.ok) writeMarker(storage, { id: marker.id || `s${Date.now().toString(36)}`, at: marker.at || Date.now() });
      return report;
    }
    if (!(marker && marker.id) && typeof bridge.snapshotListSync === 'function') {
      report.loss = lossOf({ marker, now: summary(collect(storage)), rows: bridge.snapshotListSync() });
    }
    return report;
  }

  const api = {
    KEY,
    KEEP,
    LIMITS,
    NAME_RE,
    report,
    collect,
    summary,
    hasData,
    shrunk,
    lossOf,
    prune,
    fileName,
    build,
    readHead,
    check,
    mergeHistory,
    mergeKeys,
    memoryStorage,
    syncedLists,
    restore,
    readMarker,
    writeMarker,
    applyPending,
  };

  if (typeof window !== 'undefined') {
    window.CMSafety = api;
    try {
      applyPending(window.localStorage, window.cm, window.CMMigrations);
    } catch (error) {
      report.restored = report.restored || null;
      console.error(`Safety net: ${(error && error.message) || error}`);
    }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
