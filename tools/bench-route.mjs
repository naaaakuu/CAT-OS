#!/usr/bin/env node
/**
 * bench-route.mjs: the opening, the village and the first duel on a real phone, measured the way a player
 * meets them, over adb. Companion to bench-device.mjs (same milestone definitions: the page's own probe,
 * window.__catosPerf in index.html), for the questions it cannot answer:
 *
 *   node tools/bench-route.mjs --serial X [--runs 3] [--warm] [--fresh] [--skip] [--detached] [--route] [--record] [--out dir]
 *
 *   --detached  nothing is attached while the opening plays: devtools connect only once the village has been
 *               up for a while (--settle seconds after launch, default 24), and read what the page recorded.
 *   --skip      taps Skip (a real touch) as soon as the film is playing, instead of watching it.
 *   --fresh     a new player on throwaway data: reinstalls the .dev test app first (--apk <file>; never any other package).
 *   --route     after the opening: sustained pans both ways, quick reversals, a real tap on tonight's Muddle
 *               into the duel, Back to the village and an immediate pan, then Home, resume, and pan again.
 *               Each stretch reports its frame times (the page's rAF and the phone's own frame stats).
 *   --record    a picture of the screen about twice a second for the whole run (adb screencap; many phones have no
 *               screenrecord), each named by its ms from launch, so missing scenery can be lined up with stalls and
 *               tile warnings. It costs the phone CPU: time with it off.
 *
 * Milestones, all in ms from the launch command (`am start`):
 *   branding   the CAT OS title card on screen (the film's curtain lifting off it: mark 'curtain-down')
 *   shown      the village is the screen and takes taps (title card gone: 'revealed')
 *   baked      every house drawn exactly for its stage and hour ('village-baked'); before it, each house shows
 *              its quick tinted sprite, so the screen is already whole
 *   tap        from the touch's own timestamp (event.timeStamp) to: the first frame that can show the press
 *              (feedback), the duel's loading screen, its arena, and its first answer button (playable)
 * Needs a build whose WebView devtools are on: the .dev debug build, or the .dev bench build (release code,
 * android/app/build.gradle `bench`). Never touches the Play app.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const PKG = String(opt('pkg', 'com.nakulcreations.catos.dev'));
if (!PKG.endsWith('.dev')) throw new Error('bench-route only drives the .dev test app');
const ACT = `${PKG}/com.nakulcreations.catos.MainActivity`;
const RUNS = Number(opt('runs', 1));
const WARM = !!opt('warm', false), FRESH = !!opt('fresh', false), SKIP = !!opt('skip', false);
const DETACHED = !!opt('detached', false), ROUTE = !!opt('route', false), RECORD = !!opt('record', false);
const SETTLE = Number(opt('settle', 24)) * 1000;
const APK = opt('apk', null);
const OUT = String(opt('out', join(process.cwd(), 'bench-out')));
const SERIAL = opt('serial', null);
const PORT = 9334;
mkdirSync(OUT, { recursive: true });

const ADB = [join(homedir(), 'Library/Android/sdk/platform-tools/adb'), 'adb'].find((p) => p === 'adb' || existsSync(p));
const adbArgs = (...a) => [...(SERIAL ? ['-s', SERIAL] : []), ...a];
const adb = (...a) => execFileSync(ADB, adbArgs(...a), { encoding: 'utf8', maxBuffer: 64 << 20 });
const sh = (cmd) => adb('shell', cmd);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r0 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x));
const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1); };
const stats = (xs) => ({ n: xs.length, p50: pct(xs, 50), p95: pct(xs, 95), worst: xs.length ? +Math.max(...xs).toFixed(1) : null, over33: xs.filter((x) => x > 33.4).length, over33Pct: xs.length ? +(100 * xs.filter((x) => x > 33.4).length / xs.length).toFixed(1) : null, over100: xs.filter((x) => x > 100).length });
const nowEpoch = () => Number(sh('date +%s%3N').trim());

async function connect(timeout = 20000) {
  const t0 = Date.now();
  let ws = null;
  while (Date.now() - t0 < timeout) {
    try {
      const pid = sh(`pidof ${PKG}`).trim().split(/\s+/)[0];
      const sock = sh('cat /proc/net/unix').split('\n').map((l) => l.trim().split(/\s+/).pop()).find((s) => s && s === `@webview_devtools_remote_${pid}`);
      if (sock) {
        try { adb('forward', '--remove', `tcp:${PORT}`); } catch { /* none */ }
        adb('forward', `tcp:${PORT}`, `localabstract:${sock.slice(1)}`);
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: AbortSignal.timeout(1500) })).json();
        const t = list.find((x) => x.type === 'page' && x.url.includes('appassets'));
        if (t) { ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); break; }
      }
    } catch { /* not up yet */ }
    await sleep(150);
  }
  if (!ws) throw new Error('no appassets WebView target (a .dev debug or bench build, running?)');
  let id = 0; const pending = new Map();
  ws.onmessage = (m) => { const msg = JSON.parse(m.data); const p = pending.get(msg.id); if (!p) return; pending.delete(msg.id); msg.error ? p.rej(new Error(JSON.stringify(msg.error))) : p.res(msg.result); };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pending.delete(i)) rej(new Error(`timeout ${method}`)); }, 30000); });
  const evaluate = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  return { send, evaluate, close: () => ws.close() };
}
async function waitFor(page, expr, timeout = 30000, every = 250) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { try { const v = await page.evaluate(expr); if (v) return v; } catch { /* navigating */ } await sleep(every); }
  return null;
}
function gfx(reset) {
  if (reset) { sh(`dumpsys gfxinfo ${PKG} reset`); return null; }
  const out = sh(`dumpsys gfxinfo ${PKG}`);
  const num = (re) => { const m = out.match(re); return m ? Number(m[1]) : null; };
  return { frames: num(/Total frames rendered: (\d+)/), janky: num(/Janky frames: (\d+)/), p50: num(/50th percentile: (\d+)ms/), p90: num(/90th percentile: (\d+)ms/), p95: num(/95th percentile: (\d+)ms/), p99: num(/99th percentile: (\d+)ms/) };
}

