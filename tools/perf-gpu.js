'use strict';

/**
 * GPU load of the real app (not part of the build, Windows only).
 *
 *   node_modules\.bin\electron.cmd tools\perf-gpu.js [label]
 *
 * Throwaway profile, a visible 1280×800 window and a local WAV (muted). For
 * each performance level (env CM_GPU_LEVELS, default quality,balanced,saver,
 * custom-min = "custom" with every value at its minimum) it measures three scenes:
 *   idle        home view, nothing playing
 *   play        home view while a title plays (EQ icons, mini visualizer)
 *   fullscreen  fullscreen player with the big visualizer
 * GPU = Windows counter "\GPU Engine(*)\Utilization Percentage" summed over
 * every engine of every CleanMusic process (3D engine separately), averaged
 * over 6 one-second samples. Also the CPU of the GPU process and of all
 * processes from app.getAppMetrics(). Env CM_GPU_HW=off starts with
 * hardware acceleration switched off (config key hardwareAcceleration).
 * Prints "GPU_RESULT {…}" and writes docs/notes/perf/gpu-<label>.json.
 */

const { app, BrowserWindow } = require('electron');
const { execFile } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LABEL = (process.argv.find((arg) => /^[a-z0-9-]+$/i.test(arg) && !/electron|perf-gpu/i.test(arg)) || 'run').slice(0, 40);
const PROFILE = path.join(app.getPath('temp'), 'cleanmusic-perf-gpu');
const LEVELS = String(process.env.CM_GPU_LEVELS || 'quality,balanced,saver,custom-min').split(',').map((s) => s.trim()).filter(Boolean);
const HW_OFF = /^off$/i.test(String(process.env.CM_GPU_HW || ''));

fs.rmSync(PROFILE, { recursive: true, force: true });
fs.mkdirSync(PROFILE, { recursive: true });
if (HW_OFF) fs.writeFileSync(path.join(PROFILE, 'cleanmusic-config.json'), JSON.stringify({ hardwareAcceleration: false }));
app.setPath('userData', PROFILE);
app.on('will-quit', () => fs.rmSync(PROFILE, { recursive: true, force: true }));
require(path.join(ROOT, 'main.js'));

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 90 s of quiet noise with a slow pulse – enough movement for the visualizer.
function wavBytes(seconds = 90, rate = 22050) {
  const samples = seconds * rate;
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples * 2, 40);
  let seed = 7;
  for (let i = 0; i < samples; i += 1) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const t = i / rate;
    const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 2);
    const value = (Math.sin(t * Math.PI * 2 * 110) * 0.35 + ((seed / 0x7fffffff) - 0.5) * 0.4) * pulse;
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(value * 20000))), 44 + i * 2);
  }
  return buffer;
}

