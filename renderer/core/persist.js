'use strict';

/**
 * One place for every localStorage key.
 *
 * Loaded before app.js and exposed as window.CMPersist. Keeping the keys here
 * makes migrations and backups auditable; the actual read/write helpers live
 * in renderer/core/storage.js.
 */
(function () {
  const STORAGE = {
    settings: 'cleanmusic.settings.v1',
    library: 'cleanmusic.library.v1',
    volume: 'cleanmusic.volume.v1', // 0.7 and older: linear element volume
    level: 'cleanmusic.volume.v2', // { level (slider, 0–1.5), muted }
    playback: 'cleanmusic.playback.v1',
    collection: 'cleanmusic.collection.v1',
    matches: 'cleanmusic.matches.v1',
    silentRefs: 'cleanmusic.silentrefs.v1', // legacy [refId] list – imported once into matchMemory (2.7.1)
    matchMemory: 'cleanmusic.matchmem.v1', // { refs: { refId: { at, why } }, misses: { key: { at, count, reason } } } – core/match.js
    recs: 'cleanmusic.recs.v1',
    credits: 'cleanmusic.credits.v1',
    openverseCache: 'cleanmusic.ovcache.v1',
    downloads: 'cleanmusic.downloads.v1', // entry id → { path, at }
    creatorDownloads: 'cleanmusic.creatordl.v1', // [{ path, name, service, at }]
    seenVersion: 'cleanmusic.seenversion.v1', // last version the user saw "what's new" for
    creatorUsage: 'cleanmusic.creatorusage.v1', // { "tab:category": opens } for "Für dich"
    localView: 'cleanmusic.localview.v1', // { sort }
    localMoods: 'cleanmusic.localmoods.v1', // { folder: mood }
    stats: 'cleanmusic.stats.v1', // { months: { "YYYY-MM": { secs, plays, hours, tracks, artists, sources } } }
    bpm: 'cleanmusic.bpm.v1', // { entryId: bpm }
    history: 'cleanmusic.history.v1', // [{ entry, plays, first, last }]
    taste: 'cleanmusic.taste.v1', // { tracks, artists, skips, revision } – local taste profile
    eq: 'cleanmusic.eq.v1',
    cutProjects: 'cleanmusic.cutprojects.v1',
    autoBackup: 'cleanmusic.autobackup.v1',
    nav: 'cleanmusic.nav.v1', // { services, creator } sidebar sections
    onboardingMusic: 'cleanmusic.onboardingmusic.v1', // boolean
    schema: 'cleanmusic.schema.v1', // { version, history } – see core/migrations.js
    quarantine: 'cleanmusic.quarantine.v1', // { items: [{ key, reason, at, raw }] } unreadable values
    group: 'cleanmusic.group.v1', // { name, members: { key: weekCard } } – see core/group.js
    supporter: 'cleanmusic.supporter.v1', // { unlocked, how: code|free|legacy, at, trialUntil, trialReset, trialNotice } – see core/supporter.js
    kofiHint: 'cleanmusic.kofihint.v1', // { at, off } Ko-fi hint after 10 h of listening – see core/supporter.js
    achievements: 'cleanmusic.achievements.v1', // { enabled, counters, unlocked, claims, unique } – see core/achievements.js
    perfHint: 'cleanmusic.perfhint.v1', // { off: [style] } motion styles whose performance hint was dismissed
    social: 'cleanmusic.social.v1', // { enabled, showActivity, seenReactions } – see core/social.js (Weg B)
    room: 'cleanmusic.room.v1', // { code, room, at } – the listening room you are in (S3), to share its code again
    schemaSnapshot: 'cleanmusic.schema.snapshot.v1', // local pre-migration snapshot (no file access)
    resume: 'cleanmusic.resume.v1', // [{ entry, pos, duration, at }] – long local files, see core/resume.js
    searches: 'cleanmusic.searches.v1', // [string] – recent search terms for the command palette
    session: 'cleanmusic.session.v1', // { items, index, pos, at } – last queue for "continue" on the home page
    later: 'cleanmusic.later.v1', // [entry] – "Später hören" quick list
    podcasts: 'cleanmusic.podcasts.v1', // { subs, progress, inbox, checkedAt, speed, sort } – see core/podcasts.js
    lyricsOffset: 'cleanmusic.lyricsoffset.v1', // { "artist|title": seconds } – per-title offset (C3)
    lyricsCache: 'cleanmusic.lyricscache.v1', // { key: { lines, plain, source, at } } – offline lyrics (C7)
    lyricPicker: 'cleanmusic.lyricpicker.v1', // { favorites, recent, options } – effect menu (B3/B4/B6)
    wrapped: 'cleanmusic.wrapped.v1', // { seen, hidden, sound } – "Dein Jahr 2026" story, see core/wrapped.js
    follow: 'cleanmusic.follow.v1', // { artists, seen, lastCheck, cursor } – followed artists, see core/follow.js
    radioLog: 'cleanmusic.radiolog.v1', // { stations: [{ key, name, at, entries }] } – "Gerade im Radio gelaufen", see core/radiolog.js
    alarm: 'cleanmusic.alarm.v1', // { enabled, time, days, target, snooze, fade, keepAwake, nextAt … } – see core/alarm.js
    ambient: 'cleanmusic.ambient.v1', // { on, master, levels } – background sounds, see core/ambient.js
    sync: 'cleanmusic.sync.v1', // { enabled, device, seq, known, lastSyncAt, identity } – account/device sync bookkeeping
    syncPeers: 'cleanmusic.syncpeers.v1', // { deviceId: { months } } – listening time of the account's other devices, see core/account.js
    homeCards: 'cleanmusic.homecards.v1', // { spotify: at, account: at } – closed cards on the start page
    safety: 'cleanmusic.safety.v1', // { id, at, ignore, pending } – marker of the daily snapshots, see core/safety.js
    quality: 'cleanmusic.quality.v1', // { items: { id: { t, k, c, r, b, s, m, p, at } }, typical } – measured sound quality, see core/quality.js
  };

  window.CMPersist = {
    STORAGE,
    entries: () => Object.entries(STORAGE),
  };
})();
