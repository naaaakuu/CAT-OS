/**
 * intro.js — the Android app's opening: the five-second Nakul Creations
 * video, played over a village that is already loading underneath. Always
 * skippable. It plays on every cold open of the app and never on the web
 * (index.html raises the curtain only where the Android shell is present;
 * localStorage 'catos:intro' = 'on' previews it in a browser, 'off' keeps it
 * away, which is what the gates do).
 *
 * The curtain must never trap a learner: a video that will not start, stalls
 * or errors ends the intro, and so does a learner who asks for less motion.
 * While it plays the village music and the first-visit hello wait
 * (whenIntroDone), so nothing talks over the video's own sound.
 */

import { feedbackPrefs } from '../core/engagement/feedback.js';
import { hushWorld } from '../world/audio.js';

const VIDEO = './assets/intro/nakul-creations-portrait.mp4'; // vertical only; a screen of another shape letterboxes it (intro.css)
const START_BY_MS = 4000;  // not playing by now: something is wrong, carry on
const LONGEST_MS = 9000;   // five seconds of video; anything past this is a stall
const LEAVE_MS = 350;      // the curtain's fade, and the sound's
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // a transparent pixel, the video's poster

let finished = Promise.resolve();

/** Resolves once the intro is over (at once when there is none). */
export function whenIntroDone() { return finished; }

/**
 * The title card. Redrawn in 3.24.0 (owner, 2026-11-30: the gold wreath,
 * embers, blur and light sweep looked machine-made): the name set quietly in
 * the storybook serif on warm dark, a short gilt rule under it, one line, and
 * a plain fade. Nothing flies, glows or sparkles. It follows the opening video
 * in the app, and opens an installed web app on its own. A tap ends it; less
 * motion skips it; 'catos:title' = 'off' keeps it away, 'on' shows it in any
 * browser.
 */
const TITLE_MS = 2100;  // on screen, before it starts to leave
const TITLE_OUT = 520;  // its fade

function titleWanted() {
  const root = document.documentElement;
  if (root.hasAttribute('data-reduced-motion')) return false;
  let pref = null;
  try { pref = localStorage.getItem('catos:title'); } catch { /* no storage */ }
  if (pref === 'off') return false;
  if (pref === 'on') return true;
  let standalone = false;
  try { standalone = matchMedia('(display-mode: standalone)').matches; } catch { /* old browser */ }
  return root.hasAttribute('data-intro') || standalone;
}

/** Show the title card; resolves once it has gone. */
export function showTitle() {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'title-card';
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', 'CAT OS');
    el.innerHTML = '<div class="title-card__lockup"><h1 class="title-card__word">CAT OS</h1><i class="title-card__rule" aria-hidden="true"></i><p class="title-card__tag">A village of words</p></div>';
    document.body.appendChild(el);
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      el.classList.add('is-leaving');
      setTimeout(() => { el.remove(); resolve(); }, TITLE_OUT);
    };
    el.addEventListener('pointerdown', end);
    setTimeout(end, TITLE_MS);
  });
}

/** Raise the intro if index.html asked for it. Call once, after the motion preference is applied. */
export function beginIntro() {
  const root = document.documentElement;
  const curtain = document.getElementById('intro');
  const title = titleWanted();
  // index.html may already have started the video (so a slow phone shows it at once): adopt it.
  const early = curtain?.querySelector('video.intro__video') ?? null;
  const p = feedbackPrefs();
  const level = p.music ? p.musicVolume : 0;
  // The next cold open starts the video before this module loads, at this volume (the setting itself lives in IndexedDB).
  try { localStorage.setItem('catos:intro-sound', String(Math.min(1, Math.max(0, level)))); } catch { /* no storage */ }
  const drop = () => { if (early) { early.pause(); early.removeAttribute('src'); early.load(); early.remove(); } };
  if (!root.hasAttribute('data-intro') || !curtain) { drop(); if (title) finished = showTitle(); return; }
  // data-reduced-motion is the resolved answer (prefs.js): a learner who asked for less motion gets none.
  if (root.hasAttribute('data-reduced-motion')) { drop(); root.removeAttribute('data-intro'); return; }

  let resolve;
  finished = new Promise((r) => { resolve = r; });
  let over = false;
  // Hidden from screen readers while the curtain is up (not `inert`: online-gate.js owns that on #shell).
  const behind = [...document.body.children].filter((el) => el !== curtain && !el.matches('script, noscript, template') && !el.hasAttribute('aria-hidden'));
  for (const el of behind) el.setAttribute('aria-hidden', 'true');
  hushWorld(true);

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
    curtain.classList.add('is-leaving');
    const fade = setInterval(() => { video.volume = Math.max(0, video.volume - video.volume * 0.35 - 0.001); }, 40);
    setTimeout(() => {
      clearInterval(fade);
      video.pause();
      video.removeAttribute('src');
      video.load();
      curtain.replaceChildren();
      curtain.classList.remove('is-leaving');
      root.removeAttribute('data-intro');
      for (const el of behind) el.removeAttribute('aria-hidden');
      hushWorld(false);
      // The title card follows the video; the village waits for both.
      if (title) showTitle().then(resolve); else resolve();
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