function serveWav() {
  const bytes = wavBytes();
  const server = http.createServer((req, res) => {
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (range) {
      const start = Number(range[1]);
      const end = range[2] ? Number(range[2]) : bytes.length - 1;
      res.writeHead(206, {
        'Content-Type': 'audio/wav',
        'Content-Range': `bytes ${start}-${end}/${bytes.length}`,
        'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes',
      });
      res.end(bytes.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': bytes.length, 'Accept-Ranges': 'bytes' });
    res.end(bytes);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function gpuSamples(pids, count = 7) {
  const list = pids.join('|');
  const script = [
    `$re = '^pid_(${list})_'`,
    `$sets = Get-Counter -Counter '\\GPU Engine(*)\\Utilization Percentage' -SampleInterval 1 -MaxSamples ${count} -ErrorAction SilentlyContinue`,
    '$out = foreach ($set in $sets) { $all = 0; $d3 = 0; foreach ($c in $set.CounterSamples) { if ($c.InstanceName -match $re) { $all += $c.CookedValue; if ($c.InstanceName -like "*engtype_3d*") { $d3 += $c.CookedValue } } }; "{0:N3};{1:N3}" -f $d3, $all }',
    '$out -join "|"',
  ].join('; ');
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 60000, windowsHide: true }, (error, stdout) => {
      const rows = String(stdout || '').trim().split('|').filter(Boolean).map((row) => row.split(';').map((v) => Number(String(v).replace(',', '.')) || 0));
      const used = rows.slice(1); // the first sample of a rate counter is noise
      const avg = (index) => (used.length ? used.reduce((sum, row) => sum + row[index], 0) / used.length : null);
      resolve({ d3: avg(0) === null ? null : Number(avg(0).toFixed(2)), all: avg(1) === null ? null : Number(avg(1).toFixed(2)), samples: used.length, error: error ? error.message.slice(0, 120) : undefined });
    });
  });
}

async function measure(win) {
  // Saver pauses everything while the window is not the active one – measure
  // the active window (Windows may refuse the focus; reported as `focused`).
  win.focus();
  await wait(300);
  const focused = win.isFocused();
  app.getAppMetrics(); // prime the CPU counters
  const pids = app.getAppMetrics().map((m) => m.pid);
  const gpu = await gpuSamples(pids);
  const metrics = app.getAppMetrics();
  const gpuProc = metrics.find((m) => m.type === 'GPU');
  return {
    gpu3d: gpu.d3,
    gpuAll: gpu.all,
    samples: gpu.samples,
    gpuProcessCpu: gpuProc ? Number(gpuProc.cpu.percentCPUUsage.toFixed(2)) : null,
    totalCpu: Number(metrics.reduce((sum, m) => sum + m.cpu.percentCPUUsage, 0).toFixed(2)),
    focused,
    error: gpu.error,
  };
}

async function findWindow() {
  for (let i = 0; i < 300; i += 1) {
    const win = BrowserWindow.getAllWindows().find((w) => /index\.html/.test(w.webContents.getURL()));
    if (win && (await win.webContents.executeJavaScript('Boolean(window.CleanMusic)').catch(() => false))) return win;
    await wait(100);
  }
  throw new Error('no window');
}

app.whenReady().then(async () => {
  const server = await serveWav();
  const url = `http://127.0.0.1:${server.address().port}/gpu.wav`;
  let win = await findWindow();
  const version = require(path.join(ROOT, 'package.json')).version;
  await win.webContents.executeJavaScript(`(() => {
    localStorage.setItem('cleanmusic.seenversion.v1', JSON.stringify(${JSON.stringify(version)}));
    localStorage.setItem('cleanmusic.volume.v2', JSON.stringify({ level: 0.6, muted: true }));
    const s = JSON.parse(localStorage.getItem('cleanmusic.settings.v1') || '{}');
    s.onboarded = true;
    localStorage.setItem('cleanmusic.settings.v1', JSON.stringify(s));
  })()`);
  win.webContents.reload();
  await wait(800);
  win = await findWindow();
  win.setBounds({ width: 1280, height: 800 });
  win.center();
  win.show();
  win.webContents.setBackgroundThrottling(false);
  // Experiments: extra CSS for every level (env CM_GPU_CSS).
  if (process.env.CM_GPU_CSS) await win.webContents.insertCSS(String(process.env.CM_GPU_CSS));
  await wait(2500);

  const hw = app.getGPUFeatureStatus ? app.getGPUFeatureStatus() : {};
  const result = { label: LABEL, hardwareAcceleration: !HW_OFF, gpuCompositing: hw.gpu_compositing || '', levels: {} };
  const js = (code) => win.webContents.executeJavaScript(code);

  for (const level of LEVELS) {
    // custom-min: every value at its minimum; custom-<preset>-<switch>: a
    // preset with one switch off (e.g. custom-balanced-appLoops).
    const minimum = { fps: 5, pixelRatio: 0.3, liveResolution: 0.3, detail: 0.25, shadow: 0, effects: 'saver', appLoops: 'off', stageLoops: false, idleMotion: false, pauseInactive: false };
    const variant = /^custom-(saver|balanced|quality)-(\w+)$/.exec(level);
    const custom = level === 'custom-min'
      ? minimum
      : variant
        ? Object.assign(JSON.parse(JSON.stringify(require(path.join(ROOT, 'renderer', 'core', 'perf.js')).customFrom(variant[1]))), { [variant[2]]: variant[2] === 'appLoops' ? 'off' : false })
        : null;
    const ok = await js(custom
      ? `(() => { try { return Boolean(window.CleanMusic.setPerformanceCustom(${JSON.stringify(custom)})); } catch (e) { return String(e.message); } })()`
      : `(() => { try { return window.CleanMusic.setPerformance(${JSON.stringify(level)}) !== false; } catch (e) { return String(e.message); } })()`);
    const scenes = {};
    await js(`(() => { const a = document.getElementById('audio'); if (a) a.pause(); window.CleanMusic.closeFullscreen && window.CleanMusic.closeFullscreen(); window.CleanMusic.showView('home'); })()`);
    await wait(1500);
    scenes.idle = await measure(win);
    await js(`(() => { const a = document.getElementById('audio'); if (a && a.src && a.paused) { a.play(); return 'resume'; } window.CleanMusic.diagnosticPlay(${JSON.stringify(url)}, { title: 'GPU-Messung', artist: 'CleanMusic' }); return 'start'; })()`);
    await wait(2500);
    scenes.play = await measure(win);
    await js(`(() => { window.CleanMusic.openFullscreen(); })()`);
    await wait(2000);
    scenes.fullscreen = await measure(win);
    await js(`(() => { window.CleanMusic.closeFullscreen(); })()`);
    const effective = await js(`(() => Object.fromEntries(Object.entries(document.documentElement.dataset).filter(([k]) => /^perf/.test(k))))()`);
    result.levels[level] = { applied: ok, effective, scenes };
    console.log('GPU_LEVEL', level, JSON.stringify(scenes));
  }

  console.log('GPU_RESULT', JSON.stringify(result));
  const outDir = path.join(ROOT, 'docs', 'notes', 'perf');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `gpu-${LABEL}.json`), `${JSON.stringify(result, null, 2)}\n`);
  server.close();
  app.exit(0);
}).catch((error) => {
  console.log('GPU_FAIL', error && error.stack);
  app.exit(1);
});
