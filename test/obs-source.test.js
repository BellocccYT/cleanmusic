'use strict';

/**
 * Tests for the "OBS-Datei" of extras/plugins/obs-overlay.js and
 * obs-visualizer.js: OBS never retries a web address that failed to load, so
 * the local file has to keep asking until CleanMusic runs.
 *
 * Run with: npm run test:unit
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

let checks = 0;
async function check(name, run) {
  await run();
  checks += 1;
  console.log(`ok   ${name}`);
}

const get = (port, pathname) =>
  new Promise((resolve) => {
    http
      .get({ host: '127.0.0.1', port, path: pathname }, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      })
      .on('error', () => resolve({ status: 0, body: '' }));
  });

// Runs the script of the file against a frame that "loads" when we say so.
function openFile(html) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const timers = new Map();
  let nextTimer = 1;
  let onLoad = null;
  let onMessage = null;
  const loads = [];
  const frame = {
    className: '',
    contentWindow: { frame: true },
    set src(value) { loads.push(value); },
    addEventListener(type, handler) { if (type === 'load') onLoad = handler; },
  };
  vm.runInNewContext(script, {
    document: { getElementById: () => frame },
    window: { addEventListener(type, handler) { if (type === 'message') onMessage = handler; } },
    setTimeout: (handler, ms) => { timers.set(nextTimer, { handler, ms }); return nextTimer++; },
    clearTimeout: (id) => timers.delete(id),
  });
  return {
    frame,
    loads,
    timers,
    load: () => onLoad(),
    message: (data, source = frame.contentWindow) => onMessage({ data, source }),
    tick() {
      const [id, timer] = [...timers.entries()][0];
      timers.delete(id);
      timer.handler();
      return timer.ms;
    },
  };
}

const CASES = [
  { id: 'obs-overlay', port: 47987, main: 'CleanMusic-Overlay.html', files: { 'CleanMusic-Overlay.html': '/overlay', 'CleanMusic-Als-Naechstes.html': '/upnext' } },
  { id: 'obs-visualizer', port: 47988, main: 'CleanMusic-Visualizer.html', files: { 'CleanMusic-Visualizer.html': '/visualizer' } },
];

(async () => {
  for (const entry of CASES) {
    const plugin = require(path.join(__dirname, '..', 'extras', 'plugins', `${entry.id}.js`));
    const documents = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-obs-'));
    const dir = path.join(documents, 'CleanMusic OBS');
    const opened = [];
    let port = entry.port;
    const context = {
      settings: { get: () => ({ port }) },
      player: { state: () => null },
      getPath: () => documents,
      openPath: async (target) => { opened.push(target); return ''; },
      copyText: () => {},
      log: () => {},
    };
    try {
      await plugin.setup(context);

      await check(`${entry.id}: ohne Klick wird nichts geschrieben`, () => {
        assert.equal(fs.existsSync(dir), false);
      });

      await check(`${entry.id}: „OBS-Datei erstellen“ schreibt die Dateien und öffnet den Ordner`, async () => {
        assert.equal(plugin.actions[0].id, 'obs-file');
        const result = await plugin.runAction('obs-file');
        assert.match(result.message, /Ordner geöffnet/);
        assert.deepEqual(opened, [dir]);
        assert.deepEqual(fs.readdirSync(dir).sort(), Object.keys(entry.files).sort());
        for (const [name, pathname] of Object.entries(entry.files)) {
          const html = fs.readFileSync(path.join(dir, name), 'utf8');
          assert.ok(html.includes(`'http://127.0.0.1:${port}${pathname}'`), name);
          const page = await get(port, pathname);
          assert.equal(page.status, 200);
          assert.ok(page.body.includes("postMessage('cleanmusic-obs-ready', '*')"), `${name}: Seite meldet sich`);
        }
      });

      await check(`${entry.id}: die Datei fragt weiter, bis CleanMusic läuft, und bleibt so lange unsichtbar`, () => {
        const view = openFile(fs.readFileSync(path.join(dir, entry.main), 'utf8'));
        assert.equal(view.loads.length, 1);
        for (let i = 2; i <= 40; i += 1) {
          view.load(); // error page: OBS runs, CleanMusic does not
          assert.equal(view.timers.size, 1);
          assert.ok(view.tick() <= 2000);
          assert.equal(view.loads.length, i);
          assert.equal(view.frame.className, '');
        }
        assert.ok(view.timers.size === 1 && [...view.timers.values()][0].ms === 10000, 'auch ohne load-Ereignis');
        view.message('cleanmusic-obs-ready', { other: true });
        view.message('irgendwas');
        assert.equal(view.frame.className, '');
        view.message('cleanmusic-obs-ready');
        view.load();
        assert.equal(view.frame.className, 'on');
        assert.equal(view.timers.size, 0);
        assert.equal(view.loads.length, 40);
      });

      await check(`${entry.id}: neuer Port zieht mit, eigene Stile und fremde Dateien bleiben`, async () => {
        const main = path.join(dir, entry.main);
        const styled = fs.readFileSync(main, 'utf8').replace(/(127\.0\.0\.1:\d+\/\w+)'/, "$1?style=neon'");
        fs.writeFileSync(main, styled);
        fs.writeFileSync(path.join(dir, 'Kopie.html'), styled);
        fs.writeFileSync(path.join(dir, 'fremd.html'), 'http://127.0.0.1:1234/');
        port += 10;
        await plugin.onSettings();
        for (const name of [entry.main, 'Kopie.html']) {
          const html = fs.readFileSync(path.join(dir, name), 'utf8');
          assert.ok(html.includes(`127.0.0.1:${port}/`) && html.includes("?style=neon'"), name);
        }
        assert.equal(fs.readFileSync(path.join(dir, 'fremd.html'), 'utf8'), 'http://127.0.0.1:1234/');
        await plugin.runAction('obs-file');
        assert.ok(fs.readFileSync(main, 'utf8').includes('?style=neon'));
      });
    } finally {
      plugin.dispose();
      fs.rmSync(documents, { recursive: true, force: true });
    }
  }
  console.log(`${checks} passed, 0 failed`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
