/**
 * intro.js: the Android app's opening, in one fixed order that never shows a half-built screen.
 *
 *   1. The five-second Nakul Creations film (app only, always skippable), started by index.html before any
 *      module loads. Nothing heavy runs while it plays: on a Galaxy A23 the village being built underneath
 *      dropped a third of its frames and froze it for over two seconds (3.27.0). The village waits for
 *      `filmDone()` before it builds anything on the main thread.
 *   2. The CAT OS title card. It is static markup in index.html (`#title`), complete from the first paint
 *      and sitting under the film's curtain, so when the film ends it is already there, whole: never a word
 *      without its title, never the cream "Loading" page. It stays while the village gets ready.
 *   3. The village, revealed only once its first view is complete (`villageReady()` from home/village.js),
 *      after a short minimum so the name is read, and never later than a failsafe.
 *   4. Then sound (the shared AudioContext is made in an idle moment after the film, core/engagement/
 *      audio.js), the first-visit welcome (`whenIntroDone`), and a few seconds later the ads SDK
 *      (Bridge.settled), which runs in a WebView that shares the page's one thread.
 *
 * The curtain must never trap a learner: a film that will not start, stalls or errors goes straight to the
 * title card; a learner who asks for less motion gets no film and a title card that does not move.
 * 'catos:intro' = 'on' / 'off' and 'catos:title' = 'on' / 'off' override (the gates turn both off).
 */

import { feedbackPrefs } from '../core/engagement/feedback.js';
import { hushWorld } from '../world/audio.js';
import { deferAudioUntil } from '../core/engagement/audio.js';

const VIDEO = './assets/intro/nakul-creations-portrait.mp4'; // vertical only; a screen of another shape letterboxes it (intro.css)
const START_BY_MS = 4000;  // not playing by now: something is wrong, go to the title
const LONGEST_MS = 9000;   // five seconds of film; anything past this is a stall
const LEAVE_MS = 350;      // the curtain's fade, and the sound's
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // a transparent pixel, the video's poster
const TITLE_MIN_MS = 1100;  // the name is on screen at least this long once the film has gone
const TITLE_MAX_MS = 9000;  // and never longer than this after the film, ready or not (the village still finishes)
const TITLE_OUT_MS = 480;   // its fade
const SETTLE_MS = 3500;     // after the village shows: the ads SDK may start (Bridge.settled)

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const film = deferred();      // the film is over (or there was none)
const revealed = deferred();  // the title card has gone: the village is the screen
let ready = false, titleUp = false, liftTimer = 0, settled = false;

/** Resolves once the film is over (at once when there is none). The village builds after this. */
export function filmDone() { return film.promise; }

/** Resolves once the opening (film and title card) is over and the village is the screen. */
export function whenIntroDone() { return revealed.promise; }

/** The village's first view is complete: the title card may go (after its minimum). Safe to call more than once. */
export function villageReady() {
  if (ready) return;
  ready = true;
  try { window.__catosPerf?.mark('village-ready'); } catch { /* no probe */ }
  if (!titleUp) { film.promise.then(reveal); return; }
  film.promise.then(() => setTimeout(liftTitle, Math.max(0, filmEndedAt + TITLE_MIN_MS - performance.now())));
}

