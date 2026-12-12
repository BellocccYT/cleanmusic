'use strict';

/**
 * Social (Weg B) – client state without network: the local switch state,
 * the cleaned friends list from the server, "Freunde hören gerade", new
 * reactions and when to send the own activity. 2.1: friend requests,
 * the opt-in online status and when to say "<Name> ist jetzt online".
 *
 * Loaded before app.js as window.CMSocial; tested in test/social.test.js.
 * The network goes through the main process (window.cm.socialRequest), which
 * signs every request – this file never sees a key.
 */
(function () {
  // Sorting follows the interface language; German when i18n is absent (tests).
  const sortLocale = () =>
    (typeof window !== 'undefined' && window.CMI18n && window.CMI18n.locale && window.CMI18n.locale()) || 'de';

  const EMOJIS = ['🔥', '❤️', '😂', '🎧', '👀'];
  const REPORT_REASONS = [
    { id: 'name', label: 'Anstößiger Name' },
    { id: 'spam', label: 'Spam oder Belästigung' },
    { id: 'other', label: 'Etwas anderes' },
  ];

  // Short texts for the interface language (German is the source and the
  // fallback; no window.CMI18n exists in the unit tests).
  const UI = {
    de: {
      justNow: 'gerade eben',
      minutesAgo: 'vor {n} Min.',
      hoursAgo: 'vor {n} Std.',
      daysAgo: 'vor {n} T.',
      onlineOne: '{name} ist jetzt online',
      onlineTwo: '{a} und {b} sind jetzt online',
      onlineMany: '{n} Freunde sind jetzt online',
      expSoon: 'läuft gleich ab',
      expHours: 'noch {n} Std.',
      expDays: 'noch {n} Tage',
      liveOne: '{n} Freund hört gerade',
      liveMany: '{n} Freunde hören gerade',
      requestOne: '{n} offene Freundschaftsanfrage',
      requestMany: '{n} offene Freundschaftsanfragen',
      inviteOne: '{n} Einladung zum Gemeinsam hören',
      inviteMany: '{n} Einladungen zum Gemeinsam hören',
      reportName: 'Anstößiger Name',
      reportSpam: 'Spam oder Belästigung',
      reportOther: 'Etwas anderes',
    },
    en: {
      justNow: 'just now',
      minutesAgo: '{n} min ago',
      hoursAgo: '{n} h ago',
      daysAgo: '{n} d ago',
      onlineOne: '{name} is now online',
      onlineTwo: '{a} and {b} are now online',
      onlineMany: '{n} friends are now online',
      expSoon: 'expires shortly',
      expHours: '{n} h left',
      expDays: '{n} days left',
      liveOne: '{n} friend is listening now',
      liveMany: '{n} friends are listening now',
      requestOne: '{n} open friend request',
      requestMany: '{n} open friend requests',
      inviteOne: '{n} invitation to listen together',
      inviteMany: '{n} invitations to listen together',
      reportName: 'Offensive name',
      reportSpam: 'Spam or harassment',
      reportOther: 'Something else',
    },
  };

  function ui() {
    const lang =
      typeof window !== 'undefined' && window.CMI18n && window.CMI18n.lang ? window.CMI18n.lang() : 'de';
    return lang === 'en' ? UI.en : UI.de;
  }

  function phrase(text, params) {
    return String(text).replace(/\{(\w+)\}/g, (match, name) =>
      Object.prototype.hasOwnProperty.call(params || {}, name) ? String(params[name]) : match
    );
  }

  /** Report reasons in the current interface language (labels only). */
  function reportReasons() {
    const text = ui();
    return REPORT_REASONS.map((item) => ({
      id: item.id,
      label:
        item.id === 'name' ? text.reportName : item.id === 'spam' ? text.reportSpam : text.reportOther,
    }));
  }
  const ACTIVITY_TTL = 10 * 60 * 1000;
  const MIN_GAP = 15 * 1000; // server: one activity per 15 s
  const HEARTBEAT = 5 * 60 * 1000; // keep a long song visible (< 10 min TTL)
  const FRIEND_PAGE = 'https://bellocccyt.github.io/cleanmusic/f/';
  const CODE_RE = /^F1-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
  const ID_RE = /^[0-9A-HJKMNP-TV-Z]{24}$/;

  function clean(value, max) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }

  // 2.8: friend codes for several people – choices offered in the app.
  const INVITE_USES = [5, 10, 20, 30];
  const INVITE_DAYS = [1, 7];
  const CODE_ID_RE = /^[A-Za-z0-9_-]{16}$/;
  const LOCAL_CODES = 20;

  /** How the next friend code is made (remembered): for one person or several, how long, how many, ask or not. */
  function normalizeInvite(raw) {
    const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
      multi: value.multi === true,
      days: INVITE_DAYS.includes(Number(value.days)) ? Number(value.days) : 1,
      uses: INVITE_USES.includes(Number(value.uses)) ? Number(value.uses) : 20,
      auto: value.auto === true,
    };
  }

  /** The server only keeps a hash – the text of your own codes stays on this device (id → code). */
  function normalizeLocalCodes(list) {
    const seen = new Set();
    return (Array.isArray(list) ? list : [])
      .filter((row) => {
        if (!row || !CODE_ID_RE.test(String(row.id || '')) || !CODE_RE.test(String(row.code || '')) || seen.has(row.id)) return false;
        seen.add(row.id);
        return Number(row.expires) > 0;
      })
      .slice(0, LOCAL_CODES)
      .map((row) => ({ id: String(row.id), code: String(row.code), expires: Number(row.expires) }));
  }

  /**
   * Local state in cleanmusic.social.v1 – everything that shares something is
   * off by default (Social, activity, "Mir online zeigen"). `onlineToasts`
   * only decides whether *you* get a note when friends come online.
   * 2.8: `invite` (how the next code is made) and `codes` (the text of your
   * own open codes, so you can copy them again later).
   */
  function normalizeState(raw) {
    const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
      enabled: value.enabled === true,
      showActivity: value.showActivity === true,
      showOnline: value.showOnline === true,
      onlineToasts: value.onlineToasts !== false,
      seenReactions: Number.isFinite(value.seenReactions) ? value.seenReactions : 0,
      invite: normalizeInvite(value.invite),
      codes: normalizeLocalCodes(value.codes),
    };
  }

  /** The body for POST /v1/friend-code from the invite choice (older servers ignore uses/days/auto). */
  function codeRequest(invite) {
    const value = normalizeInvite(invite);
    const body = { requests: true };
    if (value.multi) Object.assign(body, { uses: value.uses, days: value.days });
    if (value.auto) body.auto = true;
    return body;
  }

  /** Remember a new code's text; forget expired ones and – once the server lists codes – the ones it no longer has. */
  function rememberCodes(local, add, serverIds, now) {
    const known = Array.isArray(serverIds) ? new Set(serverIds) : null;
    const list = normalizeLocalCodes(add ? [add].concat(local || []) : local);
    return list.filter((row) => row.expires > now && (!known || known.has(row.id) || Boolean(add && row.id === add.id)));
  }

  /**
   * Your open codes for the list "Deine Codes": the server's counters (2.8)
   * joined with the code text from this device, newest first. Without a
   * server list (older server) only the codes this device remembers.
   */
  function ownCodes(input) {
    const now = Number(input && input.now) || 0;
    const local = normalizeLocalCodes(input && input.local);
    const text = new Map(local.map((row) => [row.id, row.code]));
    const server = input && Array.isArray(input.server) ? input.server : null;
    const rows = server
      ? server.map((row) => ({
          id: row.id,
          code: text.get(row.id) || '',
          max: row.max,
          uses: row.uses,
          expires: row.expires,
          requests: row.requests,
          created: row.created,
        }))
      : local.map((row) => ({ id: row.id, code: row.code, max: 0, uses: 0, expires: row.expires, requests: null, created: 0 }));
    return rows
      .filter((row) => row.expires > now)
      .map((row) => Object.assign(row, { multi: row.max > 1, usedUp: row.max > 0 && row.uses >= row.max }))
      .sort((a, b) => b.created - a.created || b.expires - a.expires);
  }

  /**
   * A 429 from the social server: which limit (`what`) and in how many
   * seconds it works again. Older servers send neither – then null and the
   * app shows the server's own message.
   */
  function rateInfo(result, now) {
    if (!result || result.error !== 'zu-oft') return null;
    const at = Number(result.retryAt);
    if (!Number.isFinite(at) || at <= 0) return null;
    const known = ['code', 'redeem', 'redeemMiss', 'friends', 'answer', 'ip'];
    const what = known.includes(result.what) ? result.what : 'other';
    return { what, at, seconds: Math.max(1, Math.ceil((at - now) / 1000)) };
  }

  /** Friends that were not in the list at the last poll (none on the first load) – e.g. via a code "ohne Nachfrage". */
  function newFriends(prevIds, friends) {
    if (!Array.isArray(prevIds)) return [];
    return (Array.isArray(friends) ? friends : []).filter((friend) => !prevIds.includes(friend.id));
  }

  function validRef(ref) {
    if (!ref || typeof ref !== 'object') return null;
    const src = String(ref.src || '');
    const id = String(ref.id == null ? '' : ref.id);
    if (!['deezer', 'apple', 'youtube', 'search'].includes(src)) return null;
    if ((src === 'deezer' || src === 'apple') && !/^\d{1,20}$/.test(id)) return null;
    if (src === 'youtube' && !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    const title = clean(ref.title, 80);
    if (!title) return null;
    return { src, id: src === 'search' ? '' : id, title, artist: clean(ref.artist, 80) };
  }

  function person(raw) {
    if (!raw || !ID_RE.test(String(raw.id || ''))) return null;
    const id = String(raw.id);
    const avatar = String((raw && raw.avatar) || '').toLowerCase();
    const out = {
      id,
      tag: id.slice(0, 4),
      name: clean(raw.name, 40) || 'Unbekannt',
    };
    // 2.16: a preset picture id (checked against the list in app.js); older
    // servers send none, older apps ignore it. Empty stays out of the payload.
    if (/^[a-z0-9-]{1,24}$/.test(avatar)) out.avatar = avatar;
    return out;
  }

  /** Clean the GET /v1/friends payload (the server is trusted, but not blindly). */
  function normalizeFriends(data, now) {
    const value = data && typeof data === 'object' ? data : {};
    const serverNow = Number(value.now) || now;
    const friends = (Array.isArray(value.friends) ? value.friends : [])
      .slice(0, 200)
      .map((raw) => {
        const base = person(raw);
        if (!base) return null;
        const act = raw.activity && typeof raw.activity === 'object' ? raw.activity : null;
        const ref = act ? validRef(act.ref) : null;
        const at = act ? Number(act.at) || 0 : 0;
        base.activity = ref && serverNow - at < ACTIVITY_TTL ? { ref, playing: act.playing !== false, at } : null;
        base.online = raw.online === true;
        return base;
      })
      .filter(Boolean);
    const reactions = (Array.isArray(value.reactions) ? value.reactions : [])
      .slice(0, 50)
      .map((raw) => {
        const from = raw && person(raw.from);
        if (!from || !EMOJIS.includes(raw.emoji)) return null;
        return { from, emoji: raw.emoji, title: clean(raw.title, 80), at: Number(raw.at) || 0 };
      })
      .filter(Boolean)
      .sort((a, b) => b.at - a.at);
    const blocked = (Array.isArray(value.blocked) ? value.blocked : []).map(person).filter(Boolean);
    const me = person(value.me);
    if (me) {
      me.random = Boolean(value.me.random);
      me.nameChangeAt = Number(value.me.nameChangeAt) || 0;
      // null = the server does not know the online switch yet (before 2.1).
      me.showOnline = typeof value.me.showOnline === 'boolean' ? value.me.showOnline : null;
    }
    const open = (list, key) =>
      (Array.isArray(list) ? list : [])
        .slice(0, 100)
        .map((raw) => {
          const who = raw && person(raw[key]);
          const expires = raw ? Number(raw.expires) || 0 : 0;
          if (!who || (expires && expires <= serverNow)) return null;
          return { [key]: who, at: Number(raw.at) || 0, expires };
        })
        .filter(Boolean)
        .sort((a, b) => b.at - a.at);
    const requests = open(value.requests, 'from');
    const sent = open(value.sent, 'to');
    // 2.8: your open friend codes with their counters (older servers: no list).
    const int = (raw, min, max) => Math.max(min, Math.min(max, Math.round(Number(raw) || 0)));
    const codes = (Array.isArray(value.codes) ? value.codes : [])
      .slice(0, 20)
      .filter((raw) => raw && CODE_ID_RE.test(String(raw.id || '')) && Number(raw.expires) > serverNow)
      .map((raw) => ({
        id: String(raw.id),
        max: int(raw.max, 1, 100),
        uses: int(raw.uses, 0, 100),
        expires: Number(raw.expires),
        requests: raw.requests === true,
        created: Number(raw.created) || 0,
      }));
    const features = {
      requests: Array.isArray(value.requests),
      presence: Boolean(me && me.showOnline !== null),
      codes: Array.isArray(value.codes),
      invites: Array.isArray(value.invites),
    };
    // 2.10: invitations into a room ("Gemeinsam hören").
    const invites = normalizeInvites(value.invites, serverNow);
    return { me, friends, reactions, blocked, requests, sent, codes, invites, features, skew: serverNow - now };
  }

  /** Friends with a fresh song, newest first. */
  function listening(friends, now, skew = 0) {
    return (Array.isArray(friends) ? friends : [])
      .filter((friend) => friend.activity && now + skew - friend.activity.at < ACTIVITY_TTL)
      .sort((a, b) => b.activity.at - a.activity.at);
  }

  function newReactions(reactions, since) {
    return (Array.isArray(reactions) ? reactions : []).filter((reaction) => reaction.at > since);
  }

  function refKey(ref) {
    return ref ? `${ref.src}:${ref.id}:${ref.title.toLowerCase()}` : '';
  }

  /**
   * What to send for the own activity. input: { enabled, show, playing, ref,
   * last: { key, at, cleared } | null, now } → { action: 'none'|'post'|'clear', key }.
   * Nothing is sent unless both switches are on; local files and radio have no ref.
   */
  function activityPlan(input) {
    const last = input.last || null;
    const posted = last && !last.cleared && last.key;
    if (!input.enabled || !input.show || !input.ref) {
      return { action: posted ? 'clear' : 'none', key: '' };
    }
    if (!input.playing) return { action: 'none', key: posted ? last.key : '' };
    const key = refKey(input.ref);
    const since = last ? input.now - (last.at || 0) : Infinity;
    if (since < MIN_GAP) return { action: 'none', key };
    if (!posted || last.key !== key || since >= HEARTBEAT) return { action: 'post', key };
    return { action: 'none', key };
  }

  function display(entry) {
    return entry ? `${entry.name} · ${entry.tag}` : '';
  }

  function ago(at, now) {
    const text = ui();
    const minutes = Math.max(0, Math.round((now - at) / 60000));
    if (minutes < 1) return text.justNow;
    if (minutes < 60) return phrase(text.minutesAgo, { n: minutes });
    const hours = Math.round(minutes / 60);
    return hours < 24 ? phrase(text.hoursAgo, { n: hours }) : phrase(text.daysAgo, { n: Math.round(hours / 24) });
  }

  /** Friend code from a link or chat text (O/I/L typos forgiven), '' if none. */
  function parseFriendCode(text) {
    let value = String(text || '');
    try {
      value = decodeURIComponent(value);
    } catch {
      /* keep raw */
    }
    const match = /F1[\s-]*([0-9A-Za-z]{4})[\s-]*([0-9A-Za-z]{4})[\s-]*([0-9A-Za-z]{4})(?![0-9A-Za-z])/i.exec(value);
    if (!match) return '';
    const fix = (part) => part.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
    const code = `F1-${fix(match[1])}-${fix(match[2])}-${fix(match[3])}`;
    return CODE_RE.test(code) ? code : '';
  }

  function friendLink(code) {
    return `${FRIEND_PAGE}#${code}`;
  }

  /* --- S2: groups --------------------------------------------------------- */
  const GROUP_CODE_RE = /^G1-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
  const WEEK_GAP = 10 * 60 * 1000; // send the own week card at most every 10 minutes
  const WEEK_STEP = 60; // … and only when at least a minute of listening was added

  function parseGroupCode(text) {
    let value = String(text || '');
    try {
      value = decodeURIComponent(value);
    } catch {
      /* keep raw */
    }
    const fix = (part) => part.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
    for (const match of value.matchAll(/([FGR])1[\s-]*([0-9A-Za-z]{4})[\s-]*([0-9A-Za-z]{4})[\s-]*([0-9A-Za-z]{4})(?![0-9A-Za-z])/gi)) {
      if (match[1].toUpperCase() !== 'G') continue;
      const code = `G1-${fix(match[2])}-${fix(match[3])}-${fix(match[4])}`;
      return GROUP_CODE_RE.test(code) ? code : '';
    }
    return '';
  }

  function cleanWeekCard(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const int = (value, max) => Math.max(0, Math.min(max, Math.round(Number(value) || 0)));
    return {
      secs: int(raw.secs, 7 * 24 * 3600),
      plays: int(raw.plays, 100000),
      artists: (Array.isArray(raw.artists) ? raw.artists : []).map((name) => clean(name, 60)).filter(Boolean).slice(0, 3),
    };
  }

  /** Clean GET /v1/groups for the UI; `myId` marks own rows and rights. */
  function normalizeGroups(data, myId) {
    const value = data && typeof data === 'object' ? data : {};
    const groups = (Array.isArray(value.groups) ? value.groups : [])
      .slice(0, 10)
      .map((raw) => {
        if (!raw || !ID_RE.test(String(raw.id || ''))) return null;
        const owner = String(raw.owner || '');
        const members = (Array.isArray(raw.members) ? raw.members : [])
          .slice(0, 30)
          .map((member) => {
            const base = person(member);
            if (!base) return null;
            base.week = cleanWeekCard(member.week);
            base.self = base.id === myId;
            base.owner = base.id === owner;
            return base;
          })
          .filter(Boolean);
        const tracks = (Array.isArray(raw.tracks) ? raw.tracks : [])
          .slice(0, 200)
          .map((track) => {
            const ref = track && validRef(track.ref);
            const by = track && person(track.by);
            if (!ref || !by || !Number.isSafeInteger(track.rid)) return null;
            return { rid: track.rid, ref, by, at: Number(track.at) || 0, mine: by.id === myId };
          })
          .filter(Boolean);
        return { id: String(raw.id), name: clean(raw.name, 40) || 'Gruppe', isOwner: owner === myId, members, tracks };
      })
      .filter(Boolean);
    return { week: /^\d{4}-W\d{2}$/.test(String(value.week || '')) ? String(value.week) : '', groups };
  }

  /** Week ranking with shared places; members without a card this week come last. */
  function groupRanking(members) {
    const rows = (Array.isArray(members) ? members : [])
      .map((member) => Object.assign({}, member, { secs: member.week ? member.week.secs : 0 }))
      .sort((a, b) => b.secs - a.secs || String(a.name).localeCompare(String(b.name), sortLocale()));
    let rank = 0;
    let previous = null;
    rows.forEach((row, index) => {
      if (row.secs !== previous) rank = index + 1;
      previous = row.secs;
      row.rank = rank;
    });
    return rows;
  }

  /** Send the own week card? Only in groups, on a new week or ≥ 1 min more, at most every 10 min. */
  function weekPlan(input) {
    const card = input.card;
    if (!input.inGroups || !card || !/^\d{4}-W\d{2}$/.test(String(card.week || ''))) return false;
    const last = input.last;
    if (!last || last.week !== card.week) return true;
    return input.now - last.at >= WEEK_GAP && card.secs - last.secs >= WEEK_STEP;
  }

  /* --- polling (release 2.0: fewer Cloudflare requests) ------------------ */
  const FRIENDS_OPEN_GAP = 10 * 1000; // friends view open: at most every 10 s
  const FRIENDS_IDLE_GAP = 90 * 1000; // otherwise: at most every 90 s (online notices come in time)
  const GROUPS_GAP = 10 * 60 * 1000; // groups: only while in a group or every 10 min

  /**
   * Pure decision for the 30 s poll timer: when to GET /v1/friends and whether
   * to also GET /v1/groups (never with a hidden window). `friendsOpen` is the
   * "Freunde" view; `lastFriends`/`lastGroups` are the last successful fetch
   * timestamps; `groupCount` is the number of groups the user is in.
   */
  function pollPlan(input) {
    const now = Number(input && input.now) || 0;
    if (input && input.hidden) return { friends: false, groups: false };
    const lastFriends = Number(input && input.lastFriends) || 0;
    const friendsOpen = Boolean(input && input.friendsOpen);
    const friends = friendsOpen
      ? now - lastFriends >= FRIENDS_OPEN_GAP
      : now - lastFriends >= FRIENDS_IDLE_GAP;
    if (!friends) return { friends: false, groups: false };
    const lastGroups = Number(input && input.lastGroups) || 0;
    const groupCount = Number(input && input.groupCount) || 0;
    const groups = groupCount > 0 || now - lastGroups >= GROUPS_GAP;
    return { friends: true, groups };
  }

  /* --- 2.1: friend requests, online status ------------------------------- */
  const ONLINE_NOTICE_GAP = 3 * 60 * 1000; // "ist jetzt online" every time – only a short guard against flicker

  function friendStatus(friend, now, skew = 0) {
    if (friend && friend.activity && now + skew - friend.activity.at < ACTIVITY_TTL) return 'listening';
    return friend && friend.online ? 'online' : 'offline';
  }

  /** Listening first, then online, then everyone else – each group by name. */
  function sortFriends(friends, now, skew = 0) {
    const order = { listening: 0, online: 1, offline: 2 };
    return (Array.isArray(friends) ? friends : [])
      .slice()
      .sort((a, b) => order[friendStatus(a, now, skew)] - order[friendStatus(b, now, skew)] || String(a.name).localeCompare(String(b.name), sortLocale()));
  }

  /**
   * Who just came online? Only a change offline → online between two polls
   * counts (never on the first load after the start, never for a friend that
   * was not in the list before), at most once per friend in 30 minutes.
   * input: { prev: { id: bool } | null, friends, now, notified: { id: at } }
   * → { ids, seen, notified }.
   */
  function onlineNotices(input) {
    const now = Number(input && input.now) || 0;
    const prev = input && input.prev && typeof input.prev === 'object' ? input.prev : null;
    const notified = Object.assign({}, (input && input.notified) || {});
    const seen = {};
    const ids = [];
    (Array.isArray(input && input.friends) ? input.friends : []).forEach((friend) => {
      const online = Boolean(friend && friend.online);
      seen[friend.id] = online;
      if (!prev || !online || prev[friend.id] !== false) return;
      if (now - (Number(notified[friend.id]) || 0) < ONLINE_NOTICE_GAP) return;
      notified[friend.id] = now;
      ids.push(friend.id);
    });
    Object.keys(notified).forEach((id) => {
      if (now - notified[id] >= ONLINE_NOTICE_GAP) delete notified[id];
    });
    return { ids, seen, notified };
  }

  function onlineText(friends) {
    const list = Array.isArray(friends) ? friends : [];
    const text = ui();
    if (!list.length) return '';
    if (list.length === 1) return phrase(text.onlineOne, { name: display(list[0]) });
    if (list.length === 2) return phrase(text.onlineTwo, { a: list[0].name, b: list[1].name });
    return phrase(text.onlineMany, { n: list.length });
  }

  /** Requests that were not there at the last poll (none on the first load). */
  function newRequests(prevIds, requests) {
    if (!Array.isArray(prevIds)) return [];
    return (Array.isArray(requests) ? requests : []).filter((request) => !prevIds.includes(request.from.id));
  }

  /** Sidebar count: open requests win over invitations, invitations over "hören gerade". */
  function navBadge(requests, listeningCount, inviteCount) {
    const text = ui();
    const open = Array.isArray(requests) ? requests.length : 0;
    if (open) {
      return {
        text: String(open),
        kind: 'requests',
        title: phrase(open === 1 ? text.requestOne : text.requestMany, { n: open }),
      };
    }
    const invites = Number(inviteCount) || 0;
    if (invites) {
      return {
        text: String(invites),
        kind: 'invites',
        title: phrase(invites === 1 ? text.inviteOne : text.inviteMany, { n: invites }),
      };
    }
    const live = Number(listeningCount) || 0;
    if (live)
      return {
        text: String(live),
        kind: 'live',
        title: phrase(live === 1 ? text.liveOne : text.liveMany, { n: live }),
      };
    return { text: '', kind: '', title: '' };
  }

  function expiresIn(expires, now) {
    const text = ui();
    const hours = Math.max(0, Math.round((expires - now) / 3600000));
    if (hours < 1) return text.expSoon;
    if (hours < 48) return phrase(text.expHours, { n: hours });
    return phrase(text.expDays, { n: Math.round(hours / 24) });
  }

  /* --- S3: listening rooms ("Gemeinsam hören") ---------------------------- */
  const ROOM_CODE_RE = /^R1-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
  const ROOM_MAX = 20;
  const ROOM_MAX_QUEUE = 50;
  const SEEK_COOLDOWN = 3000; // after a correction, give the player time to settle
  const SEEK_LEAD = 0.25; // a seek costs a moment – land slightly ahead
  const HOST_GAP = 400; // the host sends at most every 0.4 s …
  const HOST_HEARTBEAT = 30 * 1000; // … and while playing at least every 30 s
  const HOST_SEEK = 2; // a jump of more than 2 s is a seek

  function parseRoomCode(text) {
    let value = String(text || '');
    try {
      value = decodeURIComponent(value);
    } catch {
      /* keep raw */
    }
    const fix = (part) => part.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
    for (const match of value.matchAll(/([FGR])1[\s-]*([0-9A-Za-z]{4})[\s-]*([0-9A-Za-z]{4})[\s-]*([0-9A-Za-z]{4})(?![0-9A-Za-z])/gi)) {
      if (match[1].toUpperCase() !== 'R') continue;
      const code = `R1-${fix(match[2])}-${fix(match[3])}-${fix(match[4])}`;
      return ROOM_CODE_RE.test(code) ? code : '';
    }
    return '';
  }

  /** The shared room state { ref, pos, at, playing, full } – or null. */
  function roomState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const ref = raw.ref == null ? null : validRef(raw.ref);
    if (raw.ref != null && !ref) return null;
    const pos = Number(raw.pos);
    return {
      ref,
      pos: Number.isFinite(pos) ? Math.max(0, Math.min(86400, pos)) : 0,
      at: Number(raw.at) || 0,
      playing: Boolean(ref) && raw.playing === true,
      full: raw.full === true,
    };
  }

  /** A clean Jam queue entry: { rid, ref, by, at } – or null. */
  function normalizeRoomQueue(raw) {
    return (Array.isArray(raw) ? raw : [])
      .slice(0, ROOM_MAX_QUEUE)
      .map((row) => {
        if (!row || typeof row !== 'object') return null;
        const rid = String(row.rid || '');
        const ref = validRef(row.ref);
        const by = person(row.by);
        if (!/^[A-Za-z0-9_-]{4,24}$/.test(rid) || !ref || !by) return null;
        return { rid, ref, by, at: Number(row.at) || 0 };
      })
      .filter(Boolean);
  }

  /** Clean a room snapshot (GET /v1/room, hello) for the UI. */
  function normalizeRoom(raw, myId) {
    if (!raw || typeof raw !== 'object' || !ID_RE.test(String(raw.id || ''))) return null;
    const host = String(raw.host || '');
    const members = (Array.isArray(raw.members) ? raw.members : [])
      .slice(0, ROOM_MAX)
      .map((member) => {
        const base = person(member);
        if (!base) return null;
        base.host = base.id === host;
        base.online = member.online === true;
        base.self = base.id === myId;
        return base;
      })
      .filter(Boolean);
    return {
      id: String(raw.id),
      host,
      name: clean(raw.name, 40),
      isHost: Boolean(myId) && host === myId,
      members,
      state: roomState(raw.state),
      jam: raw.jam === true,
      queue: normalizeRoomQueue(raw.queue),
      // Older servers send neither field – the Jam panel stays hidden there.
      supportsJam: Array.isArray(raw.queue) && typeof raw.jam === 'boolean',
    };
  }

  function roomMembers(raw, host, myId) {
    return normalizeRoom({ id: 'RRRRRRRRRRRRRRRRRRRRRRRR', host, members: raw }, myId).members;
  }

  /**
   * 2.10: open invitations into a room, from GET /v1/friends (or a live hint).
   * One invitation per room, expired ones dropped, newest first:
   * [{ room, from, members, at, expires }].
   */
  function normalizeInvites(raw, now) {
    const serverNow = Number(now) || 0;
    const seen = new Set();
    return (Array.isArray(raw) ? raw : [])
      .slice(0, 20)
      .map((row) => {
        if (!row || typeof row !== 'object') return null;
        const from = person(row.from);
        const room = String(row.id || '');
        const expires = Number(row.expires) || 0;
        if (!from || !ID_RE.test(room) || seen.has(room) || (expires && expires <= serverNow)) return null;
        seen.add(room);
        return {
          room,
          from,
          name: clean(row.roomName, 40),
          jam: row.jam === true,
          members: Math.max(0, Math.min(ROOM_MAX, Math.round(Number(row.members) || 0))),
          at: Number(row.at) || 0,
          expires,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.at - a.at);
  }

  /** Invitations that were not there at the last poll (none on the first load). */
  function newInvites(prevRooms, invites) {
    if (!Array.isArray(prevRooms)) return [];
    return (Array.isArray(invites) ? invites : []).filter((invite) => !prevRooms.includes(invite.room));
  }

  /** Where the host is now (seconds), on the server clock `now`. */
  function expectedPosition(state, now) {
    if (!state) return 0;
    return state.playing ? state.pos + Math.max(0, now - state.at) / 1000 : state.pos;
  }

  /** Positions only match between two full titles or two previews. */
  function comparable(state, local) {
    return Boolean(state && local) && Boolean(state.full) === Boolean(local.full);
  }

  function tolerance(local) {
    return local && local.full ? 1 : 2;
  }

  /**
   * Guest: what to do so the own player follows the host. input: { state,
   * now (server clock, ms), clock (local ms), lastSeekAt (local ms), local:
   * { key, position, playing, full, duration, ended, loading } } →
   * { action: 'none'|'load'|'play'|'pause'|'seek', position|null, reason }.
   * Full titles follow to the second; with a preview (or preview vs. full)
   * only the title and play/pause follow.
   */
  function roomSyncPlan(input) {
    const state = input && input.state;
    const local = (input && input.local) || {};
    const none = (reason) => ({ action: 'none', position: null, reason });
    if (!state) return none('kein-zustand');
    if (!state.ref) return local.playing ? { action: 'pause', position: null, reason: 'nicht-teilbar' } : none('nicht-teilbar');
    if (local.loading) return none('laedt');
    const now = Number(input.now) || 0;
    const expected = expectedPosition(state, now);
    if (local.key !== refKey(state.ref)) return { action: 'load', position: expected, reason: 'titel' };
    const same = comparable(state, local);
    const diff = same ? Number(local.position || 0) - expected : 0;
    const off = same && Math.abs(diff) > tolerance(local);
    const settled = (Number(input.clock) || 0) - (Number(input.lastSeekAt) || 0) >= SEEK_COOLDOWN;
    const duration = Number(local.duration) || 0;
    if (!state.playing) {
      if (local.playing) return { action: 'pause', position: off ? expected : null, reason: 'pause' };
      return off && settled ? { action: 'seek', position: expected, reason: 'spulen' } : none('pausiert');
    }
    if (same && duration && expected >= duration - 0.5) return none('ende');
    if (!local.playing) {
      if (local.ended && !same) return none('warten');
      return { action: 'play', position: off ? expected + SEEK_LEAD : null, reason: 'play' };
    }
    if (off && settled) return { action: 'seek', position: expected + SEEK_LEAD, reason: 'spulen' };
    return none('synchron');
  }

  /**
   * Host: send the state now? input: { key, position, playing, full, clock,
   * last: { key, pos, playing, full, at } | null } → { send, reason }.
   * Track change, play/pause, a seek (> 2 s off the prediction) and a heartbeat
   * every 30 s while playing; never more often than every 0.4 s.
   */
  function roomHostPlan(input) {
    const last = input && input.last;
    const clock = Number(input && input.clock) || 0;
    if (!last) return { send: true, reason: 'start' };
    if (clock - (Number(last.at) || 0) < HOST_GAP) return { send: false, reason: 'abstand' };
    if (String(input.key || '') !== String(last.key || '')) return { send: true, reason: 'titel' };
    if (Boolean(input.playing) !== Boolean(last.playing)) return { send: true, reason: input.playing ? 'play' : 'pause' };
    if (Boolean(input.full) !== Boolean(last.full)) return { send: true, reason: 'quelle' };
    const predicted = last.playing ? last.pos + (clock - last.at) / 1000 : last.pos;
    if (Math.abs((Number(input.position) || 0) - predicted) > HOST_SEEK) return { send: true, reason: 'spulen' };
    if (input.playing && clock - last.at >= HOST_HEARTBEAT) return { send: true, reason: 'herzschlag' };
    return { send: false, reason: 'gleich' };
  }

  /**
   * Guest: did the user take over (own pause/play/seek) instead of the sync?
   * event: 'play' | 'pause' | 'seeked'; same input shape as roomSyncPlan.
   */
  function roomDeviation(event, input) {
    const state = input && input.state;
    const local = (input && input.local) || {};
    if (!state || local.loading) return false;
    if (event === 'pause') return state.playing && !local.ended;
    if (event === 'play') return !state.playing;
    if (event === 'seeked') {
      if (!comparable(state, local) || local.key !== refKey(state.ref)) return false;
      return Math.abs(Number(local.position || 0) - expectedPosition(state, Number(input.now) || 0)) > tolerance(local) + 1;
    }
    return false;
  }

  /** Local memory in cleanmusic.room.v1: the code of the room you are in (to share it again). */
  function normalizeRoomLocal(raw) {
    const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const code = ROOM_CODE_RE.test(String(value.code || '')) ? String(value.code) : '';
    const room = ID_RE.test(String(value.room || '')) ? String(value.room) : '';
    return {
      code: code && room ? code : '',
      room: code && room ? room : '',
      at: Number.isFinite(value.at) ? value.at : 0,
      noAuto: value.noAuto === true,
      previewOnly: value.previewOnly === true,
    };
  }

  /* --- 2.1.1: cards with cover, "live" effects --------------------------- */

  /** Only plain https image URLs (no quotes, spaces or angle brackets); Apple's 100 px art → 300 px. */
  function safeImage(url) {
    const value = String(url || '').trim();
    if (value.length > 600 || !/^https:\/\/[^\s"'<>\\]+$/.test(value)) return '';
    return value.replace(/\/100x100bb\./, '/300x300bb.');
  }

  /**
   * Where a cover for a song reference comes from – without asking the social
   * server: Deezer/Apple through the catalog link lookup, YouTube as the
   * public thumbnail of the (validated) video ID, everything else through a
   * catalog search. null when there is nothing to look up.
   */
  function coverSource(ref) {
    const clean = validRef(ref);
    if (!clean) return null;
    if (clean.src === 'deezer') return { type: 'link', url: `https://www.deezer.com/track/${clean.id}` };
    if (clean.src === 'apple') return { type: 'link', url: `https://music.apple.com/song/${clean.id}` };
    if (clean.src === 'youtube') return { type: 'image', url: `https://i.ytimg.com/vi/${clean.id}/mqdefault.jpg` };
    return { type: 'search', query: `${clean.artist} ${clean.title}`.trim() };
  }

  function loose(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\(.*?\)|\[.*?\]/g, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }

  /** From catalog search results: the artwork of a hit whose title (and artist, if known) really matches – else ''. */
  function pickCover(tracks, ref) {
    const title = loose(ref && ref.title);
    const artist = loose(ref && ref.artist);
    if (!title) return '';
    const hit = (Array.isArray(tracks) ? tracks : []).slice(0, 10).find((track) => {
      if (!track) return false;
      const name = loose(track.title);
      const by = loose(track.artist);
      const titleOk = name === title || name.startsWith(`${title} `) || title.startsWith(`${name} `);
      const artistOk = !artist || !by || by.includes(artist.split(' ')[0]) || artist.includes(by.split(' ')[0]);
      return titleOk && artistOk && safeImage(track.artwork);
    });
    return hit ? safeImage(hit.artwork) : '';
  }

  /** Short, attribute-safe id for a ref (for data-cover). */
  function coverId(ref) {
    const key = refKey(validRef(ref));
    let hash = 5381;
    for (let index = 0; index < key.length; index += 1) hash = ((hash << 5) + hash + key.charCodeAt(index)) >>> 0;
    return `c${hash.toString(36)}`;
  }

  /** A card is "new" for the fade-in when the friend or their song changed. */
  function cardKey(friend) {
    return friend && friend.activity ? `${friend.id}|${refKey(friend.activity.ref)}` : '';
  }

  /** Keys that were not there at the last drawing; null = first drawing (everything is new). */
  function freshKeys(prev, keys) {
    const list = Array.isArray(keys) ? keys : [];
    if (!prev) return list.slice();
    const seen = prev instanceof Set ? prev : new Set(prev);
    return list.filter((key) => !seen.has(key));
  }

  window.CMSocial = {
    EMOJIS,
    REPORT_REASONS,
    reportReasons,
    ACTIVITY_TTL,
    CODE_RE,
    CODE_ID_RE,
    INVITE_USES,
    INVITE_DAYS,
    cleanText: clean,
    normalizeState,
    normalizeInvite,
    codeRequest,
    rememberCodes,
    ownCodes,
    rateInfo,
    newFriends,
    normalizeFriends,
    validRef,
    listening,
    newReactions,
    activityPlan,
    refKey,
    display,
    ago,
    parseFriendCode,
    friendLink,
    GROUP_CODE_RE,
    parseGroupCode,
    normalizeGroups,
    groupRanking,
    weekPlan,
    FRIENDS_OPEN_GAP,
    FRIENDS_IDLE_GAP,
    GROUPS_GAP,
    pollPlan,
    ONLINE_NOTICE_GAP,
    friendStatus,
    sortFriends,
    onlineNotices,
    onlineText,
    newRequests,
    navBadge,
    expiresIn,
    ROOM_CODE_RE,
    ROOM_MAX,
    ROOM_MAX_QUEUE,
    parseRoomCode,
    roomState,
    normalizeRoom,
    normalizeRoomQueue,
    normalizeInvites,
    newInvites,
    roomMembers,
    expectedPosition,
    roomSyncPlan,
    roomHostPlan,
    roomDeviation,
    normalizeRoomLocal,
    safeImage,
    coverSource,
    pickCover,
    coverId,
    cardKey,
    freshKeys,
  };
})();