const [W, H] = sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
const DPR = Number(sh('wm density').match(/(\d+)\s*$/m)[1]) / 160;
const swipe = (a, b, ms) => sh(`input swipe ${r0(W * a)} ${r0(H * 0.5)} ${r0(W * b)} ${r0(H * 0.5)} ${ms}`);
const tapCss = (x, y) => sh(`input tap ${r0(x * DPR)} ${r0(y * DPR)}`);

/* Installed in the page once devtools are attached: every animation frame's time, and every press with the
   frame after its handler ran (the first frame that can draw the pressed state), and the duel's milestones. */
const RECORDER = `(() => {
  if (window.__route) return 1;
  const R = window.__route = { raf: [], presses: [], duel: {} };
  const f = (t) => { if (R.raf.length < 40000) R.raf.push(+t.toFixed(1)); requestAnimationFrame(f); };
  requestAnimationFrame(f);
  addEventListener('pointerdown', (e) => { const p = { at: e.timeStamp, ran: performance.now(), on: String(e.target?.className?.baseVal ?? e.target?.className ?? '').slice(0, 40) }; R.presses.push(p); requestAnimationFrame((t) => { p.frame = t; }); }, true);
  const view = document.getElementById('view');
  new MutationObserver(() => {
    const d = R.duel, now = performance.now();
    if (!d.loading && view.querySelector('.dl--loading')) d.loading = now;
    if (!d.arena && view.querySelector('.dl[data-arena]')) d.arena = now;
    if (!d.playable && view.querySelector('.dl .opt:not(:disabled)')) d.playable = now;
  }).observe(view, { childList: true, subtree: true });
  return 1;
})()`;
const muddleAt = `(() => { const v = document.querySelector('.cw'); const m = document.querySelector('.cw-muddle'); if (!v || !m || m.hidden) return null;
  const left = parseFloat(m.style.left); if (v.__village) v.__village.look(left);
  const r = m.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.55 }; })()`;

