#!/usr/bin/env node
/**
 * bench-device.mjs: the same route, measured the same way, on a real Android phone over adb.
 *
 *   node tools/bench-device.mjs [--runs 3] [--warm] [--fresh] [--eager] [--loops 0] [--out dir] [--serial X] [--no-shots]
 *
 * Needs a DEBUG build installed (com.nakulcreations.catos.dev, "CAT OS dev", beside the Play app; only debug
 * builds expose the WebView to devtools). It never touches the Play app. It sets 'catos:perf' = 'on' in the
 * page and otherwise plays the game as it is; --fresh clears the .dev app's data before each run (a first
 * install). Use an emulator or a test phone; `adb -s emulator-5554` with `emulator -no-window -no-audio`.
 * Baselines: tools/bench-baseline.json (Galaxy A23 and the emulator, 3.26.0 against 3.27.0).
 *
 * Per run it records, from the moment the launch command is sent:
 *   splash        the activity's first frame (am start -W TotalTime)
 *   film          first presented frame of the opening film, its frame gaps and dropped frames
 *   title         the CAT OS title card on screen
 *   complete      first visually complete village viewport: curtain and title gone, the painting decoded,
 *                 every house drawn for its stage and hour (village-baked), checked again in the DOM
 *   pan           frame times while panning with real touches (adb input swipe): the page's rAF intervals
 *                 and the phone's own frame stats (dumpsys gfxinfo)
 *   tap           a tap on tonight's Muddle until the duel is on screen, then back to the village
 * --eager instead taps the Muddle every 250 ms from the moment the curtain is down and reports the
 * first tap that opened the duel. --loops N repeats village > duel > village N times and reports
 * memory, canvases and listeners before and after. --warm relaunches without killing the process.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
// Debug builds install beside the Play app as .dev (android/app/build.gradle); the bench never touches the Play app.
const PKG = String(opt('pkg', 'com.nakulcreations.catos.dev'));
const ACT = `${PKG}/com.nakulcreations.catos.MainActivity`;
const RUNS = Number(opt('runs', 3));
const WARM = !!opt('warm', false);
const EAGER = !!opt('eager', false);
const LOOPS = Number(opt('loops', 0));
const FRESH = !!opt('fresh', false); // a new player every run: resets the .dev test app only, never the Play app
const SHOTS = !opt('no-shots', false);
const OUT = String(opt('out', join(process.cwd(), 'bench-out')));
const SERIAL = opt('serial', null);
const PORT = 9333;
mkdirSync(OUT, { recursive: true });

const ADB = [join(homedir(), 'Library/Android/sdk/platform-tools/adb'), join(process.env.ANDROID_HOME ?? '', 'platform-tools/adb'), 'adb'].find((p) => p === 'adb' || existsSync(p));
const adb = (...a) => execFileSync(ADB, [...(SERIAL ? ['-s', SERIAL] : []), ...a], { encoding: 'utf8', maxBuffer: 64 << 20 });
const sh = (cmd) => adb('shell', cmd);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1); };
const r0 = (x) => (x == null ? null : Math.round(x));

/* ---------- CDP over adb ---------- */
async function connect(timeout = 20000) {
  const t0 = Date.now();
  let ws = null;
  while (Date.now() - t0 < timeout) {
    try {
      const pid = sh(`pidof ${PKG}`).trim().split(/\s+/)[0];
      const sockets = sh('cat /proc/net/unix').split('\n').map((l) => l.trim().split(/\s+/).pop()).filter((s) => s && s.startsWith('@webview_devtools_remote_'));
      const sock = sockets.find((s) => s.endsWith(`_${pid}`)) ?? sockets[0];
      if (sock) {
        try { adb('forward', '--remove', `tcp:${PORT}`); } catch { /* none */ }
        adb('forward', `tcp:${PORT}`, `localabstract:${sock.slice(1)}`);
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: AbortSignal.timeout(1500) })).json();
        const t = list.find((x) => x.type === 'page' && x.url.includes('appassets'));
        if (t) { ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); break; }
      }
    } catch { /* not up yet */ }
    await sleep(120);
  }
  if (!ws) throw new Error('no appassets WebView target (is a debug build installed and running?)');
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const msg = JSON.parse(m.data); const p = pending.get(msg.id); if (!p) return; pending.delete(msg.id); msg.error ? p.rej(new Error(JSON.stringify(msg.error))) : p.res(msg.result); };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pending.delete(i)) rej(new Error(`timeout ${method}`)); }, 30000); });
  const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  return { send, evaluate, close: () => ws.close() };
}

async function waitFor(page, expr, timeout = 45000, every = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { try { const v = await page.evaluate(expr); if (v) return v; } catch { /* navigating */ } await sleep(every); }
  return null;
}

