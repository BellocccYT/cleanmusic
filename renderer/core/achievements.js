'use strict';

/**
 * Optional achievements (window.CMAchievements).
 *
 * Small, local milestones for listening, collecting, discovering and creating.
 * Everything stays on the device: only counters and the unlocked ids are
 * stored in cleanmusic.achievements.v1. The feature can be switched off at any
 * time; existing progress is kept and nothing is sent anywhere.
 *
 * Points: every achievement is worth a few points. Each KEY_COST points earn
 * one "Extra key" that opens one locked supporter extra of the user's choice.
 * That is deliberately only a second, slower path – the public supporter code
 * stays free and much faster, and a donation never buys anything exclusive
 * (see core/supporter.js and LEGAL.md). The claim itself happens in app.js,
 * which checks the supporter list and grants the item; this module stays pure.
 *
 * Loaded before app.js and tested in test/achievements.test.js.
 */
(function () {
  const KEY_COST = 10;
  const MAX_CLAIMS = 100;
  const MAX_UNIQUE = 200;
  const MAX_COUNTER = 1e9;

  const GROUPS = [
    { id: 'listening', label: 'Hören', labelEn: 'Listening', icon: '▶' },
    { id: 'collection', label: 'Sammlung', labelEn: 'Collection', icon: '♥' },
    { id: 'discover', label: 'Entdecken', labelEn: 'Discover', icon: '✦' },
    { id: 'create', label: 'Machen', labelEn: 'Create', icon: '✂' },
    { id: 'together', label: 'Miteinander', labelEn: 'Together', icon: '◎' },
    { id: 'extras', label: 'Extras', labelEn: 'Extras', icon: '♥' },
  ];

  // New cosmetic rewards on top of the app. Nothing that already existed is
  // locked: every badge is a new profile decoration, earned only through
  // achievements. Claiming one spends one achievement key; `requires` keeps the
  // big titles for the long run.
  const BADGES = [
    { id: 'starter', icon: '🌱', name: 'Der Anfang', nameEn: 'The beginning', desc: 'Dein erstes Erfolgs-Abzeichen.', descEn: 'Your first achievement badge.', requires: 0 },
    { id: 'listener', icon: '🎧', name: 'Dauerhörer', nameEn: 'Long-term listener', desc: 'Zehn Erfolge erreicht.', descEn: 'Ten achievements reached.', requires: 10 },
    { id: 'collector', icon: '💎', name: 'Sammler', nameEn: 'Collector', desc: 'Zwanzig Erfolge erreicht.', descEn: 'Twenty achievements reached.', requires: 20 },
    { id: 'explorer', icon: '🧭', name: 'Entdecker', nameEn: 'Explorer', desc: 'Dreißig Erfolge erreicht.', descEn: 'Thirty achievements reached.', requires: 30 },
    { id: 'nightowl', icon: '🌙', name: 'Nachteule', nameEn: 'Night owl', desc: 'Vierzig Erfolge erreicht.', descEn: 'Forty achievements reached.', requires: 40 },
    { id: 'cutter', icon: '✂️', name: 'Schnittmeister', nameEn: 'Cut master', desc: 'Fünfzig Erfolge erreicht.', descEn: 'Fifty achievements reached.', requires: 50 },
    { id: 'archivist', icon: '🗄️', name: 'Archivar', nameEn: 'Archivist', desc: 'Sechzig Erfolge erreicht.', descEn: 'Sixty achievements reached.', requires: 60 },
    { id: 'social', icon: '🤝', name: 'Miteinander', nameEn: 'Together', desc: 'Siebzig Erfolge erreicht.', descEn: 'Seventy achievements reached.', requires: 70 },
    { id: 'audiophile', icon: '🎚️', name: 'Klangfreund', nameEn: 'Sound friend', desc: 'Achtzig Erfolge erreicht.', descEn: 'Eighty achievements reached.', requires: 80 },
    { id: 'completionist', icon: '🏆', name: 'Komplettist', nameEn: 'Completionist', desc: 'Neunzig Erfolge erreicht.', descEn: 'Ninety achievements reached.', requires: 90 },
    { id: 'legend', icon: '👑', name: 'Legende', nameEn: 'Legend', desc: 'Hundert Erfolge erreicht.', descEn: 'One hundred achievements reached.', requires: 100 },
    { id: 'marathon', icon: '🏁', name: 'Marathon', nameEn: 'Marathon', desc: 'Alle Erfolge erreicht.', descEn: 'Every achievement reached.', requires: 112 },
  ];

  const METRICS = {
    plays: { unit: 'Titel', unitEn: 'tracks' },
    minutes: { unit: 'Minuten', unitEn: 'minutes' },
    artists: { unit: 'Artists', unitEn: 'artists' },
    favorites: { unit: 'Favoriten', unitEn: 'favourites' },
    playlists: { unit: 'Playlists', unitEn: 'playlists' },
    local: { unit: 'Titel', unitEn: 'tracks' },
    later: { unit: 'Titel', unitEn: 'tracks' },
    searches: { unit: 'Suchen', unitEn: 'searches' },
    radio: { unit: 'Radio', unitEn: 'radio' },
    mixes: { unit: 'Mixes', unitEn: 'mixes' },
    podcastSubs: { unit: 'Abos', unitEn: 'subscriptions' },
    podcastPlays: { unit: 'Folgen', unitEn: 'episodes' },
    downloads: { unit: 'Downloads', unitEn: 'downloads' },
    cutter: { unit: 'Cutter', unitEn: 'cutter' },
    studio: { unit: 'Exporte', unitEn: 'exports' },
    lyrics: { unit: 'Songtexte', unitEn: 'lyrics' },
    motionStyles: { unit: 'Stile', unitEn: 'styles' },
    themes: { unit: 'Themes', unitEn: 'themes' },
    friends: { unit: 'Freunde', unitEn: 'friends' },
    rooms: { unit: 'Räume', unitEn: 'rooms' },
    shares: { unit: 'Links', unitEn: 'links' },
    extras: { unit: 'Extras', unitEn: 'extras' },
  };

  // Unique metrics count distinct values (a theme id, a motion style, a room).
  const UNIQUE = ['themes', 'motionStyles', 'rooms'];

  const ach = (id, group, metric, target, reward, icon, title, titleEn, desc, descEn) => ({
    id, group, metric, target, reward, icon, title, titleEn, desc, descEn,
  });

  const ACHIEVEMENTS = [
    // Listening – 20
    ach('first-play', 'listening', 'plays', 1, 1, '▶', 'Der erste Ton', 'First sound', 'Spiele deinen ersten Titel.', 'Play your first track.'),
    ach('plays-10', 'listening', 'plays', 10, 1, '🎵', 'Zehn Mal gehört', 'Ten plays', 'Höre 10 Titel.', 'Listen to 10 tracks.'),
    ach('plays-100', 'listening', 'plays', 100, 2, '🎶', 'Hundert Mal gehört', 'A hundred plays', 'Höre 100 Titel.', 'Listen to 100 tracks.'),
    ach('plays-1000', 'listening', 'plays', 1000, 4, '🎼', 'Tausend Mal gehört', 'A thousand plays', 'Höre 1.000 Titel.', 'Listen to 1,000 tracks.'),
    ach('plays-5000', 'listening', 'plays', 5000, 6, '🎧', '5.000 Titel', '5,000 tracks', 'Höre 5.000 Titel.', 'Listen to 5,000 tracks.'),
    ach('plays-10000', 'listening', 'plays', 10000, 8, '🏅', '10.000 Titel', '10,000 tracks', 'Höre 10.000 Titel.', 'Listen to 10,000 tracks.'),
    ach('plays-25000', 'listening', 'plays', 25000, 12, '👑', '25.000 Titel', '25,000 tracks', 'Höre 25.000 Titel.', 'Listen to 25,000 tracks.'),
    ach('minutes-10', 'listening', 'minutes', 10, 1, '⏱', 'Zehn Minuten', 'Ten minutes', 'Höre 10 Minuten Musik.', 'Listen for 10 minutes.'),
    ach('minutes-60', 'listening', 'minutes', 60, 2, '⏰', 'Eine Stunde', 'One hour', 'Höre eine Stunde Musik.', 'Listen for one hour.'),
    ach('minutes-600', 'listening', 'minutes', 600, 2, '🕙', 'Zehn Stunden', 'Ten hours', 'Höre 10 Stunden Musik.', 'Listen for 10 hours.'),
    ach('minutes-3000', 'listening', 'minutes', 3000, 4, '🌙', 'Fünfzig Stunden', 'Fifty hours', 'Höre 50 Stunden Musik.', 'Listen for 50 hours.'),
    ach('minutes-6000', 'listening', 'minutes', 6000, 6, '🌌', '100 Stunden', '100 hours', 'Höre 100 Stunden Musik.', 'Listen for 100 hours.'),
    ach('minutes-15000', 'listening', 'minutes', 15000, 8, '🪐', '250 Stunden', '250 hours', 'Höre 250 Stunden Musik.', 'Listen for 250 hours.'),
    ach('minutes-30000', 'listening', 'minutes', 30000, 12, '🌠', '500 Stunden', '500 hours', 'Höre 500 Stunden Musik.', 'Listen for 500 hours.'),
    ach('minutes-60000', 'listening', 'minutes', 60000, 20, '🏆', '1.000 Stunden', '1,000 hours', 'Höre 1.000 Stunden Musik.', 'Listen for 1,000 hours.'),
    ach('artists-10', 'listening', 'artists', 10, 2, '🎤', 'Zehn Stimmen', 'Ten voices', 'Höre 10 verschiedene Artists.', 'Listen to 10 different artists.'),
    ach('artists-50', 'listening', 'artists', 50, 3, '🌈', 'Fünfzig Stimmen', 'Fifty voices', 'Höre 50 verschiedene Artists.', 'Listen to 50 different artists.'),
    ach('artists-100', 'listening', 'artists', 100, 4, '🎙️', '100 Stimmen', '100 voices', 'Höre 100 verschiedene Artists.', 'Listen to 100 different artists.'),
    ach('artists-250', 'listening', 'artists', 250, 6, '🎚️', '250 Stimmen', '250 voices', 'Höre 250 verschiedene Artists.', 'Listen to 250 different artists.'),
    ach('artists-500', 'listening', 'artists', 500, 10, '🌍', '500 Stimmen', '500 voices', 'Höre 500 verschiedene Artists.', 'Listen to 500 different artists.'),

    // Collection – 21
    ach('fav-1', 'collection', 'favorites', 1, 1, '❤️', 'Erster Favorit', 'First favourite', 'Favorisiere deinen ersten Titel.', 'Favourite your first track.'),
    ach('fav-10', 'collection', 'favorites', 10, 2, '💗', 'Zehn Favoriten', 'Ten favourites', 'Sammle 10 Favoriten.', 'Collect 10 favourites.'),
    ach('fav-50', 'collection', 'favorites', 50, 3, '💖', 'Fünfzig Favoriten', 'Fifty favourites', 'Sammle 50 Favoriten.', 'Collect 50 favourites.'),
    ach('fav-100', 'collection', 'favorites', 100, 4, '💝', '100 Favoriten', '100 favourites', 'Sammle 100 Favoriten.', 'Collect 100 favourites.'),
    ach('fav-250', 'collection', 'favorites', 250, 6, '💞', '250 Favoriten', '250 favourites', 'Sammle 250 Favoriten.', 'Collect 250 favourites.'),
    ach('fav-500', 'collection', 'favorites', 500, 10, '💘', '500 Favoriten', '500 favourites', 'Sammle 500 Favoriten.', 'Collect 500 favourites.'),
    ach('playlist-1', 'collection', 'playlists', 1, 1, '≡', 'Erste Playlist', 'First playlist', 'Lege deine erste eigene Playlist an.', 'Create your first playlist.'),
    ach('playlist-5', 'collection', 'playlists', 5, 2, '📋', 'Fünf Listen', 'Five lists', 'Lege 5 Playlists an.', 'Create 5 playlists.'),
    ach('playlist-10', 'collection', 'playlists', 10, 2, '📚', 'Zehn Listen', 'Ten lists', 'Lege 10 Playlists an.', 'Create 10 playlists.'),
    ach('playlist-25', 'collection', 'playlists', 25, 4, '🗂️', '25 Listen', '25 lists', 'Lege 25 Playlists an.', 'Create 25 playlists.'),
    ach('playlist-50', 'collection', 'playlists', 50, 8, '🗃️', '50 Listen', '50 lists', 'Lege 50 Playlists an.', 'Create 50 playlists.'),
    ach('local-1', 'collection', 'local', 1, 1, '📁', 'Eigene Musik', 'Your own music', 'Binde deinen ersten lokalen Titel ein.', 'Add your first local track.'),
    ach('local-10', 'collection', 'local', 10, 2, '🎧', 'Zehn eigene Titel', 'Ten own tracks', 'Binde 10 lokale Titel ein.', 'Add 10 local tracks.'),
    ach('local-50', 'collection', 'local', 50, 3, '📂', '50 eigene Titel', '50 own tracks', 'Binde 50 lokale Titel ein.', 'Add 50 local tracks.'),
    ach('local-100', 'collection', 'local', 100, 3, '💽', 'Eigene Bibliothek', 'Own library', 'Binde 100 lokale Titel ein.', 'Add 100 local tracks.'),
    ach('local-500', 'collection', 'local', 500, 6, '💿', '500 eigene Titel', '500 own tracks', 'Binde 500 lokale Titel ein.', 'Add 500 local tracks.'),
    ach('local-1000', 'collection', 'local', 1000, 10, '🏛️', '1.000 eigene Titel', '1,000 own tracks', 'Binde 1.000 lokale Titel ein.', 'Add 1,000 local tracks.'),
    ach('later-1', 'collection', 'later', 1, 1, '🕘', 'Später hören', 'Listen later', 'Lege deinen ersten Titel auf „Später hören“.', 'Put your first track on “Listen later”.'),
    ach('later-10', 'collection', 'later', 10, 2, '📌', '10 für später', '10 for later', 'Lege 10 Titel auf „Später hören“.', 'Put 10 tracks on “Listen later”.'),
    ach('later-50', 'collection', 'later', 50, 3, '🗒️', '50 für später', '50 for later', 'Lege 50 Titel auf „Später hören“.', 'Put 50 tracks on “Listen later”.'),
    ach('later-100', 'collection', 'later', 100, 5, '📔', '100 für später', '100 for later', 'Lege 100 Titel auf „Später hören“.', 'Put 100 tracks on “Listen later”.'),

    // Discover – 22
    ach('search-1', 'discover', 'searches', 1, 1, '🔎', 'Neugierig', 'Curious', 'Starte deine erste Suche.', 'Start your first search.'),
    ach('search-10', 'discover', 'searches', 10, 1, '🧭', 'Zehn Suchen', 'Ten searches', 'Starte 10 Suchen.', 'Start 10 searches.'),
    ach('search-25', 'discover', 'searches', 25, 2, '🔭', 'Sucher', 'Searcher', 'Starte 25 Suchen.', 'Start 25 searches.'),
    ach('search-100', 'discover', 'searches', 100, 3, '🗺️', '100 Suchen', '100 searches', 'Starte 100 Suchen.', 'Start 100 searches.'),
    ach('search-250', 'discover', 'searches', 250, 5, '🧠', '250 Suchen', '250 searches', 'Starte 250 Suchen.', 'Start 250 searches.'),
    ach('search-500', 'discover', 'searches', 500, 8, '🔬', '500 Suchen', '500 searches', 'Starte 500 Suchen.', 'Start 500 searches.'),
    ach('radio-1', 'discover', 'radio', 1, 1, '📻', 'Auf Sendung', 'On air', 'Höre deinen ersten Radiosender.', 'Listen to your first radio station.'),
    ach('radio-10', 'discover', 'radio', 10, 2, '📡', 'Zehn Sender', 'Ten stations', 'Höre 10 Radiosender.', 'Listen to 10 radio stations.'),
    ach('radio-50', 'discover', 'radio', 50, 4, '🌐', '50 Sender', '50 stations', 'Höre 50 Radiosender.', 'Listen to 50 radio stations.'),
    ach('radio-100', 'discover', 'radio', 100, 6, '🛰️', '100 Sender', '100 stations', 'Höre 100 Radiosender.', 'Listen to 100 radio stations.'),
    ach('mix-1', 'discover', 'mixes', 1, 1, '✨', 'Mix entdeckt', 'Mix discovered', 'Starte deinen ersten Smart Mix.', 'Start your first smart mix.'),
    ach('mix-10', 'discover', 'mixes', 10, 2, '🎛️', 'Zehn Mixe', 'Ten mixes', 'Starte 10 Smart Mixes.', 'Start 10 smart mixes.'),
    ach('mix-50', 'discover', 'mixes', 50, 4, '🎚️', '50 Mixe', '50 mixes', 'Starte 50 Smart Mixes.', 'Start 50 smart mixes.'),
    ach('mix-100', 'discover', 'mixes', 100, 6, '🪩', '100 Mixe', '100 mixes', 'Starte 100 Smart Mixes.', 'Start 100 smart mixes.'),
    ach('podcast-sub-1', 'discover', 'podcastSubs', 1, 1, '🎙️', 'Abonniert', 'Subscribed', 'Abonniere deinen ersten Podcast.', 'Subscribe to your first podcast.'),
    ach('podcast-sub-5', 'discover', 'podcastSubs', 5, 2, '🎧', 'Podcast-Fan', 'Podcast fan', 'Abonniere 5 Podcasts.', 'Subscribe to 5 podcasts.'),
    ach('podcast-sub-10', 'discover', 'podcastSubs', 10, 3, '🎚️', 'Zehn Podcasts', 'Ten podcasts', 'Abonniere 10 Podcasts.', 'Subscribe to 10 podcasts.'),
    ach('podcast-sub-25', 'discover', 'podcastSubs', 25, 5, '📚', '25 Podcasts', '25 podcasts', 'Abonniere 25 Podcasts.', 'Subscribe to 25 podcasts.'),
    ach('podcast-play-1', 'discover', 'podcastPlays', 1, 1, '▶️', 'Erste Folge', 'First episode', 'Höre deine erste Podcast-Folge.', 'Listen to your first podcast episode.'),
    ach('podcast-play-10', 'discover', 'podcastPlays', 10, 2, '⏯️', 'Zehn Folgen', 'Ten episodes', 'Höre 10 Podcast-Folgen.', 'Listen to 10 podcast episodes.'),
    ach('podcast-play-50', 'discover', 'podcastPlays', 50, 4, '🎧', '50 Folgen', '50 episodes', 'Höre 50 Podcast-Folgen.', 'Listen to 50 podcast episodes.'),
    ach('podcast-play-100', 'discover', 'podcastPlays', 100, 6, '🎙️', '100 Folgen', '100 episodes', 'Höre 100 Podcast-Folgen.', 'Listen to 100 podcast episodes.'),

    // Create – 28
    ach('cutter-1', 'create', 'cutter', 1, 1, '✂️', 'Im Cutter', 'In the cutter', 'Öffne den Cutter-Modus.', 'Open the cutter mode.'),
    ach('cutter-10', 'create', 'cutter', 10, 2, '🎬', 'Zehn Cutter-Sessions', 'Ten cutter sessions', 'Öffne den Cutter-Modus 10 Mal.', 'Open the cutter mode 10 times.'),
    ach('cutter-25', 'create', 'cutter', 25, 4, '🎞️', '25 Cutter-Sessions', '25 cutter sessions', 'Öffne den Cutter-Modus 25 Mal.', 'Open the cutter mode 25 times.'),
    ach('download-1', 'create', 'downloads', 1, 1, '⬇️', 'Erster Download', 'First download', 'Lade deinen ersten freien Titel herunter.', 'Download your first free track.'),
    ach('download-10', 'create', 'downloads', 10, 2, '📥', 'Zehn Downloads', 'Ten downloads', 'Lade 10 freie Titel herunter.', 'Download 10 free tracks.'),
    ach('download-50', 'create', 'downloads', 50, 3, '📦', '50 Downloads', '50 downloads', 'Lade 50 freie Titel herunter.', 'Download 50 free tracks.'),
    ach('download-100', 'create', 'downloads', 100, 5, '🧰', '100 Downloads', '100 downloads', 'Lade 100 freie Titel herunter.', 'Download 100 free tracks.'),
    ach('download-250', 'create', 'downloads', 250, 8, '🗄️', '250 Downloads', '250 downloads', 'Lade 250 freie Titel herunter.', 'Download 250 free tracks.'),
    ach('studio-1', 'create', 'studio', 1, 2, '🎚️', 'Studio-Export', 'Studio export', 'Exportiere dein erstes Studio-Projekt.', 'Export your first studio project.'),
    ach('studio-5', 'create', 'studio', 5, 3, '🎛️', 'Fünf Studio-Exporte', 'Five studio exports', 'Exportiere 5 Studio-Projekte.', 'Export 5 studio projects.'),
    ach('studio-10', 'create', 'studio', 10, 5, '🎚️', 'Zehn Studio-Exporte', 'Ten studio exports', 'Exportiere 10 Studio-Projekte.', 'Export 10 studio projects.'),
    ach('studio-25', 'create', 'studio', 25, 8, '🏗️', '25 Studio-Exporte', '25 studio exports', 'Exportiere 25 Studio-Projekte.', 'Export 25 studio projects.'),
    ach('lyrics-1', 'create', 'lyrics', 1, 1, '📝', 'Mitlesen', 'Sing along', 'Zeige deinen ersten Songtext an.', 'Show your first lyrics.'),
    ach('lyrics-10', 'create', 'lyrics', 10, 2, '🎤', 'Songtext-Fan', 'Lyrics fan', 'Zeige 10 Songtexte an.', 'Show lyrics 10 times.'),
    ach('lyrics-50', 'create', 'lyrics', 50, 3, '📖', '50 Songtexte', '50 lyrics', 'Zeige 50 Songtexte an.', 'Show lyrics 50 times.'),
    ach('lyrics-100', 'create', 'lyrics', 100, 5, '📚', '100 Songtexte', '100 lyrics', 'Zeige 100 Songtexte an.', 'Show lyrics 100 times.'),
    ach('lyrics-250', 'create', 'lyrics', 250, 8, '🎼', '250 Songtexte', '250 lyrics', 'Zeige 250 Songtexte an.', 'Show lyrics 250 times.'),
    ach('motion-1', 'create', 'motionStyles', 1, 1, '🌀', 'Motion', 'Motion', 'Öffne deinen ersten Motion-Songtext.', 'Open your first motion lyric style.'),
    ach('motion-5', 'create', 'motionStyles', 5, 2, '🎨', 'Fünf Stile', 'Five styles', 'Probiere 5 Motion-Songtext-Stile aus.', 'Try 5 motion lyric styles.'),
    ach('motion-10', 'create', 'motionStyles', 10, 3, '🖌️', 'Zehn Stile', 'Ten styles', 'Probiere 10 Motion-Songtext-Stile aus.', 'Try 10 motion lyric styles.'),
    ach('motion-15', 'create', 'motionStyles', 15, 4, '🖼️', '15 Stile', '15 styles', 'Probiere 15 Motion-Songtext-Stile aus.', 'Try 15 motion lyric styles.'),
    ach('motion-20', 'create', 'motionStyles', 20, 5, '🌠', '20 Stile', '20 styles', 'Probiere 20 Motion-Songtext-Stile aus.', 'Try 20 motion lyric styles.'),
    ach('motion-25', 'create', 'motionStyles', 25, 7, '🎭', '25 Stile', '25 styles', 'Probiere 25 Motion-Songtext-Stile aus.', 'Try 25 motion lyric styles.'),
    ach('motion-27', 'create', 'motionStyles', 27, 10, '🌈', 'Alle 27 Stile', 'All 27 styles', 'Probiere alle 27 Motion-Songtext-Stile aus.', 'Try all 27 motion lyric styles.'),
    ach('theme-1', 'create', 'themes', 1, 1, '🌗', 'Neuer Look', 'New look', 'Wechsle zum ersten Mal das Theme.', 'Change the theme for the first time.'),
    ach('theme-5', 'create', 'themes', 5, 2, '🌈', 'Fünf Looks', 'Five looks', 'Probiere 5 Themes aus.', 'Try 5 themes.'),
    ach('theme-10', 'create', 'themes', 10, 3, '🎨', 'Zehn Looks', 'Ten looks', 'Probiere 10 Themes aus.', 'Try 10 themes.'),
    ach('theme-16', 'create', 'themes', 16, 6, '💎', 'Alle 16 Themes', 'All 16 themes', 'Probiere alle 16 Themes aus.', 'Try all 16 themes.'),

    // Together – 13
    ach('friend-1', 'together', 'friends', 1, 2, '👥', 'Verbunden', 'Connected', 'Sei mit deinem ersten Freund verbunden.', 'Connect with your first friend.'),
    ach('friend-5', 'together', 'friends', 5, 3, '🫂', 'Fünf Freunde', 'Five friends', 'Sei mit 5 Freunden verbunden.', 'Connect with 5 friends.'),
    ach('friend-10', 'together', 'friends', 10, 4, '🧑‍🤝‍🧑', 'Zehn Freunde', 'Ten friends', 'Sei mit 10 Freunden verbunden.', 'Connect with 10 friends.'),
    ach('friend-25', 'together', 'friends', 25, 6, '🎉', '25 Freunde', '25 friends', 'Sei mit 25 Freunden verbunden.', 'Connect with 25 friends.'),
    ach('friend-50', 'together', 'friends', 50, 10, '🌍', '50 Freunde', '50 friends', 'Sei mit 50 Freunden verbunden.', 'Connect with 50 friends.'),
    ach('room-1', 'together', 'rooms', 1, 2, '🎧', 'Gemeinsam hören', 'Listen together', 'Betritt deinen ersten Raum.', 'Join your first room.'),
    ach('room-5', 'together', 'rooms', 5, 3, '🏠', 'Fünf Räume', 'Five rooms', 'Betritt 5 verschiedene Räume.', 'Join 5 different rooms.'),
    ach('room-10', 'together', 'rooms', 10, 4, '🎪', 'Zehn Räume', 'Ten rooms', 'Betritt 10 verschiedene Räume.', 'Join 10 different rooms.'),
    ach('room-25', 'together', 'rooms', 25, 6, '🌃', '25 Räume', '25 rooms', 'Betritt 25 verschiedene Räume.', 'Join 25 different rooms.'),
    ach('share-1', 'together', 'shares', 1, 1, '🔗', 'Geteilt', 'Shared', 'Teile deine erste Playlist.', 'Share your first playlist.'),
    ach('share-5', 'together', 'shares', 5, 2, '📤', 'Fünf geteilte Listen', 'Five shared lists', 'Teile 5 Playlists.', 'Share 5 playlists.'),
    ach('share-10', 'together', 'shares', 10, 3, '📣', 'Zehn geteilte Listen', 'Ten shared lists', 'Teile 10 Playlists.', 'Share 10 playlists.'),
    ach('share-25', 'together', 'shares', 25, 5, '🌐', '25 geteilte Listen', '25 shared lists', 'Teile 25 Playlists.', 'Share 25 playlists.'),

    // Extras – 8
    ach('extra-1', 'extras', 'extras', 1, 2, '🔑', 'Erstes Extra', 'First extra', 'Schalte dein erstes Extra frei.', 'Unlock your first extra.'),
    ach('extra-3', 'extras', 'extras', 3, 3, '💫', 'Extras-Sammler', 'Extra collector', 'Schalte 3 Extras frei.', 'Unlock 3 extras.'),
    ach('extra-5', 'extras', 'extras', 5, 4, '🗝️', 'Fünf Extras', 'Five extras', 'Schalte 5 Extras frei.', 'Unlock 5 extras.'),
    ach('extra-10', 'extras', 'extras', 10, 6, '💠', 'Zehn Extras', 'Ten extras', 'Schalte 10 Extras frei.', 'Unlock 10 extras.'),
    ach('extra-20', 'extras', 'extras', 20, 8, '🌟', '20 Extras', '20 extras', 'Schalte 20 Extras frei.', 'Unlock 20 extras.'),
    ach('extra-30', 'extras', 'extras', 30, 10, '👑', '30 Extras', '30 extras', 'Schalte 30 Extras frei.', 'Unlock 30 extras.'),
    ach('extra-40', 'extras', 'extras', 40, 12, '🏆', '40 Extras', '40 extras', 'Schalte 40 Extras frei.', 'Unlock 40 extras.'),
    ach('extra-46', 'extras', 'extras', 46, 20, '🎖️', 'Alle Extras', 'All extras', 'Schalte alle 46 Extras frei.', 'Unlock all 46 extras.'),
  ];

  const BY_ID = Object.fromEntries(ACHIEVEMENTS.map((entry) => [entry.id, entry]));
  const BADGE_BY_ID = Object.fromEntries(BADGES.map((badge) => [badge.id, badge]));
  const GROUP_BY_ID = Object.fromEntries(GROUPS.map((group) => [group.id, group]));
  const METRIC_NAMES = new Set(Object.keys(METRICS));
  const UNIQUE_SET = new Set(UNIQUE);

  function at(value) {
    return Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : Date.now();
  }

  function number(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(MAX_COUNTER, Math.round(n * 100) / 100);
  }

  function cleanUnique(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    UNIQUE.forEach((metric) => {
      const list = Array.isArray(raw[metric]) ? raw[metric] : [];
      const values = list
        .filter((value) => typeof value === 'string' && value.trim())
        .map((value) => value.trim().slice(0, 80))
        .filter((value, index, all) => all.indexOf(value) === index)
        .slice(0, MAX_UNIQUE);
      out[metric] = values;
    });
    return out;
  }

  function cleanClaims(raw) {
    const list = Array.isArray(raw) ? raw : [];
    const out = [];
    const seen = new Set();
    list.forEach((claim) => {
      if (!claim || typeof claim !== 'object') return;
      const kind = typeof claim.kind === 'string' ? claim.kind.trim().slice(0, 40) : '';
      const id = typeof claim.id === 'string' ? claim.id.trim().slice(0, 80) : '';
      if (!kind || !id) return;
      const key = `${kind}:${id}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ kind, id, at: Number(claim.at) || 0 });
    });
    return out.slice(-MAX_CLAIMS);
  }

  function clean(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const counters = {};
    const source = raw.counters && typeof raw.counters === 'object' && !Array.isArray(raw.counters) ? raw.counters : {};
    Object.entries(source).forEach(([metric, value]) => {
      if (!METRIC_NAMES.has(metric)) return;
      counters[metric] = number(value);
    });
    const unlocked = {};
    const stored = raw.unlocked && typeof raw.unlocked === 'object' && !Array.isArray(raw.unlocked) ? raw.unlocked : {};
    Object.entries(stored).forEach(([id, value]) => {
      if (BY_ID[id]) unlocked[id] = Number(value) || 0;
    });
    const claims = cleanClaims(raw.claims);
    const activeBadge =
      BADGES.some((badge) => badge.id === raw.activeBadge) &&
      claims.some((claim) => claim.kind === 'badge' && claim.id === raw.activeBadge)
        ? String(raw.activeBadge)
        : '';
    return {
      enabled: raw.enabled !== false,
      sound: raw.sound !== false,
      counters,
      unlocked,
      claims,
      unique: cleanUnique(raw.unique),
      activeBadge,
      lastAt: Number(raw.lastAt) || 0,
    };
  }

  function fresh(now) {
    return {
      enabled: true,
      sound: true,
      counters: {},
      unlocked: {},
      claims: [],
      unique: { themes: [], motionStyles: [], rooms: [] },
      activeBadge: '',
      lastAt: Number(now) || 0,
    };
  }

  function ensure(state) {
    return clean(state) || fresh();
  }

  function valueOf(state, metric) {
    const base = ensure(state);
    return number(base.counters[metric]);
  }

  function unlockedAt(state, id) {
    const base = ensure(state);
    return Number(base.unlocked[id]) || 0;
  }

  function isUnlocked(state, id) {
    return Boolean(BY_ID[id] && unlockedAt(state, id));
  }

  function points(state) {
    const base = ensure(state);
    return ACHIEVEMENTS.reduce((sum, entry) => sum + (base.unlocked[entry.id] ? entry.reward : 0), 0);
  }

  function spent(state) {
    return ensure(state).claims.length * KEY_COST;
  }

  function availableKeys(state) {
    return Math.max(0, Math.floor(points(state) / KEY_COST) - ensure(state).claims.length);
  }

  function nextKeyIn(state) {
    if (availableKeys(state) > 0) return 0;
    const rest = points(state) % KEY_COST;
    return rest === 0 ? KEY_COST : KEY_COST - rest;
  }

  function overview(state) {
    const base = ensure(state);
    const done = ACHIEVEMENTS.filter((entry) => base.unlocked[entry.id]).length;
    return {
      enabled: base.enabled,
      total: ACHIEVEMENTS.length,
      done,
      percent: ACHIEVEMENTS.length ? Math.round((done / ACHIEVEMENTS.length) * 100) : 0,
      points: points(base),
      spent: spent(base),
      available: availableKeys(base),
      nextKeyIn: nextKeyIn(base),
      keyCost: KEY_COST,
      badgesTotal: BADGES.length,
      badgesDone: claimedBadges(base).length,
    };
  }

  function progress(state, achievement) {
    const def = typeof achievement === 'string' ? BY_ID[achievement] : achievement;
    if (!def) return { value: 0, target: 1, ratio: 0, done: false, at: 0 };
    const base = ensure(state);
    const done = Boolean(base.unlocked[def.id]);
    const value = Math.min(def.target, number(base.counters[def.metric]));
    return {
      value: done ? def.target : value,
      target: def.target,
      ratio: done ? 1 : Math.max(0, Math.min(1, value / def.target)),
      done,
      at: Number(base.unlocked[def.id]) || 0,
    };
  }

  function unlockNew(base, now) {
    const before = new Set(Object.keys(base.unlocked));
    const newly = [];
    ACHIEVEMENTS.forEach((entry) => {
      if (base.unlocked[entry.id]) return;
      if (number(base.counters[entry.metric]) >= entry.target) {
        base.unlocked[entry.id] = now;
        newly.push(entry);
      }
    });
    return { state: base, unlocked: newly, changed: newly.length > 0 || Object.keys(base.unlocked).length !== before.size };
  }

  function sync(state, metrics, now) {
    const base = ensure(state);
    const incoming = metrics && typeof metrics === 'object' && !Array.isArray(metrics) ? metrics : {};
    let changed = false;
    Object.entries(incoming).forEach(([metric, value]) => {
      if (!METRIC_NAMES.has(metric) || UNIQUE_SET.has(metric)) return;
      const next = number(value);
      if (next > number(base.counters[metric])) {
        base.counters[metric] = next;
        changed = true;
      }
    });
    const evaluated = unlockNew(base, at(now));
    const result = { state: evaluated.state, unlocked: evaluated.unlocked, changed: changed || evaluated.changed };
    if (changed || evaluated.changed) base.lastAt = at(now);
    return result;
  }

  function bump(state, metric, amount, now) {
    const base = ensure(state);
    if (!METRIC_NAMES.has(metric) || UNIQUE_SET.has(metric)) {
      return { state: base, unlocked: [], changed: false };
    }
    const add = number(amount);
    if (!add) return { state: base, unlocked: [], changed: false };
    base.counters[metric] = number(number(base.counters[metric]) + add);
    base.lastAt = at(now);
    const evaluated = unlockNew(base, at(now));
    return { state: evaluated.state, unlocked: evaluated.unlocked, changed: true };
  }

  function mark(state, metric, key, now) {
    const base = ensure(state);
    if (!UNIQUE_SET.has(metric)) return { state: base, unlocked: [], changed: false };
    const value = typeof key === 'string' ? key.trim().slice(0, 80) : '';
    if (!value) return { state: base, unlocked: [], changed: false };
    const list = base.unique[metric] || (base.unique[metric] = []);
    if (list.includes(value)) return { state: base, unlocked: [], changed: false };
    list.push(value);
    base.unique[metric] = list.slice(0, MAX_UNIQUE);
    base.counters[metric] = number(base.unique[metric].length);
    base.lastAt = at(now);
    const evaluated = unlockNew(base, at(now));
    return { state: evaluated.state, unlocked: evaluated.unlocked, changed: true };
  }

  function setEnabled(state, enabled) {
    const base = ensure(state);
    base.enabled = Boolean(enabled);
    return base;
  }

  function setSound(state, sound) {
    const base = ensure(state);
    base.sound = Boolean(sound);
    return base;
  }

  function claim(state, kind, id, now) {
    const base = ensure(state);
    const usableKind = typeof kind === 'string' ? kind.trim().slice(0, 40) : '';
    const usableId = typeof id === 'string' ? id.trim().slice(0, 80) : '';
    if (!usableKind || !usableId) return { ok: false, reason: 'invalid', state: base };
    if (!availableKeys(base)) return { ok: false, reason: 'no-key', state: base };
    if (base.claims.some((entry) => entry.kind === usableKind && entry.id === usableId)) {
      return { ok: false, reason: 'already', state: base };
    }
    base.claims.push({ kind: usableKind, id: usableId, at: at(now) });
    base.claims = base.claims.slice(-MAX_CLAIMS);
    base.lastAt = at(now);
    return { ok: true, reason: '', state: base };
  }

  /* --- new profile badges (the only thing achievement keys unlock now) -- */

  function claimedBadges(state) {
    return ensure(state)
      .claims.filter((claim) => claim.kind === 'badge' && BADGE_BY_ID[claim.id])
      .map((claim) => claim.id);
  }

  function hasBadge(state, id) {
    return claimedBadges(state).includes(String(id));
  }

  function badgeStatus(state, badge) {
    const def = typeof badge === 'string' ? BADGE_BY_ID[badge] : badge;
    const base = ensure(state);
    if (!def) return { claimed: false, active: false, locked: true, claimable: false, requirement: 0 };
    const done = overview(base).done;
    const claimed = hasBadge(base, def.id);
    const locked = done < def.requires;
    return {
      claimed,
      active: base.activeBadge === def.id,
      locked,
      claimable: !claimed && !locked && availableKeys(base) > 0,
      requirement: def.requires,
      done,
    };
  }

  function claimBadge(state, id, now) {
    const base = ensure(state);
    const badge = BADGE_BY_ID[String(id)];
    if (!badge) return { ok: false, reason: 'invalid', state: base };
    if (hasBadge(base, badge.id)) return { ok: false, reason: 'already', state: base };
    if (overview(base).done < badge.requires) return { ok: false, reason: 'locked', state: base };
    if (!availableKeys(base)) return { ok: false, reason: 'no-key', state: base };
    base.claims.push({ kind: 'badge', id: badge.id, at: at(now) });
    base.claims = base.claims.slice(-MAX_CLAIMS);
    if (!base.activeBadge) base.activeBadge = badge.id;
    base.lastAt = at(now);
    return { ok: true, reason: '', state: base, badge };
  }

  function setActiveBadge(state, id) {
    const base = ensure(state);
    if (!id) return Object.assign({}, base, { activeBadge: '' });
    if (!hasBadge(base, id)) return base;
    return Object.assign({}, base, { activeBadge: String(id) });
  }

  function badgeText(badge, lang) {
    if (!badge) return { name: '', desc: '' };
    return {
      name: lang === 'en' && badge.nameEn ? badge.nameEn : badge.name,
      desc: lang === 'en' && badge.descEn ? badge.descEn : badge.desc,
      icon: badge.icon || '★',
    };
  }

  function merge(local, incoming) {
    const base = clean(local);
    const add = clean(incoming);
    if (!base) return add || fresh();
    if (!add) return base;
    Object.entries(add.counters).forEach(([metric, value]) => {
      base.counters[metric] = Math.max(number(base.counters[metric]), number(value));
    });
    Object.entries(add.unlocked).forEach(([id, stamp]) => {
      if (!base.unlocked[id] || (stamp && stamp < base.unlocked[id])) base.unlocked[id] = stamp;
    });
    const claims = new Map(base.claims.map((entry) => [`${entry.kind}:${entry.id}`, entry]));
    add.claims.forEach((entry) => {
      const key = `${entry.kind}:${entry.id}`;
      if (!claims.has(key)) claims.set(key, entry);
    });
    base.claims = Array.from(claims.values()).slice(-MAX_CLAIMS);
    UNIQUE.forEach((metric) => {
      const values = (base.unique[metric] || []).concat(add.unique[metric] || []);
      base.unique[metric] = values
        .filter((value, index, all) => all.indexOf(value) === index)
        .slice(0, MAX_UNIQUE);
      if (base.unique[metric].length > number(base.counters[metric])) {
        base.counters[metric] = number(base.unique[metric].length);
      }
    });
    base.lastAt = Math.max(Number(base.lastAt) || 0, Number(add.lastAt) || 0);
    // The local switch is a choice, not progress – keep it.
    return base;
  }

  function formatMetric(metric, value, lang) {
    const n = number(value);
    if (metric === 'minutes' && n >= 60) {
      const hours = n / 60;
      const text = hours >= 10 ? Math.round(hours).toString() : (Math.round(hours * 10) / 10).toString();
      return `${text} h`;
    }
    if (metric === 'minutes') {
      return `${Math.round(n)} ${lang === 'en' ? 'min' : 'Min.'}`;
    }
    return String(Math.round(n));
  }

  function formatProgress(metric, value, target, lang) {
    const def = METRICS[metric] || { unit: '', unitEn: '' };
    if (metric === 'minutes') {
      return `${formatMetric(metric, value, lang)} / ${formatMetric(metric, target, lang)}`;
    }
    const unit = lang === 'en' ? def.unitEn : def.unit;
    return `${formatMetric(metric, value, lang)} / ${Math.round(target)}${unit ? ` ${unit}` : ''}`;
  }

  function text(def, lang) {
    if (!def) return { title: '', desc: '', group: '', label: '' };
    const group = GROUP_BY_ID[def.group] || { label: '', labelEn: '', icon: '' };
    return {
      title: lang === 'en' && def.titleEn ? def.titleEn : def.title,
      desc: lang === 'en' && def.descEn ? def.descEn : def.desc,
      group: lang === 'en' && group.labelEn ? group.labelEn : group.label,
      label: lang === 'en' && group.labelEn ? group.labelEn : group.label,
      icon: def.icon || group.icon || '★',
    };
  }

  window.CMAchievements = {
    KEY_COST,
    GROUPS,
    BADGES,
    METRICS,
    ACHIEVEMENTS,
    UNIQUE,
    clean,
    fresh,
    ensure,
    valueOf,
    isUnlocked,
    unlockedAt,
    points,
    spent,
    availableKeys,
    nextKeyIn,
    overview,
    progress,
    sync,
    bump,
    mark,
    setEnabled,
    setSound,
    claim,
    claimedBadges,
    hasBadge,
    badgeStatus,
    claimBadge,
    setActiveBadge,
    badgeText,
    merge,
    formatMetric,
    formatProgress,
    text,
  };
})();