async function launch() {
  sh('logcat -c');
  // Throwaway data: some phones (ColorOS) refuse `pm clear` from adb, so the .dev test app is reinstalled instead.
  if (FRESH) { if (!APK) throw new Error('--fresh needs --apk <the .dev build>'); try { adb('uninstall', PKG); } catch { /* not installed */ } adb('install', APK); }
  if (!WARM) { sh(`am force-stop ${PKG}`); await sleep(1500); } else { sh('input keyevent KEYCODE_HOME'); await sleep(1500); }
  const out = sh(`date +%s%3N; am start -W ${WARM ? '--activity-clear-task ' : ''}-n ${ACT}`);
  return { epoch: Number(out.split('\n')[0]), splash: Number(out.match(/TotalTime: (\d+)/)?.[1] ?? NaN) };
}

async function oneRun(n) {
  let rec = null;
  const tag = `run${n}-${WARM ? 'warm' : 'cold'}${FRESH ? '-fresh' : ''}${SKIP ? '-skip' : ''}${DETACHED ? '-detached' : ''}`;
  let recording = false, shots = [];
  const frameDir = join(OUT, `${tag}-frames-${Date.now()}`);
  const shoot = async (epochRef) => {
    mkdirSync(frameDir, { recursive: true });
    while (recording) {
      const t = Date.now();
      const png = spawnSync(ADB, adbArgs('exec-out', 'screencap', '-p'), { maxBuffer: 64 << 20 }).stdout;
      const ms = r0((t + Date.now()) / 2 - epochRef.v);
      if (png?.length) { const f = join(frameDir, `t${String(ms).padStart(6, '0')}.png`); writeFileSync(f, png); shots.push(ms); }
      await sleep(250);
    }
  };
  const epochRef = { v: 0 };
  const { epoch, splash } = await launch();
  // The phone's clock and this machine's differ: frames are timed against the launch on this machine's clock.
  if (RECORD) { epochRef.v = Date.now() - (nowEpoch() - epoch); recording = true; rec = shoot(epochRef); }
  const res = { run: n, tag, splash };
  let page = null;
  if (SKIP && DETACHED) {
    // No devtools: tap where Skip sits once the film is normally up (twice, in case the first lands before it).
    for (const at of [2600, 3400]) { await sleep(Math.max(0, epoch + at - nowEpoch())); tapCss(W / DPR - 44, 40 + 22); }
  }
  if (!DETACHED) {
    page = await connect();
    await waitFor(page, `location.origin.includes('appassets') && !!window.__catosPerf`, 30000, 50);
    if (SKIP) {
      const ok = await waitFor(page, `(() => { const b = document.querySelector('#intro .intro__skip'); const v = document.querySelector('#intro video'); if (!b || !v || v.currentTime < 0.3) return false; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`, 12000, 60);
      if (ok) tapCss(ok.x, ok.y); else res.skipError = 'no film playing';
    }
  }
  // The village up and the first minute's deferred work (sound, then the ads SDK) under way.
  if (DETACHED) await sleep(Math.max(0, epoch + SETTLE - nowEpoch()));
  if (!page) page = await connect();
  const origin = await page.evaluate('performance.timeOrigin');
  const nav = origin - epoch;
  const rel = (t) => (t == null ? null : r0(nav + t));
  await waitFor(page, `!!window.__catosPerf.marks['revealed']`, 40000);
  await page.evaluate(`localStorage.setItem('catos:perf','on')`); // the next launch samples its first 25 s of frames
  const P = await page.evaluate('window.__catosPerf');
  const m = P.marks;
  const film = P.film;
  const gaps = film ? film.times.slice(1).map((t, i) => t - film.times[i]) : [];
  const skipTap = P.taps.find((t) => /intro__skip/.test(t[1]));
  res.open = {
    nav: r0(nav), filmFirstFrame: rel(m['film-first-frame']), branding: rel(m['curtain-down'] ?? m['title-shown']),
    shown: rel(m['revealed']), baked: rel(m['village-baked']), villageReady: rel(m['village-ready']), audio: rel(m['audio-context']), audioMs: P.audioMs ?? null,
    skipPressed: skipTap ? rel(skipTap[0]) : null, skipToCurtain: skipTap && m['curtain-down'] ? r0(m['curtain-down'] - skipTap[0]) : null,
    film: film ? { presented: film.presented, decoded: film.total, dropped: film.dropped, gap: stats(gaps), watchedMs: film.times.length ? r0(film.times.at(-1) - film.times[0]) : 0 } : null,
    longTasks: { count: P.long.length, total: P.long.reduce((a, [, d]) => a + d, 0), max: P.long.reduce((a, [, d]) => Math.max(a, d), 0), list: P.long.map(([s, d]) => [rel(s), d]) },
    bootFrames: P.frames.length ? { ...stats(P.frames.map(([, d]) => d)), worstAt: rel(P.frames.reduce((a, b) => (b[1] > a[1] ? b : a))[0]) } : null,
  };
  await page.evaluate(RECORDER);

  const seg = async (name, fn) => {
    gfx(true);
    const a = await page.evaluate('performance.now()');
    await fn();
    await sleep(300);
    const b = await page.evaluate('performance.now()');
    const raf = await page.evaluate(`window.__route.raf.filter((t) => t >= ${a} && t <= ${b})`);
    const iv = raf.slice(1).map((t, i) => +(t - raf[i]).toFixed(1));
    const worstI = iv.indexOf(Math.max(...iv));
    return { name, from: rel(a), to: rel(b), raf: { ...stats(iv), worstAt: worstI >= 0 ? rel(raf[worstI + 1]) : null }, gfx: gfx(false) };
  };
  const tapMuddle = async () => {
    await page.evaluate(`(window.__route.duel = {}, window.__route.presses.length = 0, 0)`);
    const at = await page.evaluate(muddleAt);
    if (!at) return { error: 'no Muddle on screen' };
    await sleep(900); // the camera's glide to it
    const at2 = await page.evaluate(`(() => { const m = document.querySelector('.cw-muddle'); const r = m.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.55 }; })()`);
    tapCss(at2.x, at2.y);
    // A touch that opened nothing (it landed on a moving camera, or under something) is recorded and tried once more.
    let missed = null;
    if (!(await waitFor(page, `location.hash.startsWith('#/duel') || !!document.querySelector('.dl')`, 4000, 100))) {
      missed = await page.evaluate(`(() => { const m = document.querySelector('.cw-muddle'); const r = m?.getBoundingClientRect(); return { presses: window.__route.presses.slice(), muddle: r && [r.left, r.top, r.width, r.height].map(Math.round), aimed: ${JSON.stringify(at2)}, top: document.elementsFromPoint(${at2.x}, ${at2.y}).slice(0, 4).map((e) => e.tagName + '.' + String(e.className?.baseVal ?? e.className).slice(0, 30)) }; })()`);
      await page.evaluate(`(window.__route.duel = {}, window.__route.presses.length = 0, 0)`);
      const at3 = await page.evaluate(`(() => { const m = document.querySelector('.cw-muddle'); const r = m.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.55 }; })()`);
      tapCss(at3.x, at3.y);
    }
    const R = await waitFor(page, `(() => { const R = window.__route; return R.duel.playable ? R : false; })()`, 20000, 200);
    if (!R) return { error: 'the duel did not become playable', missed, duel: await page.evaluate('window.__route.duel'), hash: await page.evaluate('location.hash') };
    const p = R.presses.find((x) => /cw-muddle|pet-sprite|cw-invite/.test(x.on)) ?? R.presses[0];
    return { missedFirst: missed, on: p?.on, feedback: p?.frame ? r0(p.frame - p.at) : null, handlerLag: p ? r0(p.ran - p.at) : null, loading: R.duel.loading ? r0(R.duel.loading - p.at) : null, arena: R.duel.arena ? r0(R.duel.arena - p.at) : null, playable: r0(R.duel.playable - p.at) };
  };

  if (!ROUTE) {
    res.tap = await tapMuddle();
  } else {
    const segs = [];
    segs.push(await seg('pan sustained', async () => { for (const [a, b] of [[0.85, 0.15], [0.15, 0.85], [0.85, 0.15], [0.15, 0.85]]) { swipe(a, b, 1200); await sleep(120); } }));
    segs.push(await seg('pan reversals', async () => { for (let i = 0; i < 8; i += 1) { const [a, b] = i % 2 ? [0.3, 0.7] : [0.7, 0.3]; swipe(a, b, 180); await sleep(60); } }));
    res.tap = await tapMuddle();
    await sleep(2500);
    // Back only from inside the duel: in the village, Back leaves the app.
    if (await page.evaluate(`!!document.querySelector('.dl')`)) sh('input keyevent KEYCODE_BACK');
    const backAt = await waitFor(page, `document.querySelector('.cw') && !document.querySelector('.dl') ? performance.now() : false`, 8000, 50);
    if (!backAt) { const leave = await page.evaluate(`!!document.querySelector('.modal, dialog[open]')`); if (leave) sh('input keyevent KEYCODE_ENTER'); await waitFor(page, `!!document.querySelector('.cw')`, 8000, 50); }
    res.backToVillage = backAt ? 'Back key' : 'Back key, then confirm';
    segs.push(await seg('pan right after the duel', async () => { for (const [a, b] of [[0.85, 0.15], [0.15, 0.85], [0.85, 0.15]]) { swipe(a, b, 700); await sleep(80); } }));
    sh('input keyevent KEYCODE_HOME');
    await sleep(6000);
    sh(`am start -n ${ACT}`);
    await sleep(400);
    segs.push(await seg('pan right after resume', async () => { for (const [a, b] of [[0.85, 0.15], [0.15, 0.85], [0.85, 0.15], [0.15, 0.85]]) { swipe(a, b, 700); await sleep(80); } for (let i = 0; i < 6; i += 1) { const [x, y] = i % 2 ? [0.3, 0.7] : [0.7, 0.3]; swipe(x, y, 180); await sleep(60); } }));
    res.route = segs;
  }
  const log = sh('logcat -d -v epoch');
  const tiles = log.split('\n').filter((l) => /tile memory limits exceeded/.test(l)).map((l) => r0(Number(l.trim().split(/\s+/)[0]) * 1000 - epoch));
  res.tileWarnings = { count: tiles.length, at: tiles.slice(0, 40) };
  res.vibrations = (sh('dumpsys vibrator_manager').match(new RegExp(`${PKG.replace(/\./g, '\\.')}[^\\n]*`, 'g')) ?? []).length;
  res.adsStarted = /MobileAds|Ads: initialise|GMA SDK|Use RequestConfiguration/i.test(log);
  if (RECORD) {
    recording = false; await rec;
    // Smaller copies to look through; the full PNGs are dropped.
    spawnSync('sh', ['-c', `cd "${frameDir}" && for f in *.png; do sips -s format jpeg -Z 900 "$f" --out "\${f%.png}.jpg" >/dev/null && rm "$f"; done`]);
    res.recording = { dir: frameDir, frames: shots.length, from: shots[0], to: shots.at(-1) };
  }
  page.close();
  return res;
}