function shot(name) {
  if (!SHOTS) return null;
  const file = join(OUT, `${name}.png`);
  const r = spawnSync(ADB, [...(SERIAL ? ['-s', SERIAL] : []), 'exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 });
  writeFileSync(file, r.stdout);
  return file;
}

function gfx(reset) {
  if (reset) { sh(`dumpsys gfxinfo ${PKG} reset`); return null; }
  const out = sh(`dumpsys gfxinfo ${PKG}`);
  const num = (re) => { const m = out.match(re); return m ? Number(m[1]) : null; };
  return { frames: num(/Total frames rendered: (\d+)/), janky: num(/Janky frames: (\d+)/), p50: num(/50th percentile: (\d+)ms/), p90: num(/90th percentile: (\d+)ms/), p95: num(/95th percentile: (\d+)ms/), p99: num(/99th percentile: (\d+)ms/) };
}

const DPR = () => Number(sh('wm density').match(/(\d+)\s*$/m)[1]) / 160;

/* The village's camera on tonight's Muddle, then where it stands on the screen (CSS px in the page). */
const muddleAt = `(() => { const v = document.querySelector('.cw'); const m = document.querySelector('.cw-muddle'); if (!v || !m || m.hidden) return null;
  const left = parseFloat(m.style.left); if (v.__village) v.__village.look(left);
  const r = m.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.55, w: r.width }; })()`;
const tapCdp = async (page, x, y) => {
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await sleep(40);
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const inDuel = `!!document.querySelector('.dl[data-arena]')`;

async function launch() {
  sh('logcat -c');
  if (FRESH) { if (!PKG.endsWith('.dev')) throw new Error('--fresh only resets the .dev test app'); sh(`pm clear ${PKG}`); }
  if (!WARM) sh(`am force-stop ${PKG}`);
  await sleep(WARM ? 400 : 1200);
  const out = sh(`date +%s%3N; am start -W ${WARM ? '--activity-clear-task ' : ''}-n ${ACT}`);
  const epoch = Number(out.split('\n')[0]);
  const total = Number(out.match(/TotalTime: (\d+)/)?.[1] ?? NaN);
  return { epoch, splash: total };
}

async function oneRun(n) {
  const { epoch, splash } = await launch();
  const page = await connect();
  // Attached before the page's own document has committed: wait for it (localStorage is refused until then).
  await waitFor(page, `location.origin.includes('appassets') && !!window.__catosPerf && (localStorage.length, true)`, 30000, 50);
  const origin = await page.evaluate('performance.timeOrigin');
  const nav = origin - epoch; // ms from the launch command to the page's navigation start
  await page.evaluate(`localStorage.setItem('catos:perf','on')`);
  const at = (k, P) => (P.marks[k] == null ? null : r0(nav + P.marks[k]));
  const res = { run: n, mode: (WARM ? 'warm' : 'cold') + (FRESH ? '-fresh' : ''), splash, nav: r0(nav) };

  if (EAGER) {
    await waitFor(page, `!!document.querySelector('.cw') && !document.documentElement.hasAttribute('data-intro')`, 45000, 60);
    const tries = [];
    for (let i = 0; i < 80; i += 1) {
      const m = await page.evaluate(muddleAt).catch(() => null);
      if (m) { const t = await page.evaluate('performance.now()'); await tapCdp(page, m.x, m.y); tries.push(r0(nav + t)); }
      await sleep(250);
      if (await page.evaluate(`location.hash.startsWith('#/duel')`)) break;
    }
    const P = await page.evaluate('window.__catosPerf');
    const hit = P.taps.findLast?.((t) => /cw-muddle/.test(t[1])) ?? null;
    res.eager = { firstTapSent: tries[0] ?? null, tapsTried: tries.length, opened: await waitFor(page, inDuel, 15000) ? r0(nav + await page.evaluate('performance.now()')) : null, brandTitle: at('title-shown', P), complete: at('village-baked', P) };
    page.close();
    return res;
  }

  // 1. The first visually complete village viewport.
  const done = await waitFor(page, `(() => { const P = window.__catosPerf, m = P.marks; if (document.documentElement.hasAttribute('data-intro') || document.documentElement.hasAttribute('data-title') || document.querySelector('.title-card:not(#title)')) return false;
    if (m['village-baked'] == null) return false; const art = document.querySelector('.cw-art'); const lit = document.querySelector('.cw-art-lit');
    const painted = (art && art.complete && art.naturalWidth > 0) || (lit && !lit.hidden && lit.width > 1);
    const walls = [...document.querySelectorAll('.cw-house:not(.cw-house--ground)')]; const drawn = walls.filter((w) => w.dataset.ready === 'true').length;
    return painted && drawn === walls.length && walls.length > 0 ? { at: performance.now(), drawn, walls: walls.length } : false; })()`, 60000, 80);
  const P = await page.evaluate('window.__catosPerf');
  const film = P.film;
  const gaps = film ? film.times.slice(1).map((t, i) => t - film.times[i]) : [];
  const filmEnd = film ? film.start + (film.times.at(-1) - film.times[0]) : null;
  res.film = film ? { first: at('film-first-frame', P), presented: film.presented, decoded: film.total, dropped: film.dropped, gapP50: pct(gaps, 50), gapMax: gaps.length ? Math.max(...gaps) : null, stalls50: gaps.filter((g) => g > 50).length, stalls100: gaps.filter((g) => g > 100).length,
    longDuring: P.long.filter(([s, d]) => s + d > film.start && s < filmEnd).map(([s, d]) => d) } : null;
  res.raw = { nav: r0(nav), marks: P.marks, long: P.long, filmTimes: film?.times ?? [], taps: P.taps };
  res.title = at('title-shown', P);
  res.curtainDown = at('curtain-down', P);
  res.complete = done ? r0(nav + Math.max(done.at - 0, 0)) : null;
  res.completeMarks = { dom: at('village-dom', P), baked: at('village-baked', P), ready: at('village-ready', P), titleGone: at('title-gone', P), revealed: at('revealed', P), audioContext: at('audio-context', P), audioMs: P.audioMs ?? null, filmReleaseMs: P.filmReleaseMs ?? null };
  res.longTasks = { count: P.long.length, total: P.long.reduce((a, [, d]) => a + d, 0), max: P.long.reduce((a, [, d]) => Math.max(a, d), 0), over200: P.long.filter(([, d]) => d > 200).length };
  const boot = P.frames.map(([, d]) => d);
  res.bootFrames = { n: boot.length, p50: pct(boot, 50), p95: pct(boot, 95), max: boot.length ? Math.max(...boot) : null };
  res.shotComplete = shot(`run${n}-${res.mode}-complete`);

  // 2. A pan across the map with real touches.
  await sleep(1500);
  const W = Number(sh('wm size').match(/(\d+)x(\d+)/)[1]), H = Number(sh('wm size').match(/(\d+)x(\d+)/)[2]);
  gfx(true);
  const sampling = page.evaluate('window.__catosPerf.sample(5200)');
  for (const [a, b] of [[0.8, 0.2], [0.8, 0.2], [0.2, 0.8], [0.2, 0.8], [0.2, 0.8]]) { sh(`input swipe ${r0(W * a)} ${r0(H * 0.5)} ${r0(W * b)} ${r0(H * 0.5)} 350`); await sleep(250); }
  const pan = await sampling;
  const g = gfx(false);
  res.pan = { raf: { n: pan.length, p50: pct(pan, 50), p90: pct(pan, 90), p95: pct(pan, 95), p99: pct(pan, 99), max: Math.max(...pan), over33: pan.filter((x) => x > 33.4).length, over50: pan.filter((x) => x > 50).length }, gfx: g };
  // Idle village, no touching: what an ordinary moment costs.
  gfx(true);
  const idle = await page.evaluate('window.__catosPerf.sample(4000)');
  res.idle = { raf: { n: idle.length, p50: pct(idle, 50), p95: pct(idle, 95), max: Math.max(...idle) }, gfx: gfx(false) };
  res.shotPan = shot(`run${n}-${res.mode}-after-pan`);

  // 3. A tap on tonight's Muddle opens the duel; then back to the village.
  const m = await page.evaluate(muddleAt);
  await sleep(700);
  const m2 = await page.evaluate(muddleAt);
  if (m2) {
    await page.evaluate(`delete window.__catosPerf.marks['village-baked']; delete window.__catosPerf.marks['village-dom']; 0`);
    const t = await page.evaluate('performance.now()');
    await tapCdp(page, m2.x, m2.y);
    const visible = await waitFor(page, `document.querySelector('.dl[data-arena]') ? new Promise((r) => requestAnimationFrame(() => r(performance.now()))) : false`, 15000, 30);
    const P2 = await page.evaluate('window.__catosPerf');
    const down = P2.taps.at(-1)?.[0];
    res.tap = { pressToDuel: visible ? r0(visible - t) : null, pointerdownLag: down != null ? r0(down - t) : null };
    res.shotDuel = shot(`run${n}-${res.mode}-duel`);
    await sleep(1200);
    const t2 = await page.evaluate(`(location.hash = '#/world', performance.now())`);
    const back = await waitFor(page, `window.__catosPerf.marks['village-baked'] != null && !!document.querySelector('.cw')`, 30000, 50);
    const P3 = await page.evaluate('window.__catosPerf');
    res.back = { dom: P3.marks['village-dom'] != null ? r0(P3.marks['village-dom'] - t2) : null, baked: back ? r0(P3.marks['village-baked'] - t2) : null };
  } else res.tap = { error: m ? 'muddle moved' : 'no muddle on screen' };

  // 4. Repeated village > duel > village: does anything pile up?
  if (LOOPS) {
    const census = `(() => ({ heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, canvases: document.querySelectorAll('canvas').length, videos: document.querySelectorAll('video').length, nodes: document.getElementsByTagName('*').length }))()`;
    const before = await page.evaluate(census);
    const pssBefore = Number(sh(`dumpsys meminfo ${PKG} | grep -m1 "TOTAL PSS"`).match(/TOTAL PSS:\s+(\d+)/)?.[1] ?? NaN);
    const idleBefore = res.idle.raf.p50;
    for (let i = 0; i < LOOPS; i += 1) {
      await page.evaluate(`location.hash = '#/duel'`); await waitFor(page, inDuel, 15000, 50); await sleep(900);
      await page.evaluate(`location.hash = '#/world'`); await waitFor(page, `!!document.querySelector('.cw')`, 15000, 50); await sleep(1500);
    }
    await page.send('HeapProfiler.collectGarbage').catch(() => {});
    await sleep(1500);
    const after = await page.evaluate(census);
    const pssAfter = Number(sh(`dumpsys meminfo ${PKG} | grep -m1 "TOTAL PSS"`).match(/TOTAL PSS:\s+(\d+)/)?.[1] ?? NaN);
    const idle2 = await page.evaluate('window.__catosPerf.sample(4000)');
    const { result: win } = await page.send('Runtime.evaluate', { expression: 'window' });
    const { listeners: wl } = await page.send('DOMDebugger.getEventListeners', { objectId: win.objectId });
    const { result: doc } = await page.send('Runtime.evaluate', { expression: 'document' });
    const { listeners: dl } = await page.send('DOMDebugger.getEventListeners', { objectId: doc.objectId });
    res.loops = { n: LOOPS, before: { ...before, pssMB: r0(pssBefore / 1024), idleP50: idleBefore }, after: { ...after, pssMB: r0(pssAfter / 1024), idleP50: pct(idle2, 50), idleP95: pct(idle2, 95) }, windowListeners: wl.length, documentListeners: dl.length };
  }

  const log = sh('logcat -d -v epoch');
  // Chrome's own word for a map that could not finish drawing: GPU tile memory ran out.
  const tiles = log.split('\n').filter((l) => /tile memory limits exceeded/.test(l)).map((l) => r0(Number(l.trim().split(/\s+/)[0]) * 1000 - epoch));
  res.tileWarnings = { count: tiles.length, firstAt: tiles[0] ?? null, lastAt: tiles.at(-1) ?? null };
  res.logErrors = log.split('\n').filter((l) => /CAT OS|Uncaught|chromium.*(ERROR|Error)|E\/MediaCodec|E\/cr_|GL_OUT_OF_MEMORY|lowmemorykiller.*catos/i.test(l)).slice(0, 15);
  res.decoder = [...new Set((log.match(/c2\.[\w.]+decoder[\w.]*|OMX\.[\w.]+/g) ?? []))];
  page.close();
  return res;
}

const device = { model: sh('getprop ro.product.model').trim(), android: sh('getprop ro.build.version.release').trim(), soc: sh('getprop ro.soc.model').trim(), ramMB: r0(Number(sh('cat /proc/meminfo').match(/MemTotal:\s+(\d+)/)[1]) / 1024),
  webview: (sh('dumpsys webviewupdate').match(/Current WebView package \(name, version\): \(([^)]+)\)/) ?? [])[1], app: (sh(`dumpsys package ${PKG}`).match(/versionName=(\S+)/) ?? [])[1], dpr: DPR() };
console.log(JSON.stringify({ device }));
const runs = [];
for (let i = 1; i <= RUNS; i += 1) {
  try { const r = await oneRun(i); runs.push(r); console.log(JSON.stringify(r)); }
  catch (err) { console.log(JSON.stringify({ run: i, error: String(err.message ?? err) })); }
  await sleep(1500);
}
const file = join(OUT, `bench-${device.model}-${device.app}-${WARM ? 'warm' : 'cold'}${FRESH ? '-fresh' : ''}${EAGER ? '-eager' : ''}-${Date.now()}.json`);
writeFileSync(file, JSON.stringify({ device, runs }, null, 2));
console.log(`saved ${file}`);
