/**
 * app.js — the application bootstrap. The ONLY file that wires layers
 * together: it creates the storage adapter, registers shell routes AND
 * module routes, applies the stored theme, registers the service
 * worker, and installs global error handling. It stays a thin wiring
 * layer (FOLDER_STRUCTURE.md); modules own their screens.
 */

import { IndexedDBAdapter } from './core/storage/indexeddb-adapter.js';
import { Router } from './core/router/router.js';
import { toast } from './ui/components/cat-toast.js';
import { registerRC } from './modules/reading-comprehension/index.js';
import { registerPJ } from './modules/para-jumbles/index.js';
import { registerPS } from './modules/para-summary/index.js';
import { registerOOO } from './modules/odd-one-out/index.js';
import { registerWD } from './modules/word-dna/index.js';
import { registerLanguageGarden } from './modules/language-garden/index.js';
import { registerBank } from './modules/verbal-bank/index.js';
import { registerDuel } from './duel/index.js';
import { startLibrarySync } from './core/content-loader/library-sync.js';
import { registerWorld, isWorldRoute } from './world/index.js';
import { syncStage } from './world/stage.js';
import { silenceWorld, startMusic, quietWorld } from './world/audio.js';
import { hourWord } from './world/engine/palette.js';
import { initFeedback, installGlobalFeedback } from './core/engagement/feedback.js';
import { loadTheme, applyTheme, loadReadingSize, applyReadingSize, applyMotion } from './shell/prefs.js';
import { installOnlineGate } from './shell/online-gate.js';
import { beginIntro } from './shell/intro.js';
import { inApp, track } from './core/native.js';
import './ui/components/cat-nav.js';
import { dismissTopLayer } from './ui/modal.js';

/* ------------------------------------------------------------------ */
/* Global error handling — one calm surface, details in the console.  */
/* ------------------------------------------------------------------ */

/* index.html installs the first-line handlers before this file is even
   requested — see the boot watchdog there, and why. These add the toast,
   which needs a component this graph provides. */
window.addEventListener('error', (e) => {
  // The browser's own "I will retry next frame" notice, not a fault.
  if (typeof e.message === 'string' && e.message.startsWith('ResizeObserver loop')) return;
  console.error('[CAT OS]', e.error ?? e.message);
  toast('That action did not finish. Try again, or reopen the game.', 'error');
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('[CAT OS]', e.reason);
  toast('That action did not finish. Try again, or reopen the game.', 'error');
});

/* ------------------------------------------------------------------ */
/* Storage + theme                                                    */
/* ------------------------------------------------------------------ */

const APP_VERSION = '3.25.0'; // keep in step with CHANGELOG.md and android/app/build.gradle versionName

const storage = new IndexedDBAdapter();

/* ------------------------------------------------------------------ */
/* Shell screens                                                       */
/* ------------------------------------------------------------------ */

/* The Home and Practice screens are gone (1.0.0): the village is both.
   The dashboard helpers that fed them — a per-module "Continue your
   journey" card, Today's Discovery, a garden line — went with them in
   2.1.2. They had been unreachable since Home became a redirect, and
   they were dragging every module's store, tiers and loader, plus the
   engagement stats and the garden's scene, into the boot graph: 66
   modules and 590 KB a learner standing in the village never asked for.
   Release 2.1.1 (commit 9a99828) has them if a dashboard ever returns. */

/**
 * The two routes the world replaced.
 *
 * `#/home` was a dashboard — a greeting, a Continue card, a module list —
 * and `#/practice` was the list of rooms beyond the Gate. Since 1.0.0 the
 * valley is both of those things, and since 1.2.0 the first thing a new
 * learner sees is Wick standing in it. Keeping the old screens alive
 * behind a hash meant two answers to "where am I?", so the screens are
 * gone and the addresses simply come home. Old links, old bookmarks and
 * an installed PWA whose start_url predates the world all still work.
 */
function renderHome() { location.replace('#/world'); }
function renderPractice() { location.replace('#/world'); }