let filmEndedAt = 0;
function endFilm() {
  if (filmEndedAt) return;
  filmEndedAt = performance.now();
  film.resolve();
  if (!titleUp) return;
  // A screen that is not the village (a notification opened the letters) has nothing to wait for.
  if (!/^#\/(world)?(\?|$)/.test(location.hash || '#/world')) setTimeout(liftTitle, TITLE_MIN_MS);
  liftTimer = setTimeout(liftTitle, TITLE_MAX_MS);
}

function liftTitle() {
  if (!titleUp) return;
  titleUp = false;
  clearTimeout(liftTimer);
  const root = document.documentElement, el = document.getElementById('title');
  const done = () => { root.removeAttribute('data-title'); el?.classList.remove('is-leaving'); el?.setAttribute('hidden', ''); reveal(); };
  if (!el || root.hasAttribute('data-reduced-motion')) { done(); return; }
  el.classList.add('is-leaving');
  setTimeout(done, TITLE_OUT_MS);
}

function reveal() {
  revealed.resolve();
  hushWorld(false);
  try { window.__catosPerf?.mark('revealed'); } catch { /* no probe */ }
  if (settled) return;
  settled = true;
  // The ads SDK's hidden WebView shares this page's thread: it starts once the village has settled (Ads.java).
  setTimeout(() => { try { window.CatOSAndroid?.settled?.(); } catch { /* an older app */ } }, SETTLE_MS);
}

function titleWanted() {
  const root = document.documentElement;
  let pref = null;
  try { pref = localStorage.getItem('catos:title'); } catch { /* no storage */ }
  if (pref === 'off') return false;
  if (pref === 'on') return true;
  let standalone = false;
  try { standalone = matchMedia('(display-mode: standalone)').matches; } catch { /* old browser */ }
  return root.hasAttribute('data-intro') || standalone;
}

/** Raise the opening if index.html asked for it. Call once, after the motion and sound preferences are applied. */
export function beginIntro() {
  const root = document.documentElement;
  const curtain = document.getElementById('intro');
  titleUp = titleWanted() && !!document.getElementById('title');
  if (titleUp) {
    root.setAttribute('data-title', '');
    document.getElementById('title').removeAttribute('hidden');
    // The sound waits for the film, then for an idle moment (making an AudioContext holds the page).
    deferAudioUntil(film.promise);
    hushWorld(true);
  } else {
    root.removeAttribute('data-title');
    document.getElementById('title')?.setAttribute('hidden', '');
    deferAudioUntil(revealed.promise);
  }
  // index.html may already have started the video (so a slow phone shows it at once): adopt it.
  const early = curtain?.querySelector('video.intro__video') ?? null;
  const p = feedbackPrefs();
  const level = p.music ? p.musicVolume : 0;
  // The next cold open starts the video before this module loads, at this volume (the setting itself lives in IndexedDB).
  try { localStorage.setItem('catos:intro-sound', String(Math.min(1, Math.max(0, level)))); } catch { /* no storage */ }
  const release = (v) => { if (!v) return; const t0 = performance.now(); try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* gone */ } v.remove(); try { if (window.__catosPerf) window.__catosPerf.filmReleaseMs = Math.round(performance.now() - t0); } catch { /* no probe */ } };
  if (!root.hasAttribute('data-intro') || !curtain) { release(early); root.removeAttribute('data-intro'); endFilm(); return; }
  // data-reduced-motion is the resolved answer (prefs.js): a learner who asked for less motion gets no film.
  if (root.hasAttribute('data-reduced-motion')) { release(early); root.removeAttribute('data-intro'); endFilm(); return; }

  let over = false;
  // Hidden from screen readers while the curtain is up (not `inert`: online-gate.js owns that on #shell).
  const behind = [...document.body.children].filter((el) => el !== curtain && el.id !== 'title' && !el.matches('script, noscript, template') && !el.hasAttribute('aria-hidden'));
  for (const el of behind) el.setAttribute('aria-hidden', 'true');
  if (!titleUp) hushWorld(true);

  const video = early ?? document.createElement('video');
  if (!early) {
    video.className = 'intro__video';
    // A transparent poster: without it Android's WebView shows a grey play button until the first frame (it looked like an ad loading).
    video.poster = BLANK;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('aria-hidden', 'true');
    video.src = VIDEO;
  }
  // Seen only once a frame is actually playing (intro.css), so nothing but the curtain's dark shows before it.
  const shown = () => video.classList.add('is-playing');
  if (!video.paused && video.currentTime > 0) shown(); else video.addEventListener('playing', shown, { once: true });
  video.muted = level <= 0;
  video.volume = Math.min(1, Math.max(0, level));

  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'intro__skip';
  skip.textContent = 'Skip';

  const timers = [];
  const finish = () => {
    if (over) return;
    over = true;
    for (const t of timers) clearTimeout(t);
    // The title card is already whole under the curtain: the curtain fades off it (the compositor's work, not the page's).
    curtain.classList.add('is-leaving');
    const fade = setInterval(() => { video.volume = Math.max(0, video.volume - video.volume * 0.35 - 0.001); }, 40);
    setTimeout(() => {
      clearInterval(fade);
      release(video);
      curtain.replaceChildren();
      curtain.classList.remove('is-leaving');
      root.removeAttribute('data-intro');
      for (const el of behind) el.removeAttribute('aria-hidden');
      endFilm();
      if (!titleUp) reveal();
    }, LEAVE_MS);
  };

  try {
    skip.addEventListener('click', finish);
    video.addEventListener('ended', finish);
    // Android's WebView can sit on the last frame without ever firing 'ended' (it froze there for a second and a half).
    video.addEventListener('timeupdate', () => { if (video.duration && video.currentTime >= video.duration - 0.15) finish(); });
    video.addEventListener('error', finish);
    if (video.ended || video.error) { finish(); return; }
    if (early) curtain.append(skip); else curtain.replaceChildren(video, skip);
    timers.push(setTimeout(() => { if (video.paused || video.currentTime === 0) finish(); }, START_BY_MS));
    timers.push(setTimeout(finish, LONGEST_MS));
    // A browser that refuses sound before a tap still plays the picture.
    if (video.paused) video.play().catch(() => { video.muted = true; return video.play(); }).catch(finish);
    skip.focus({ preventScroll: true });
  } catch { finish(); }
}