const device = { model: sh('getprop ro.product.model').trim(), android: sh('getprop ro.build.version.release').trim(), soc: sh('getprop ro.soc.model').trim(), ramMB: r0(Number(sh('cat /proc/meminfo').match(/MemTotal:\s+(\d+)/)[1]) / 1024),
  webview: (sh('dumpsys webviewupdate').match(/Current WebView package \(name, version\): \(([^)]+)\)/) ?? [])[1], app: (sh(`dumpsys package ${PKG}`).match(/versionName=(\S+)/) ?? [])[1], refresh: sh('dumpsys display').match(/renderFrameRate ([\d.]+)/)?.[1] ?? null };
console.log(JSON.stringify({ device }));
const runs = [];
for (let i = 1; i <= RUNS; i += 1) {
  try { const r = await oneRun(i); runs.push(r); console.log(JSON.stringify(r)); }
  catch (err) { console.log(JSON.stringify({ run: i, error: String(err.stack ?? err) })); }
  await sleep(2000);
}
const file = join(OUT, `route-${device.model}-${device.app}-${WARM ? 'warm' : 'cold'}${FRESH ? '-fresh' : ''}${SKIP ? '-skip' : ''}${DETACHED ? '-detached' : ''}${ROUTE ? '-route' : ''}-${Date.now()}.json`);
writeFileSync(file, JSON.stringify({ device, runs }, null, 2));
console.log(`saved ${file}`);
process.exit(0);