function renderNotFound(outlet) {
  outlet.innerHTML = `
    <section class="screen">
      <div class="empty">
        <div class="empty__glyph" aria-hidden="true">?</div>
        <h1>Screen not found</h1>
        <p>That address doesn't exist. It may be from an older version.</p>
        <a class="btn btn--primary" href="#/world">Back to the village</a>
      </div>
    </section>
  `;
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function boot() {
  window.__catosBack = dismissTopLayer;
  // 0. In the Android app a free player plays online (shell/online-gate.js).
  installOnlineGate();

  // 1. Storage first — the theme depends on it. If IndexedDB is
  //    unavailable the app still runs; it just can't persist yet.
  try {
    await storage.init();
    applyTheme(await loadTheme(storage));
    applyReadingSize(await loadReadingSize(storage));
    await initFeedback(storage);
    applyMotion();
  } catch (err) {
    console.error('[CAT OS] storage init failed:', err);
    toast('Local storage is unavailable. Nothing will be saved.', 'error');
  }

  // Audio identity: one place installs press / toggle / paper feedback for
  // every button, and unlocks audio (autoplay policy) + plays the opening
  // chime on the first gesture. Installed unconditionally so it works even
  // if storage init failed (sound simply stays at its OFF default).
  installGlobalFeedback();

  // The Android app opens with a skippable intro video over the village that
  // loads underneath it (shell/intro.js). Needs the motion and sound
  // preferences above; does nothing on the web.
  beginIntro();

  // 2. Router: shell routes + module routes. Modules receive a
  //    context object (today: storage) rather than importing globals,
  //    keeping them testable and island-shaped (Rule 5).
  const outlet = document.getElementById('view');
  document.querySelector('.skip')?.addEventListener('click', (e) => {
    e.preventDefault();
    outlet.focus({ preventScroll: true });
    outlet.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  const router = new Router(outlet)
    .register({ path: '/home',     title: 'Home',     render: renderHome })
    .register({ path: '/practice', title: 'Practice', render: renderPractice })
    // Both are shell screens one tap away, not the screen a cold open lands
    // on, so they load when they are opened (see the RC module for why).
    .register({ path: '/growth',   title: 'Growth',   render: (o) => import('./shell/growth.js').then((m) => m.renderGrowth(o, { storage })) })
    .register({ path: '/settings', title: 'Settings', render: (o) => import('./shell/settings.js').then((m) => m.renderSettings(o, { storage, version: APP_VERSION })) })
    .register({ path: '/pro',      title: 'CAT OS Pro', render: (o) => import('./shell/pro.js').then((m) => m.renderPro(o)) })
    .registerNotFound({ title: 'Not found', render: renderNotFound });

  registerRC(router, { storage });
  registerPJ(router, { storage });
  registerPS(router, { storage });
  registerOOO(router, { storage });
  registerWD(router, { storage }); // soft-hidden from the nav since 0.14.0; its routes stay live
  registerLanguageGarden(router, { storage });
  registerBank(router, { storage });
  registerDuel(router, { storage });
  registerWorld(router, { storage });

  // 1.0.0: the world is the application. A cold open lands in the valley;
  // every learning room is a place in it. The old routes stay registered so
  // nothing that linked to them breaks.
  // A learner who has never been welcomed meets Wick first, in a valley
  // that has not been named yet. Every later cold open lands in the valley.
  // 2.0.0: the village is the application, and the first minutes are the
  // village screen itself, staged — so every cold open lands there.
  router.start('/world');

  // Chrome destroys place: inside the world — the valley, a place, a round,
  // a Rootwood session — the app's header and tab bar are hidden and every
  // screen carries its own way back. The learning rooms beyond keep the
  // world's paper and typography (game.css restyles the shared chrome under
  // [data-world]) and show the tab bar again, since they are deeper pages.
  const applyImmersiveChrome = () => {
    const h = location.hash;
    const inWorld = isWorldRoute(h);
    document.documentElement.toggleAttribute('data-world', inWorld);
    document.documentElement.toggleAttribute('data-immersive', inWorld);
    document.documentElement.toggleAttribute('data-room', !inWorld);
    if (!inWorld) silenceWorld();
    // Reading a passage is the one place with no sound under it at all (owner, 2026-11-01).
    quietWorld(/^#\/rc\/session\//.test(h) || h === '#/rc/second-look');
    // Rooms beyond the valley still stand somewhere: the region's own scene
    // is painted behind them (src/world/stage.js).
    //
    // Immersive chrome and standing somewhere are two different questions.
    // A timed reading run is immersive (isWorldRoute covers #/rc/session/ so
    // the tab bar goes away under the clock) but it is NOT the valley: it is
    // the Reading Room, and it needs data-stage="reading-room" for world.css
    // to lift the passage onto warm glass. Tying the stage to isWorldRoute
    // unmounted it there, which left .run on var(--g-night) while the prose
    // still inherited the light theme's near-black ink — the passage rendered
    // at 1.14:1 contrast. stageFor() already returns null for the valley, the
    // rounds and the Rootwood, and syncStage() unmounts on null, so asking it
    // on every navigation is both correct and sufficient.
    syncStage(storage).catch(() => { /* the room still works */ });
  };
  applyImmersiveChrome();
  window.addEventListener('hashchange', applyImmersiveChrome);

  /* The Android app: Google Analytics sees one screen_view per place, named
     by the route's first two parts (rc/review, world/place), and the cloud
     save (shell/account.js) runs whenever the learner leaves. */
  if (inApp) {
    const seen = () => track('screen_view', { screen_name: location.hash.split('?')[0].replace(/^#\/?/, '').split('/').slice(0, 2).join('/') || 'world' });
    seen();
    window.addEventListener('hashchange', seen);
    /* activity_finish for every activity saved just now: which one only, never
       answers or timings (privacy.html). A duel's own moves belong to the duel,
       and records older than an hour are a restore, not play. */
    const put = storage.put.bind(storage);
    storage.put = async (store, record) => {
      const key = await put(store, record);
      if (!record?.in_duel && Date.now() - Date.parse(record?.finished_at) < 3_600_000) track('activity_finish', { activity: record.module ?? 'rc' });
      return key;
    };
    import('./shell/account.js').then((m) => m.keepBackedUp(storage)).catch(() => { /* no cloud save this session */ });
    import('./shell/reminders.js').then((m) => m.watchReminders(storage)).catch(() => { /* no reminders this session */ });
  }

  /* The village song plays everywhere, from the first touch, until the
     learner turns it off. Each place has its own lead instrument; a timed
     reading set gets the quiet focus mix, so the tune keeps you company
     without talking over the passage. The song never restarts between
     screens: startMusic only retunes it. */
  const sceneFor = (h) => {
    h = h.split('?')[0];
    if (/^#\/(rc|pj|ps|ooo|wd|bank)\/session\//.test(h) || h === '#/rc/second-look') return 'focus';
    if (h.startsWith('#/round/')) return h.split('/')[2] || 'meadow';
    if (h.startsWith('#/garden')) return 'rootwood';
    return h.match(/^#\/world\/place\/([\w-]+)/)?.[1] ?? 'world';
  };
  const retune = () => startMusic(sceneFor(location.hash), { hour: hourWord(new Date()) });
  /* Only the scene is chosen here, once. Waking the audio is not one-shot: world/audio.js
     wakes itself on every gesture and every return to the page, because a touch
     pointerdown or a swipe may not unlock it and a backgrounded tab suspends it. */
  const firstTouch = () => {
    window.removeEventListener('pointerdown', firstTouch, true);
    window.removeEventListener('keydown', firstTouch, true);
    retune();
  };
  window.addEventListener('pointerdown', firstTouch, true);
  window.addEventListener('keydown', firstTouch, true);
  window.addEventListener('hashchange', retune);

  /* The stage is a painted canvas, so it cannot follow a CSS variable:
     switching to dark has to repaint the valley at night. Both the
     explicit switch (settings.js fires catos:theme) and the system one
     (a learner whose phone goes dark at sunset while the app is open). */
  const restage = () => { syncStage(storage).catch(() => { /* the room still works */ }); };
  window.addEventListener('catos:theme', restage);
  try { globalThis.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', restage); } catch { /* old browser */ }

  // The Rootwood's own session sounds (the key, the leaf taps, growth) keep
  // their location-aware state; the world engine now carries all ambience.
  /* The Rootwood's own audio graph is 35 KB and belongs to one module; a
     learner who never walks in should never pay for it. Both hooks below
     load it on demand and are no-ops until then. */
  let gardenAudioLoaded = false;
  const gardenAudio = () => import('./modules/language-garden/logic/audio.js');
  const syncGardenLocation = () => {
    const h = location.hash;
    const where = h.startsWith('#/garden/session') ? 'session' : h.startsWith('#/garden/') ? 'inner' : null;
    if (where === null && !gardenAudioLoaded) return;   // nothing to silence yet
    gardenAudioLoaded = true;
    gardenAudio().then((m) => m.setGardenLocation(where)).catch(() => { /* the room still works */ });
  };
  window.addEventListener('hashchange', syncGardenLocation);
  syncGardenLocation();

  // (Nav taps are covered by installGlobalFeedback's press delegation.)
  // A separate, minimal unlock for the garden's own audio graph — mirrors
  // installGlobalFeedback's early-gesture unlock for the shell's sound,
  // but stays a module-local concern (Rule 5) rather than teaching core/
  // engagement code about a specific module. Deliberately NOT {once:true}:
  // the first gesture may land before sound is even turned on in Settings,
  // and unlockGardenAudio() is a cheap no-op once the context is running.
  const wakeGarden = () => {
    if (!gardenAudioLoaded) return;                      // never entered the Rootwood
    gardenAudio().then((m) => m.unlockGardenAudio()).catch(() => { /* no sound */ });
  };
  // Not only pointerdown: a touch pointerdown may not unlock audio, pointerup/touchend/click do.
  for (const t of ['pointerdown', 'pointerup', 'touchend', 'click']) window.addEventListener(t, wakeGarden, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden') wakeGarden(); });

  // 3. Service worker — relative path so it works from a GitHub Pages
  //    subpath. Registration failure is non-fatal (e.g. plain HTTP).
  //
  // This is a hash-routed SPA (core/router/router.js never triggers a
  // full navigation), and a browser only re-checks service-worker.js
  // for changes on registration, i.e. on a real page load. A tab left
  // open across a deploy would otherwise keep its original content
  // cache forever, no matter how many times CONTENT_VERSION bumps —
  // so we check for updates explicitly and reload once a new worker
  // actually takes control (not on the very first install: `hadController`
  // guards that so a fresh visit doesn't get an extra reload).
  // 1.0.0: registration waits for the first screen to paint and settle, so a
  // cold open of the valley is never starved by the precache of ~700 files.
  // The library sync does not depend on registration succeeding: it walks
  // the manifest and lets whatever worker is already controlling the page
  // keep the files. It used to live INSIDE the try below, so a registration
  // that threw — a host that cannot serve the worker, a private window —
  // meant the library was never fetched at all.
  // The Android app carries every file inside it (android/), so there is
  // nothing to download and no worker to keep: both are web-only.
  if (inApp) return;

  startLibrarySync({ delayMs: 7000 });

  if ('serviceWorker' in navigator) {
    // Long enough for the valley to have painted, short enough that a
    // thirty-second visit still installs something. At 3500 ms a learner who
    // opened the app, looked, and closed it installed nothing at all — and
    // the boot that wait was protecting is now 65 requests, not 153.
    await new Promise((r) => setTimeout(r, 1200));
    try {
      const hadController = !!navigator.serviceWorker.controller;
      let refreshing = false;

      /* A new worker must never reload the tab out from under a running
         clock. The worker calls skipWaiting() on install and claim() on
         activate, so controllerchange can fire at any moment — including
         four minutes into a five-minute passage, from the 30-minute timer
         or from the visibilitychange check that runs every time the learner
         comes back to the tab. That reload ends the run and records nothing.
         So: never update while a run is open, and if a controller change
         lands anyway, hold the reload until the learner leaves the run. */
      /* Three routes out of twenty were protected. A run is not the only
         place a reload costs something: a Learning Page, a review, a lesson,
         a browser half-scrolled and — worst of all — the RESULT screen, which
         is where the stars, the goods and the coins are handed over. The old
         rule reloaded the moment the learner LEFT a run, which is precisely
         the navigation into that result. */
      const busy = () => {
        const h = location.hash;
        return /^#\/[a-z-]+\/session\//.test(h)          // any timed run
          || h.startsWith('#/round/')                      // a vocabulary round
          || h === '#/rc/second-look'
          || /^#\/[a-z-]+\/(learn|mentor|review)\//.test(h) // reading, at length
          || h.startsWith('#/garden/');                    // the Rootwood's six beats
      };
      /* The one safe moment to swap the app under a learner is when they are
         standing in the village with nothing open. Everywhere else the
         reload waits. */
      const idleAtHome = () => location.hash === '#/world' || location.hash === '';
      let pendingReload = false;
      const reloadNow = () => { refreshing = true; window.location.reload(); };
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || refreshing) return;
        if (!idleAtHome()) { pendingReload = true; return; }
        reloadNow();
      });
      window.addEventListener('hashchange', () => {
        if (pendingReload && !refreshing && idleAtHome()) reloadNow();
      });

      const registration = await navigator.serviceWorker.register('./service-worker.js');
      const update = () => {
        if (busy()) return;                  // don't even start an install mid-read
        registration.update().catch(() => { /* offline, or a host that cannot serve the worker */ });
      };
      update();
      setInterval(update, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') update();
      });
    } catch (err) {
      console.warn('[CAT OS] service worker registration failed:', err);
    }
  }
}

/* The flag index.html's watchdog is waiting for. If the bootstrap throws on
   its way here, the watchdog says so instead of leaving "Loading…" up. */
boot().then(() => { window.__catosBooted = true; }).catch((err) => {
  console.error('[CAT OS] boot failed', err);
});
