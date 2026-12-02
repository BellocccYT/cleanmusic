'use strict';

/**
 * Unit tests for podcasts (renderer/core/podcasts.js): XML/RSS/Atom parsing,
 * durations and dates, search results, subscriptions and "new episodes",
 * progress ("continue", "played", next episode), speed and backup merge.
 * No network.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '..', 'renderer', 'core', 'podcasts.js');
const sandbox = { window: {}, URL };
vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
const P = sandbox.window.CMPodcasts;
assert.ok(P, 'window.CMPodcasts fehlt');
assert.equal(require(file), require(file), 'auch per require ladbar (main.js)');

let checks = 0;
function check(name, run) {
  run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const FEED = 'https://feeds.example.org/show.xml';
const DAY = 24 * 60 * 60 * 1000;

const rss = `\ufeff<?xml version="1.0" encoding="UTF-8"?>
<!-- Kommentar -->
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
  xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Smoke &amp; Spiegel</title>
    <link>https://example.org/show</link>
    <atom:link href="https://feeds.example.org/show.xml" rel="self" type="application/rss+xml"/>
    <language>de-DE</language>
    <itunes:author>Rauch Studios</itunes:author>
    <itunes:image href="https://cdn.example.org/cover.jpg"/>
    <description><![CDATA[<p>Ein <b>Podcast</b> über Rauch.</p><script>alert(1)</script><p>Zweiter Absatz &amp; mehr</p>]]></description>
    <item>
      <title>Folge 2: Nebel</title>
      <guid isPermaLink="false">ep-2</guid>
      <pubDate>Tue, 02 Dec 2025 10:00:00 +0100</pubDate>
      <itunes:duration>1:02:03</itunes:duration>
      <itunes:episode>2</itunes:episode>
      <itunes:season>1</itunes:season>
      <enclosure url="https://cdn.example.org/ep2.mp3" length="12345" type="audio/mpeg"/>
      <description>&lt;p&gt;Nebel &amp;amp; Licht&lt;/p&gt;&lt;img src="x" onerror="alert(1)"&gt;</description>
      <itunes:image href="https://cdn.example.org/ep2.jpg"/>
      <link>https://example.org/show/2</link>
    </item>
    <item>
      <title>Folge 1: Rauch</title>
      <guid>ep-1</guid>
      <pubDate>Mon, 01 Dec 2025 09:30:00 GMT</pubDate>
      <itunes:duration>3600</itunes:duration>
      <enclosure url="/media/ep1.m4a" type="audio/x-m4a" length="999">
      <content:encoded><![CDATA[<p>Erste <i>Folge</i>.</p>]]></content:encoded>
    </item>
    <item>
      <title>Nur Text, keine Datei</title>
      <guid>no-audio</guid>
      <pubDate>Wed, 03 Dec 2025 10:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Trailer</title>
      <guid>trailer</guid>
      <pubDate>Sun, 30 Nov 2025 08:00:00 GMT</pubDate>
      <itunes:duration>02:30</itunes:duration>
      <itunes:episodeType>trailer</itunes:episodeType>
      <enclosure url="https://cdn.example.org/trailer.mp3" type="audio/mpeg"></enclosure>
    </item>
    <item>
      <title>Doppelt</title>
      <guid>ep-1</guid>
      <enclosure url="https://cdn.example.org/dupe.mp3" type="audio/mpeg"/>
    </item>
  </channel>
</rss>`;

check('parseXml: CDATA, Entities, Kommentare, Attribute mit ">"', () => {
  const doc = P.parseXml('<a x="1 > 2" y=\'z\'><!-- c --><b>&lt;Hi&gt; &#228;&#x1F600;</b><c><![CDATA[<raw> &amp;]]></c></a>');
  const a = doc.children[0];
  assert.equal(a.name, 'a');
  assert.equal(a.attrs.x, '1 > 2');
  assert.equal(a.attrs.y, 'z');
  assert.equal(a.children[0].text, '<Hi> ä😀');
  assert.equal(a.children[1].text, '<raw> &amp;', 'CDATA bleibt wörtlich');
});

check('parseXml: DOCTYPE wird übersprungen, keine Entity-Expansion', () => {
  const bomb = `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><rss><channel><title>&lol2;</title></channel></rss>`;
  const doc = P.parseXml(bomb);
  const rssNode = doc.children.find((node) => node.name === 'rss');
  assert.ok(rssNode);
  assert.equal(rssNode.children[0].children[0].text, '&lol2;', 'unbekannte Entity bleibt Text');
});

check('parseXml: tolerant bei offenen und fremden Schluss-Tags', () => {
  const doc = P.parseXml('<root><a><b>eins</a><c>zwei</c></x></root>');
  const root = doc.children[0];
  assert.deepEqual(plain(root.children.map((node) => node.name)), ['a', 'c']);
  assert.equal(root.children[0].children[0].text, 'eins');
});

check('parseXml: Grenzen für Knoten und Tiefe', () => {
  const many = '<r>' + '<i/>'.repeat(50) + '</r>';
  const doc = P.parseXml(many, { nodes: 10, depth: 64, nodeText: 100 });
  assert.equal(doc.children[0].children.length, 9, 'höchstens 10 Elemente');
  const deep = '<a>'.repeat(200) + 'x';
  const tree = P.parseXml(deep, { nodes: 1000, depth: 8, nodeText: 100 });
  let depth = 0;
  let node = tree;
  while (node.children.length) {
    node = node.children[0];
    depth += 1;
  }
  assert.ok(depth <= 9, `Tiefe begrenzt (${depth})`);
});

check('parseFeed: RSS 2.0 mit iTunes-Tags', () => {
  const result = P.parseFeed(rss, FEED);
  assert.equal(result.ok, true);
  const show = result.podcast;
  assert.equal(show.title, 'Smoke & Spiegel');
  assert.equal(show.author, 'Rauch Studios');
  assert.equal(show.artwork, 'https://cdn.example.org/cover.jpg');
  assert.equal(show.link, 'https://example.org/show');
  assert.equal(show.language, 'de-de');
  assert.equal(show.feedUrl, FEED);
  assert.equal(show.self, FEED);
  assert.ok(show.description.includes('Ein Podcast über Rauch.'));
  assert.ok(show.description.includes('Zweiter Absatz & mehr'));
  assert.ok(!/alert|<script/i.test(show.description), 'kein Skript im Text');
  assert.ok(show.description.includes('\n'), 'Absätze bleiben');

  assert.equal(result.episodes.length, 3, 'ohne Datei und Duplikat');
  assert.deepEqual(plain(result.episodes.map((ep) => ep.title)), ['Folge 2: Nebel', 'Folge 1: Rauch', 'Trailer']);
  const [two, one, trailer] = result.episodes;
  assert.equal(two.duration, 3723);
  assert.equal(two.published, Date.UTC(2025, 11, 2, 9, 0, 0));
  assert.equal(two.url, 'https://cdn.example.org/ep2.mp3');
  assert.equal(two.size, 12345);
  assert.equal(two.artwork, 'https://cdn.example.org/ep2.jpg');
  assert.equal(two.link, 'https://example.org/show/2');
  assert.equal(two.season, 1);
  assert.equal(two.number, 2);
  assert.equal(two.description, 'Nebel & Licht');
  assert.equal(one.url, 'https://feeds.example.org/media/ep1.m4a', 'relative Adresse aufgelöst');
  assert.equal(one.duration, 3600);
  assert.equal(one.description, 'Erste Folge.');
  assert.equal(one.guid, 'ep-1');
  assert.equal(trailer.episodeType, 'trailer');
  assert.equal(trailer.duration, 150);
  assert.ok(two.id.startsWith('pod:'));
  assert.notEqual(one.id, two.id);
  assert.equal(P.parseFeed(rss, FEED).episodes[0].id, two.id, 'IDs stabil');
  assert.notEqual(P.parseFeed(rss, 'https://other.example.org/feed').episodes[0].id, two.id, 'IDs je Feed');
});

check('parseFeed: Enclosure ohne "/" verschluckt keine Geschwister', () => {
  const xml = `<rss><channel><title>T</title><item><title>A</title><enclosure url="https://x.example/a.mp3" type="audio/mpeg"><guid>g-a</guid><pubDate>Mon, 01 Dec 2025 00:00:00 GMT</pubDate></item></channel></rss>`;
  const result = P.parseFeed(xml, FEED);
  assert.equal(result.ok, true);
  assert.equal(result.episodes[0].guid, 'g-a');
  assert.equal(result.episodes[0].published, Date.UTC(2025, 11, 1));
});

check('parseFeed: Video nur als Rückfall, Bilder/Text nie', () => {
  const xml = `<rss><channel><title>V</title>
    <item><title>Video</title><enclosure url="https://x.example/v.mp4" type="video/mp4"/></item>
    <item><title>Bild</title><enclosure url="https://x.example/v.jpg" type="image/jpeg"/></item>
    <item><title>Beides</title><enclosure url="https://x.example/b.mp4" type="video/mp4"/><enclosure url="https://x.example/b.mp3" type="audio/mpeg"/></item>
  </channel></rss>`;
  const result = P.parseFeed(xml, FEED);
  assert.deepEqual(plain(result.episodes.map((ep) => ep.title)).sort(), ['Beides', 'Video']);
  assert.equal(result.episodes.find((ep) => ep.title === 'Beides').url, 'https://x.example/b.mp3');
});

check('parseFeed: Atom mit rel="enclosure"', () => {
  const atom = `<?xml version="1.0" encoding="utf-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <title type="html">Atom &lt;Show&gt;</title>
    <author><name>Ada</name></author>
    <link href="https://atom.example.org/" rel="alternate"/>
    <logo>https://atom.example.org/logo.png</logo>
    <entry>
      <title>Erster Eintrag</title>
      <id>urn:uuid:1</id>
      <published>2025-12-01T08:00:00Z</published>
      <updated>2025-12-02T08:00:00Z</updated>
      <link rel="alternate" href="https://atom.example.org/1"/>
      <link rel="enclosure" type="audio/ogg" href="https://atom.example.org/1.ogg" length="77"/>
      <summary>Kurz &amp; gut</summary>
    </entry>
  </feed>`;
  const result = P.parseFeed(atom, 'https://atom.example.org/feed.atom');
  assert.equal(result.ok, true);
  assert.equal(result.podcast.title, 'Atom <Show>');
  assert.equal(result.podcast.author, 'Ada');
  assert.equal(result.podcast.artwork, 'https://atom.example.org/logo.png');
  assert.equal(result.podcast.link, 'https://atom.example.org/');
  const [entry] = result.episodes;
  assert.equal(entry.url, 'https://atom.example.org/1.ogg');
  assert.equal(entry.published, Date.UTC(2025, 11, 1, 8));
  assert.equal(entry.link, 'https://atom.example.org/1');
  assert.equal(entry.description, 'Kurz & gut');
  assert.equal(entry.size, 77);
});

check('parseFeed: RDF (RSS 1.0) mit Items neben dem Channel', () => {
  const rdf = `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/">
    <channel><title>RDF Show</title></channel>
    <item><title>R1</title><dc:date>2025-11-30T10:00:00+01:00</dc:date><enclosure url="https://r.example/1.mp3"/></item>
  </rdf:RDF>`;
  const result = P.parseFeed(rdf, FEED);
  assert.equal(result.ok, true);
  assert.equal(result.podcast.title, 'RDF Show');
  assert.equal(result.episodes[0].published, Date.UTC(2025, 10, 30, 9));
});

check('parseFeed: kein Feed / keine Folgen / leer', () => {
  assert.equal(P.parseFeed('<html><body>Hallo</body></html>', FEED).ok, false);
  assert.equal(P.parseFeed('<html><body>Hallo</body></html>', FEED).error, 'kein-feed');
  const empty = P.parseFeed('<rss><channel><title>Leer</title><item><title>x</title></item></channel></rss>', FEED);
  assert.equal(empty.ok, false);
  assert.equal(empty.error, 'keine-folgen');
  assert.equal(empty.podcast.title, 'Leer');
  assert.equal(P.parseFeed('', FEED).ok, false);
  assert.equal(P.parseFeed(null, FEED).ok, false);
  // Truncated mid-tag – no crash, what was complete still counts.
  const cut = rss.slice(0, rss.indexOf('<item>', rss.indexOf('<item>') + 10) + 20);
  const partial = P.parseFeed(cut, FEED);
  assert.equal(partial.ok, true);
  assert.equal(partial.episodes.length, 1);
});

check('parseFeed: höchstens LIMITS.episodes, neueste zuerst', () => {
  const items = [];
  for (let i = 0; i < P.LIMITS.episodes + 20; i += 1) {
    items.push(`<item><guid>g${i}</guid><title>F${i}</title><pubDate>${new Date(Date.UTC(2020, 0, 1) + i * DAY).toUTCString()}</pubDate><enclosure url="https://x.example/${i}.mp3" type="audio/mpeg"/></item>`);
  }
  const result = P.parseFeed(`<rss><channel><title>Viele</title>${items.join('')}</channel></rss>`, FEED);
  assert.equal(result.episodes.length, P.LIMITS.episodes);
  assert.equal(result.total, P.LIMITS.episodes + 20);
  assert.equal(result.episodes[0].title, `F${P.LIMITS.episodes + 19}`);
});

check('parseDuration: alle Formate', () => {
  const cases = [
    ['1:02:03', 3723], ['62:03', 3723], ['05:00', 300], ['3600', 3600], ['3600.6', 3601], ['1:02:03.5', 3724],
    ['1h 2m 3s', 3723], ['45 min', 2700], ['1 Std. 30 Min.', 5400], ['1 std 30 min', 5400], ['', 0], ['abc', 0],
    ['-5', 0], ['999999', 0], [1800, 1800], [null, 0],
  ];
  cases.forEach(([input, expected]) => assert.equal(P.parseDuration(input), expected, String(input)));
});

check('parseDate: RFC 822, ISO, Zonen, deutsche Monate', () => {
  const at = Date.UTC(2025, 11, 2, 9, 0, 0);
  assert.equal(P.parseDate('Tue, 02 Dec 2025 10:00:00 +0100'), at);
  assert.equal(P.parseDate('Tue, 2 Dec 2025 09:00:00 GMT'), at);
  assert.equal(P.parseDate('Tue, 02 Dec 2025 11:00:00 CEST'), at);
  assert.equal(P.parseDate('Di, 02 Dez 2025 10:00:00 MEZ'), at);
  assert.equal(P.parseDate('02 Dezember 2025 04:00:00 EST'), at);
  assert.equal(P.parseDate('Tue, 02 Dec 25 09:00:00 GMT'), at, 'zweistellige Jahre');
  assert.equal(P.parseDate('2025-12-02T09:00:00Z'), at);
  assert.equal(P.parseDate('2025-12-02T10:00:00+01:00'), at);
  assert.equal(P.parseDate('2025-12-02T09:00:00.123'), at, 'ohne Zone = UTC');
  assert.equal(P.parseDate('2025-12-02'), Date.UTC(2025, 11, 2));
  assert.equal(P.parseDate('02.12.2025 09:00'), at);
  assert.equal(P.parseDate('Tue, 02 Dec 2025 09:00:00 XYZ'), at, 'unbekannte Zone = UTC');
  assert.equal(P.parseDate('irgendwann'), 0);
  assert.equal(P.parseDate(''), 0);
});

check('htmlToText: Tags, Skripte, Absätze, Entities, Kürzen', () => {
  assert.equal(P.htmlToText('<p>Eins</p><p>Zwei<br>Drei</p>'), 'Eins\n\nZwei\nDrei', 'Absatz = Leerzeile');
  assert.equal(P.htmlToText('<script>alert(1)</script><style>p{}</style>Text'), 'Text');
  assert.equal(P.htmlToText('&lt;b&gt;fett&lt;/b&gt; &amp;amp; &#8211; &hellip;'), 'fett &amp; – …');
  assert.equal(P.htmlToText('<ul><li>a</li><li>b</li></ul>'), '• a\n• b');
  assert.equal(P.htmlToText('  viel    Platz  '), 'viel Platz');
  const long = P.htmlToText('Wort '.repeat(100), 50);
  assert.ok(long.length <= 51 && long.endsWith('…'));
  assert.equal(P.htmlToText(null), '');
  assert.equal(P.shortText('<p>Eins</p>\n<p>Zwei</p>'), 'Eins Zwei');
});

check('detectEncoding: Deklaration, Header, Standard', () => {
  assert.equal(P.detectEncoding('<?xml version="1.0" encoding="ISO-8859-1"?>', ''), 'windows-1252');
  assert.equal(P.detectEncoding('<rss>', 'application/rss+xml; charset=windows-1252'), 'windows-1252');
  assert.equal(P.detectEncoding('<rss>', 'text/xml'), 'utf-8');
  assert.equal(P.detectEncoding("<?xml encoding='UTF8'?>", ''), 'utf-8');
});

check('Hosts: privat/lokal gesperrt, http(s) erlaubt', () => {
  ['localhost', '127.0.0.1', '10.1.2.3', '192.168.0.10', '172.20.0.1', '169.254.1.1', '100.64.0.1', '::1', '[::1]',
    'fd00::1', 'fe80::1', '::ffff:127.0.0.1', 'router.local', 'x.localhost', '0.0.0.0', '', '224.0.0.1']
    .forEach((host) => assert.equal(P.isPrivateHost(host), true, host));
  ['example.org', '8.8.8.8', '172.32.0.1', '2001:4860:4860::8888'].forEach((host) => assert.equal(P.isPrivateHost(host), false, host));
  assert.equal(P.feedUrlOk('https://example.org/feed.xml#x'), 'https://example.org/feed.xml');
  assert.equal(P.feedUrlOk('http://example.org/feed'), 'http://example.org/feed');
  assert.equal(P.feedUrlOk('ftp://example.org/feed'), '');
  assert.equal(P.feedUrlOk('file:///C:/x.xml'), '');
  assert.equal(P.feedUrlOk('https://user:pw@example.org/feed'), '');
  assert.equal(P.feedUrlOk('http://127.0.0.1:8080/feed'), '');
  assert.equal(P.feedUrlOk('http://127.0.0.1:8080/feed', { allowPrivate: true }), 'http://127.0.0.1:8080/feed');
  assert.equal(P.feedUrlOk('http://2130706433/feed'), '', 'Zahl als IP');
  assert.deepEqual(plain(P.candidateUrls('http://example.org/f')), ['https://example.org/f', 'http://example.org/f']);
  assert.deepEqual(plain(P.candidateUrls('https://example.org/f')), ['https://example.org/f']);
  assert.deepEqual(plain(P.candidateUrls('javascript:alert(1)')), []);
});

check('Suche: iTunes-Antwort und Such-Adresse', () => {
  const url = P.searchUrl('  Rauch & Spiegel  ', 'us');
  assert.ok(url.startsWith('https://itunes.apple.com/search?media=podcast&entity=podcast&limit=30&country=US&term='));
  assert.ok(url.endsWith('Rauch%20%26%20Spiegel'));
  assert.ok(P.searchUrl('x', 'D3').includes('country=DE'));
  assert.ok(P.searchUrl('x', 'DE', 'http://127.0.0.1:9/search').startsWith('http://127.0.0.1:9/search?'));
  const rows = P.fromItunes({
    results: [
      { kind: 'podcast', collectionId: 1, collectionName: 'Eins', artistName: 'A', feedUrl: 'https://a.example/feed', artworkUrl600: 'https://is1.mzstatic.com/a.jpg', primaryGenreName: 'News', trackCount: 12, releaseDate: '2025-12-01T10:00:00Z', collectionViewUrl: 'https://podcasts.apple.com/x' },
      { kind: 'podcast', collectionId: 2, collectionName: 'Ohne Feed' },
      { kind: 'podcast', collectionId: 3, collectionName: 'Doppelt', feedUrl: 'https://a.example/feed' },
      { kind: 'podcast', collectionId: 4, collectionName: 'Lokal', feedUrl: 'http://192.168.1.2/feed' },
      { kind: 'song', trackId: 5, feedUrl: 'https://b.example/feed' },
      { kind: 'podcast', collectionId: 6, collectionName: 'HTTP-Bild', feedUrl: 'http://c.example/feed', artworkUrl600: 'http://insecure.example/a.jpg' },
      null,
    ],
  });
  assert.deepEqual(plain(rows.map((row) => row.title)), ['Eins', 'HTTP-Bild']);
  assert.equal(rows[0].feedUrl, 'https://a.example/feed');
  assert.equal(rows[0].count, 12);
  assert.equal(rows[0].latest, Date.UTC(2025, 11, 1, 10));
  assert.equal(rows[0].genre, 'News');
  assert.equal(rows[1].artwork, '', 'nur https-Bilder');
  assert.deepEqual(plain(P.fromItunes(null)), []);
  assert.equal(P.fromItunes({ results: [{ kind: 'podcast', feedUrl: 'http://127.0.0.1/f' }] }, { allowPrivate: true }).length, 1);
});

const parsed = P.parseFeed(rss, FEED);
const show = Object.assign({}, parsed.podcast);
const eps = parsed.episodes;

check('episodeEntry: Eintrag kind "podcast"', () => {
  const entry = P.episodeEntry(eps[0], show);
  assert.equal(entry.kind, 'podcast');
  assert.equal(entry.id, eps[0].id);
  assert.equal(entry.artist, 'Smoke & Spiegel');
  assert.equal(entry.url, eps[0].url);
  assert.equal(entry.feedUrl, FEED);
  assert.equal(entry.duration, 3723);
  assert.equal(entry.artwork, 'https://cdn.example.org/ep2.jpg');
  assert.equal(P.episodeEntry(eps[1], show).artwork, 'https://cdn.example.org/cover.jpg', 'Cover des Podcasts');
  assert.equal(P.isEpisode(entry), true);
  assert.equal(P.isEpisode({ kind: 'preview' }), false);
});

check('Abo: Bestehende Folgen sind nicht neu, spätere schon', () => {
  const now = Date.UTC(2025, 11, 3);
  let state = P.subscribe(P.emptyState(), show, eps, now);
  assert.equal(state.subs.length, 1);
  assert.equal(P.isSubscribed(state, FEED), true);
  assert.equal(state.subs[0].newestAt, eps[0].published);
  assert.equal(P.subscribe(state, show, eps, now).subs.length, 1, 'kein Doppel-Abo');

  // Same feed again: nothing new.
  let out = P.applyCheck(state, FEED, parsed, now);
  assert.equal(out.added.length, 0);

  // A new episode appears.
  const fresh = { id: `pod:${show.key}:neu`, title: 'Folge 3', published: Date.UTC(2025, 11, 4, 8), url: 'https://cdn.example.org/ep3.mp3', duration: 1200 };
  const later = Date.UTC(2025, 11, 4, 12);
  out = P.applyCheck(state, FEED, { ok: true, podcast: { ...show, title: 'Smoke & Spiegel (neu)' }, episodes: [fresh].concat(eps) }, later);
  assert.equal(out.added.length, 1);
  assert.equal(out.added[0].title, 'Folge 3');
  assert.equal(out.added[0].kind, 'podcast');
  assert.equal(out.state.inbox.length, 1);
  assert.equal(out.state.inbox[0].foundAt, later);
  assert.equal(out.state.subs[0].newestAt, fresh.published);
  assert.equal(out.state.subs[0].title, 'Smoke & Spiegel (neu)');
  assert.equal(out.state.subs[0].checkedAt, later);
  state = out.state;

  // Second check: no duplicate.
  assert.equal(P.applyCheck(state, FEED, { ok: true, podcast: show, episodes: [fresh] }, later + 1000).added.length, 0);

  // Too old (published long ago, but newer than known): not new.
  const ancient = { ...fresh, id: `pod:${show.key}:alt`, published: Date.UTC(2025, 11, 5) };
  const farLater = Date.UTC(2026, 3, 1);
  assert.equal(P.applyCheck(state, FEED, { ok: true, podcast: show, episodes: [ancient] }, farLater).added.length, 0);

  // Errors are remembered on the subscription only.
  const failed = P.applyCheck(state, FEED, { ok: false, error: 'HTTP 500' }, later);
  assert.equal(failed.state.subs[0].error, 'HTTP 500');
  assert.equal(failed.added.length, 0);
  assert.equal(P.applyCheck(state, 'https://unknown.example/f', parsed, later).added.length, 0, 'ohne Abo nichts');

  // Played episodes leave the inbox, unsubscribing empties it.
  const played = P.prune(P.markPlayed(state, state.inbox[0]), later);
  assert.equal(played.inbox.length, 0);
  assert.equal(P.prune(state, later + 30 * DAY).inbox.length, 0, 'nach 3 Wochen weg');
  assert.equal(P.prune(state, later + DAY).inbox.length, 1);
  assert.equal(P.dismissInbox(state, state.inbox[0].id).inbox.length, 0);
  assert.equal(P.dismissInbox(state).inbox.length, 0);
  const gone = P.unsubscribe(state, FEED);
  assert.equal(gone.subs.length, 0);
  assert.equal(gone.inbox.length, 0);
});

check('checkDue: beim Start nach 30 min, sonst alle 4 h', () => {
  const now = Date.UTC(2025, 11, 3, 12);
  assert.equal(P.checkDue(P.emptyState(), now, { startup: true }), false, 'ohne Abo nie');
  const state = P.subscribe(P.emptyState(), show, eps, now);
  assert.equal(P.checkDue({ ...state, checkedAt: 0 }, now, { startup: true }), true);
  assert.equal(P.checkDue({ ...state, checkedAt: now - 10 * 60000 }, now, { startup: true }), false);
  assert.equal(P.checkDue({ ...state, checkedAt: now - 31 * 60000 }, now, { startup: true }), true);
  assert.equal(P.checkDue({ ...state, checkedAt: now - 31 * 60000 }, now), false);
  assert.equal(P.checkDue({ ...state, checkedAt: now - 4 * 3600000 }, now), true);
});

check('Fortschritt: merken, Rücksprung, gehört, Liste', () => {
  const entry = P.episodeEntry(eps[0], show); // 3723 s
  let state = P.subscribe(P.emptyState(), show, eps, 1000);
  state = P.remember(state, entry, 10, 3723, 2000);
  assert.equal(P.progressOf(state, entry.id).started, false, 'erste 15 s zählen nicht');
  assert.equal(P.resumePoint(state, entry.id, 3723), 0);
  state = P.remember(state, entry, 1200, 3723, 3000);
  assert.equal(P.resumePoint(state, entry.id, 3723), 1197, '3 s Rücksprung');
  assert.equal(P.progressOf(state, entry.id).percent, 32);
  assert.equal(P.inProgress(state).length, 1);
  assert.equal(P.inProgress(state)[0].entry.title, 'Folge 2: Nebel');
  assert.equal(P.isPlayed(state, entry.id), false);
  // Going back to the start forgets the spot.
  assert.equal(P.resumePoint(P.remember(state, entry, 5, 3723, 3500), entry.id, 3723), 0);
  // Outro reached → played.
  state = P.remember(state, entry, 3723 - 40, 3723, 4000);
  assert.equal(P.isPlayed(state, entry.id), true);
  assert.equal(P.resumePoint(state, entry.id, 3723), 0);
  assert.equal(P.inProgress(state).length, 0);
  assert.equal(P.progressOf(state, entry.id).percent, 100);
  // A small position does not undo "played".
  assert.equal(P.isPlayed(P.remember(state, entry, 3, 3723, 4100), entry.id), true);
  // Listening again in the middle does.
  const again = P.remember(state, entry, 600, 3723, 4200);
  assert.equal(P.isPlayed(again, entry.id), false);
  assert.equal(P.resumePoint(again, entry.id, 3723), 597);
  // Manual marks.
  assert.equal(P.isPlayed(P.markPlayed(again, entry, false), entry.id), false);
  assert.equal(P.progressOf(P.markPlayed(again, entry, false), entry.id).started, false, 'ungehört = von vorn');
  assert.equal(P.isPlayed(P.markPlayed(again, entry.id, true), entry.id), true);
  // Non-podcast entries are ignored.
  assert.deepEqual(plain(P.remember(P.emptyState(), { id: 'x', kind: 'preview' }, 100, 200).progress), {});
});

check('reachedEnd: kurze und lange Folgen', () => {
  assert.equal(P.reachedEnd(3680, 3723), true, 'letzte 45 s');
  assert.equal(P.reachedEnd(3670, 3723), false);
  assert.equal(P.reachedEnd(571, 600), true, '5 % bei 10 Minuten');
  assert.equal(P.reachedEnd(560, 600), false);
  assert.equal(P.reachedEnd(18.5, 20), true, 'kurz: 2 s');
  assert.equal(P.reachedEnd(17, 20), false);
  assert.equal(P.reachedEnd(100, 0), false, 'ohne Länge nie');
});

check('Fortschritt: höchstens LIMITS.progress Einträge', () => {
  let state = P.emptyState();
  for (let i = 0; i < P.LIMITS.progress + 5; i += 1) {
    state = P.markPlayed(state, `pod:x:${i}`, true, i + 1);
  }
  assert.equal(Object.keys(state.progress).length, P.LIMITS.progress);
  assert.equal(P.isPlayed(state, 'pod:x:0'), false, 'älteste fallen raus');
  assert.equal(P.isPlayed(state, `pod:x:${P.LIMITS.progress + 4}`), true);
});

check('nextEpisode: nächste neuere, ungehörte Folge – sonst Stopp', () => {
  const [two, one, trailer] = eps; // newest first: 2, 1, trailer
  let state = P.emptyState();
  assert.equal(P.nextEpisode(eps, trailer, state).id, one.id);
  assert.equal(P.nextEpisode(eps, one, state).id, two.id);
  assert.equal(P.nextEpisode(eps, two, state), null, 'neueste → Stopp');
  state = P.markPlayed(state, one, true);
  assert.equal(P.nextEpisode(eps, trailer, state).id, two.id, 'gehörte übersprungen');
  assert.equal(P.nextEpisode(eps, { id: 'unbekannt' }, state), null);
  assert.equal(P.nextEpisode([], trailer, state), null);
  assert.equal(P.nextEpisode(eps, null, state), null);
});

check('sortEpisodes: neueste, älteste, ungehörte zuerst', () => {
  const titles = (list) => plain(list.map((ep) => ep.title));
  assert.deepEqual(titles(P.sortEpisodes(eps, 'newest')), ['Folge 2: Nebel', 'Folge 1: Rauch', 'Trailer']);
  assert.deepEqual(titles(P.sortEpisodes(eps, 'oldest')), ['Trailer', 'Folge 1: Rauch', 'Folge 2: Nebel']);
  const state = P.markPlayed(P.emptyState(), eps[0], true);
  assert.deepEqual(titles(P.sortEpisodes(eps, 'unplayed', state)), ['Folge 1: Rauch', 'Trailer', 'Folge 2: Nebel']);
  assert.equal(P.sortEpisodes(eps, 'quatsch').length, 3);
  assert.notEqual(P.sortEpisodes(eps, 'oldest'), eps, 'neue Liste');
});

check('Tempo 0,75–2×', () => {
  assert.deepEqual(plain(P.SPEEDS), [0.75, 1, 1.25, 1.5, 1.75, 2]);
  assert.equal(P.normalizeSpeed(1.4), 1.5);
  assert.equal(P.normalizeSpeed(0.1), 0.75);
  assert.equal(P.normalizeSpeed(9), 2);
  assert.equal(P.normalizeSpeed('abc'), 1);
  assert.equal(P.nextSpeed(1), 1.25);
  assert.equal(P.nextSpeed(2), 0.75, 'rundum');
  assert.equal(P.speedLabel(1.25), '1,25×');
  assert.equal(P.speedLabel(1), '1×');
});

check('normalizeState: kaputte Daten werden sauber', () => {
  const state = P.normalizeState({
    subs: [null, { feedUrl: 'javascript:alert(1)' }, { feedUrl: FEED, title: 'A' }, { feedUrl: FEED, title: 'B' }],
    progress: { a: { pos: 'x' }, b: { pos: 100, duration: 50, at: 1 }, c: { done: true, at: 2 }, d: null },
    inbox: [{ kind: 'podcast', id: 'i1', url: 'https://x.example/1.mp3', feedUrl: FEED }, { kind: 'podcast', id: 'i2', url: 'https://x.example/2.mp3', feedUrl: 'https://other.example/' }, 'quatsch'],
    speed: 5,
    sort: 'egal',
  });
  assert.equal(state.subs.length, 1);
  assert.equal(state.subs[0].title, 'A');
  assert.deepEqual(plain(Object.keys(state.progress)).sort(), ['b', 'c']);
  assert.equal(state.progress.b.pos, 50, 'nicht hinter dem Ende');
  assert.equal(state.inbox.length, 1, 'nur Folgen abonnierter Podcasts');
  assert.equal(state.speed, 2);
  assert.equal(state.sort, 'newest');
  assert.deepEqual(plain(P.normalizeState('kaputt')), plain(P.emptyState()));
  assert.deepEqual(plain(P.normalizeState([])), plain(P.emptyState()));
});

check('merge (Backup): Abos vereinen, neuerer Fortschritt gewinnt', () => {
  const entry = P.episodeEntry(eps[0], show);
  let mine = P.subscribe(P.emptyState(), show, eps, 1000);
  mine = P.remember(mine, entry, 600, 3723, 5000);
  mine.speed = 1.5;
  let theirs = P.subscribe(P.emptyState(), { feedUrl: 'https://two.example/feed', title: 'Zwei' }, [], 1000);
  theirs = P.subscribe(theirs, show, eps, 900);
  theirs = P.remember(theirs, entry, 900, 3723, 4000); // older than mine
  theirs = P.markPlayed(theirs, P.episodeEntry(eps[1], show), true, 6000);
  theirs.speed = 2;
  const { state, counts } = P.merge(mine, theirs);
  assert.equal(state.subs.length, 2);
  assert.equal(counts.subs, 1);
  assert.equal(counts.progress, 1);
  assert.equal(state.progress[entry.id].pos, 600, 'eigener (neuerer) Stand bleibt');
  assert.equal(P.isPlayed(state, eps[1].id), true);
  assert.equal(state.speed, 1.5, 'eigenes Tempo bleibt');
  assert.equal(P.merge(mine, null).state.subs.length, 1);
});

check('dateLabel: kurz im selben Jahr, sonst mit Jahr', () => {
  const now = Date.UTC(2025, 11, 10);
  assert.ok(/2/.test(P.dateLabel(Date.UTC(2025, 11, 2), 'de-DE', now)));
  assert.ok(!/2024/.test(P.dateLabel(Date.UTC(2025, 11, 2), 'de-DE', now)));
  assert.ok(/2024/.test(P.dateLabel(Date.UTC(2024, 11, 2), 'de-DE', now)));
  assert.equal(P.dateLabel(0), '');
});

console.log(`podcasts: ${checks} checks ok`);
