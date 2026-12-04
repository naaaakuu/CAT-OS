/**
 * audio.js — the village's sound: its theme song, its ambience, its little
 * event sounds and the friends' voices, all synthesized live with the Web
 * Audio API (no files, no CDN, offline).
 *
 * THE THEME. One sixteen-bar tune in C major at a bouncy shuffle, written
 * out note by note so it can be hummed: the hook is mi-sol-la, sol-la-do
 * (the Valley Phrase), answered by a tumble back down; the middle climbs a
 * four-step sequence to a high E and lands home. It loops for as long as
 * the app is open, with a different arrangement on each pass (bells and
 * twinkles on the second, a breakdown on the third) so it never wears.
 *
 *   LEAD     the melody, in each friend's own instrument: marimba in the
 *            village, flute in Chai's library, kalimba in Matcha's garden,
 *            clarinet at Mochi's, pizzicato in Ginger's workshop, bells at
 *            Mallow's observatory, a twangy banjo at Toffee's fire.
 *   BAND     a bouncing bass, chord stabs on the off-beats, a soft kick, a
 *            woodblock and a shaker.
 *   FOCUS    while a question is on screen: the same song with no melody
 *            and no drums, so it keeps you company without talking over you.
 *   NIGHT    slower, music box, no drums.
 *
 * The reward sounds quote the hook, so a star, a heart and a new level all
 * sound like the village. Music and sound are on, at full volume, until
 * the learner turns them off. Nothing sounds before the first gesture
 * (the browser's rule); this module wakes the context itself on every touch,
 * key and return to the page (see wake()), so sound always comes back.
 */

import { feedbackPrefs, setFeedbackPref, onFeedbackChange } from '../core/engagement/feedback.js';
import { requestAudioContext } from '../core/engagement/audio.js';

const SEMI = { do: 0, re: 2, mi: 4, sol: 7, la: 9 };

export const VALLEY_PHRASE = Object.freeze([['mi', 1], ['sol', 1], ['la', 1], ['sol', 1], ['la', 1], ['do', 2]]);

export function pitch(tonic, degree, octave = 0) { return tonic * 2 ** ((SEMI[degree] + octave * 12) / 12); }
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

const state = {
  ctx: null, master: null, noise: null,
  music: { on: true, playing: false, region: 'world', hour: 'morning', warmth: 0, gain: null, timer: 0, slot: 0, next: 0 },
  amb: { nodes: [], gain: null, region: null, timers: [], key: null, want: null },
  storage: null,
};

/* ------------------------------------------------------------------ */
/* Graph                                                               */
/* ------------------------------------------------------------------ */

/** Event sounds follow the sound-effects preference. */
function gain() { const p = feedbackPrefs(); return p.sfx ? p.sfxVolume : 0; }
/** The music and the ambience follow the music preference and its volume. */
function musicGain() { const p = feedbackPrefs(); return p.music ? p.musicVolume : 0; }

function ensure() {
  if (state.ctx) return true;
  // The shared context (core/engagement/audio.js requestAudioContext), made in an idle moment once the village is on
  // screen: making one froze the page for over a second on a Galaxy A23. Until then the song waits.
  const ctx = requestAudioContext(() => wake());
  if (!ctx) return false;
  const master = ctx.createGain(); master.gain.value = 1;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.006; comp.release.value = 0.22;
  const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 7600; warm.Q.value = 0.4;
  master.connect(comp).connect(warm).connect(ctx.destination);
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < d.length; i += 1) { // pink-ish noise: softer than white
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
  }
  ctx.onstatechange = () => { if (live()) onLive(); };
  state.ctx = ctx; state.master = master; state.noise = buf;
  return true;
}

/**
 * The browser may start the context late or refuse it (a touch pointerdown is
 * not a gesture, a swipe never is, a backgrounded tab suspends it), so nothing
 * here trusts one unlock. wake() asks again on every gesture and every return
 * to the page; once the context is really running, onLive() starts the music
 * (if it is on) and the last ambience asked for. Sounds that find it still
 * asleep are skipped, never queued to burst out late.
 */
const live = () => state.ctx?.state === 'running';
function wake() {
  try {
    if (!ensure()) return;
    if (live()) { onLive(); return; }
    Promise.resolve(state.ctx.resume()).then(() => { if (live()) onLive(); }, () => { /* refused: the next gesture asks again */ });
  } catch { /* audio is a bonus */ }
}
const ready = () => { if (!live()) wake(); return live(); };
function onLive() {
  const m = state.music, w = state.amb.want;
  if (m.on && !m.playing) startMusic(m.region, { hour: m.hour, warmth: m.warmth });
  if (w) startAmbience(w.region, w);
}
function arm() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  for (const t of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(t, wake, { capture: true, passive: true });
  const back = () => { if (state.ctx && document.visibilityState !== 'hidden') wake(); };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('pageshow', back);
  window.addEventListener('focus', back);
}
arm();

export function unlock() { wake(); }

/** The opening video (shell/intro.js) has the air to itself: the song and the birds wait, then come in. */
let hushed = false;
export function hushWorld(on) { hushed = !!on; if (!hushed) wake(); }

/** A reading passage has the air to itself: no song, no birds, no wind, until the learner leaves it (app.js). */
let quiet = false;
export function quietWorld(on) {
  if (quiet === !!on) return;
  quiet = !!on;
  if (quiet) { stopMusic(0.4); stopAmbience(0.4); } else wake();
}

/**
 * The duel and a letter being opened have their own sound. The village song
 * waits until they let go, however many taps wake the audio in between: before
 * this, every answer in a duel restarted the song on top of the duel's own.
 */
let held = false, holdTimer = 0;
export function holdMusic(on, { resumeIn = 0 } = {}) {
  clearTimeout(holdTimer);
  if (on) { held = true; stopMusic(0.3); return; }
  if (!held) return;
  const release = () => { held = false; wake(); };
  if (resumeIn > 0) holdTimer = setTimeout(release, resumeIn * 1000); else release();
}

export async function initWorldAudio(storage) {
  state.storage = storage;
  state.music.on = feedbackPrefs().music;
  // The settings screen changes the preference; the music retunes live.
  onFeedbackChange((p) => {
    state.music.on = p.music;
    if (!p.music) { stopMusic(); stopAmbience(); return; }
    if (state.music.playing) { try { state.music.gain?.gain.setTargetAtTime(Math.max(0.0001, musicGain() * MUSIC_LEVEL), state.ctx.currentTime, 0.05); state.amb.gain?.gain.setTargetAtTime(Math.max(0.0001, musicGain()), state.ctx.currentTime, 0.05); } catch { /* fine */ } }
    else wake(); // music back on: starts now if the context runs, else the moment it does
  });
}

export function musicEnabled() { return feedbackPrefs().music; }
export async function setMusicEnabled(on) {
  state.music.on = !!on;
  try { if (state.storage) await setFeedbackPref(state.storage, 'music', !!on); } catch { /* non-fatal */ }
  if (!on) { stopMusic(); stopAmbience(); } else wake();
}

/* ------------------------------------------------------------------ */
/* Voices                                                              */
/* ------------------------------------------------------------------ */

function tone(t, { freq, type = 'sine', peak = 0.05, a = 0.01, hold = 0, d = 0.25, pan = 0, dest = state.master, detune = 0, glide = 0 }) {
  const c = state.ctx;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (detune) o.detune.value = detune;
  if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * glide), t + a + hold + d);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), t + a);
  const rel = t + a + hold;
  if (hold) g.gain.setValueAtTime(peak, rel);
  g.gain.exponentialRampToValueAtTime(0.0001, rel + d);
  o.connect(g);
  if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(dest); } else g.connect(dest);
  o.start(t); o.stop(rel + d + 0.05);
}

/** A plucked, kalimba-like note: a sine with a bright triangle transient. */
function pluck(t, freq, peak = 0.06, pan = 0, dest = state.master) {
  tone(t, { freq, type: 'sine', peak, a: 0.004, d: 0.9, pan, dest });
  tone(t, { freq: freq * 2, type: 'triangle', peak: peak * 0.22, a: 0.002, d: 0.16, pan, dest });
  tone(t, { freq: freq * 3.01, type: 'sine', peak: peak * 0.08, a: 0.002, d: 0.4, pan, dest });
}

/** A soft bell for stars and quests. */
function bell(t, freq, peak = 0.06, pan = 0, dest = state.master) {
  tone(t, { freq, type: 'sine', peak, a: 0.006, d: 1.4, pan, dest });
  tone(t, { freq: freq * 2.76, type: 'sine', peak: peak * 0.18, a: 0.004, d: 0.7, pan, dest });
  tone(t, { freq: freq * 5.4, type: 'sine', peak: peak * 0.06, a: 0.002, d: 0.3, pan, dest });
}

function noiseBurst(t, { peak = 0.03, a = 0.01, d = 0.3, filter = 'bandpass', freq = 1200, q = 1, dest = state.master }) {
  const c = state.ctx;
  const src = c.createBufferSource(); src.buffer = state.noise; src.loop = true;
  const f = c.createBiquadFilter(); f.type = filter; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  src.connect(f).connect(g).connect(dest); src.start(t); src.stop(t + a + d + 0.05);
}

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */

const C5 = 523.25;
const EVENTS = {
  tap:      (t, v) => { tone(t, { freq: 660, type: 'triangle', peak: 0.05 * v, a: 0.002, d: 0.07 }); noiseBurst(t, { peak: 0.025 * v, d: 0.05, freq: 2400 }); },
  open:     (t, v) => { noiseBurst(t, { peak: 0.05 * v, a: 0.05, d: 0.3, filter: 'lowpass', freq: 1800 }); pluck(t + 0.02, pitch(C5, 'mi'), 0.1 * v); pluck(t + 0.11, pitch(C5, 'la'), 0.09 * v, 0.2); },
  close:    (t, v) => { noiseBurst(t, { peak: 0.04 * v, a: 0.02, d: 0.22, filter: 'lowpass', freq: 1200 }); pluck(t, pitch(C5, 'la'), 0.07 * v); pluck(t + 0.09, pitch(C5, 'mi'), 0.06 * v, -0.2); },
  hover:    (t, v) => { tone(t, { freq: 880, type: 'sine', peak: 0.02 * v, a: 0.004, d: 0.08 }); },
  place:    (t, v) => { pluck(t, pitch(C5, 'sol'), 0.1 * v); pluck(t + 0.09, pitch(C5, 'la'), 0.09 * v, 0.15); pluck(t + 0.18, pitch(C5 * 2, 'do'), 0.08 * v, -0.15); },
  correct:  (t, v) => { pluck(t, pitch(784, 'do'), 0.1 * v); pluck(t + 0.08, pitch(784, 'mi'), 0.1 * v, 0.2); },
  wrong:    (t, v) => { tone(t, { freq: 330, type: 'triangle', peak: 0.06 * v, a: 0.01, d: 0.2 }); tone(t + 0.09, { freq: 262, type: 'triangle', peak: 0.06 * v, a: 0.01, d: 0.26 }); },
  star1:    (t, v) => { bell(t, pitch(C5, 'mi'), 0.13 * v, -0.2); },
  star2:    (t, v) => { bell(t, pitch(C5, 'sol'), 0.13 * v, 0); },
  star3:    (t, v) => { bell(t, pitch(C5, 'la'), 0.13 * v, 0.2); bell(t + 0.12, pitch(C5 * 2, 'do'), 0.11 * v, 0.3); },
  nostar:   (t, v) => { tone(t, { freq: 262, type: 'sine', peak: 0.07 * v, a: 0.02, d: 0.6 }); },
  ink:      (t, v) => { tone(t, { freq: 1760, type: 'sine', peak: 0.06 * v, a: 0.002, d: 0.12 }); tone(t + 0.04, { freq: 2349, type: 'sine', peak: 0.04 * v, a: 0.002, d: 0.14 }); },
  coin:     (t, v) => { tone(t, { freq: 1568, type: 'square', peak: 0.025 * v, a: 0.002, d: 0.07 }); tone(t + 0.06, { freq: 2093, type: 'square', peak: 0.025 * v, a: 0.002, d: 0.16 }); },
  heart:    (t, v) => { [['mi', 0], ['la', 0], ['do', 1]].forEach(([d, o], i) => bell(t + i * 0.1, pitch(C5, d, o), 0.1 * v, (i - 1) * 0.3)); },
  quest:    (t, v) => { bell(t, pitch(784, 'do'), 0.1 * v); bell(t + 0.14, pitch(784, 're'), 0.1 * v); bell(t + 0.28, pitch(784, 'mi'), 0.12 * v); },
  grow:     (t, v) => { [['sol', 1], ['la', 1], ['do', 2]].forEach(([d, o], i) => pluck(t + i * 0.16, pitch(130.81, d, o), 0.12 * v, (i - 1) * 0.25)); tone(t + 0.5, { freq: pitch(130.81, 'do', 1), type: 'sine', peak: 0.08 * v, a: 0.2, hold: 0.4, d: 1.2 }); },
  build:    (t, v) => { noiseBurst(t, { peak: 0.09 * v, a: 0.005, d: 0.2, filter: 'lowpass', freq: 400 }); tone(t, { freq: 98, type: 'sine', peak: 0.1 * v, a: 0.005, d: 0.3 }); ['do', 'mi', 'sol', 'la'].forEach((d, i) => bell(t + 0.25 + i * 0.1, pitch(261.63, d), 0.09 * v, (i - 1.5) * 0.2)); },
  tick:     (t, v) => { tone(t, { freq: 1200, type: 'sine', peak: 0.025 * v, a: 0.002, d: 0.04 }); },
  hurry:    (t, v) => { tone(t, { freq: 880, type: 'triangle', peak: 0.04 * v, a: 0.002, d: 0.08 }); tone(t + 0.12, { freq: 880, type: 'triangle', peak: 0.04 * v, a: 0.002, d: 0.08 }); },
  arrival:  (t, v) => { VALLEY_PHRASE.slice(0, 3).forEach(([d, o], i) => pluck(t + i * 0.2, pitch(261.63, d, o), 0.11 * v, (i - 1) * 0.3)); },
  /* The hook itself: a star earned, a treasure made, a friend helped. */
  unlock:   (t, v) => { VALLEY_PHRASE.forEach(([d, o], i) => bell(t + i * 0.15, pitch(261.63, d, o), 0.11 * v, (i % 2 ? 1 : -1) * 0.2)); },
  /* A new village level: the hook, then a chord that blooms. */
  levelup:  (t, v) => {
    VALLEY_PHRASE.forEach(([d, o], i) => bell(t + i * 0.13, pitch(523.25, d, o - 1), 0.11 * v, (i % 2 ? 1 : -1) * 0.25));
    [261.63, 329.63, 392, 523.25].forEach((f, i) => tone(t + 0.85, { freq: f, type: 'triangle', peak: 0.05 * v, a: 0.02, hold: 0.5, d: 1.1, pan: (i - 1.5) * 0.3 }));
    noiseBurst(t + 0.85, { peak: 0.04 * v, a: 0.01, d: 0.6, filter: 'highpass', freq: 5000 });
  },
  /* The day's gift opening: a shake, a pop, a sparkle shower. */
  chest:    (t, v) => {
    for (let i = 0; i < 3; i += 1) noiseBurst(t + i * 0.09, { peak: 0.05 * v, a: 0.004, d: 0.05, filter: 'bandpass', freq: 900 + i * 300, q: 3 });
    tone(t + 0.32, { freq: 180, type: 'sine', peak: 0.12 * v, a: 0.003, d: 0.15, glide: 2.2 });
    [784, 988, 1175, 1568, 1319, 1760].forEach((f, i) => tone(t + 0.4 + i * 0.06, { freq: f, type: 'sine', peak: 0.06 * v, a: 0.003, d: 0.3, pan: Math.sin(i) * 0.5 }));
  },
  /* A finished set: the friends come running, a bouncy run up and three pops of confetti. */
  party:    (t, v) => {
    [['do', 0], ['mi', 0], ['sol', 0], ['do', 1], ['mi', 1], ['sol', 1]].forEach(([d, o], i) => pluck(t + i * 0.075, pitch(C5, d, o - 1), 0.1 * v, (i % 2 ? 1 : -1) * 0.3));
    for (const at of [1.5, 2.7, 4.2]) { noiseBurst(t + at, { peak: 0.06 * v, a: 0.004, d: 0.09, filter: 'bandpass', freq: 1400, q: 1.2 }); bell(t + at + 0.04, pitch(C5, 'sol', 1), 0.06 * v, Math.sin(at) * 0.5); }
  },
  page:     (t, v) => { noiseBurst(t, { peak: 0.05 * v, a: 0.01, d: 0.16, filter: 'highpass', freq: 1500 }); },
  /* Chai's wings in the library: four soft beats. */
  flap:     (t, v) => { for (let i = 0; i < 4; i += 1) noiseBurst(t + i * 0.11, { peak: 0.045 * v * (1 - i * 0.15), a: 0.02, d: 0.09, filter: 'bandpass', freq: 520 + i * 40, q: 0.8 }); },
  /* A book wiped clean: three brushes of a cloth, then a little shimmer. */
  dust:     (t, v) => {
    for (let i = 0; i < 3; i += 1) noiseBurst(t + i * 0.22, { peak: 0.05 * v, a: 0.05, d: 0.18, filter: 'highpass', freq: 2200 + i * 500 });
    [['mi', 1], ['sol', 1], ['do', 2]].forEach(([d, o], i) => tone(t + 0.75 + i * 0.07, { freq: pitch(C5, d, o - 1), type: 'sine', peak: 0.035 * v, a: 0.004, d: 0.4 }));
  },
  swoosh:   (t, v) => { noiseBurst(t, { peak: 0.06 * v, a: 0.04, d: 0.26, filter: 'bandpass', freq: 900, q: 0.7 }); },
  /* The tug of war. A yank climbs the pentatonic with the streak, so a run of right answers plays a tune. */
  yank:     (t, v, p = 0) => { const steps = [0, 2, 4, 7, 9, 12, 14]; const f = 440 * 2 ** (steps[Math.min(6, Math.max(0, p))] / 12); tone(t, { freq: 90, type: 'sine', peak: 0.2 * v, a: 0.002, d: 0.12, glide: 0.55 }); noiseBurst(t, { peak: 0.08 * v, a: 0.002, d: 0.06, filter: 'lowpass', freq: 900 }); pluck(t + 0.01, f, 0.13 * v, -0.15); pluck(t + 0.07, f * 1.5, 0.08 * v, 0.15); },
  bigyank:  (t, v) => { tone(t, { freq: 70, type: 'sine', peak: 0.28 * v, a: 0.002, d: 0.28, glide: 0.5 }); noiseBurst(t, { peak: 0.14 * v, a: 0.003, d: 0.2, filter: 'lowpass', freq: 700 }); ['do', 'sol', 'do'].forEach((d, i) => bell(t + 0.05 + i * 0.06, pitch(C5, d, i === 2 ? 1 : 0), 0.1 * v)); },
  heave:    (t, v) => { tone(t, { freq: 150, type: 'sawtooth', peak: 0.05 * v, a: 0.02, d: 0.26, glide: 0.5 }); tone(t, { freq: 75, type: 'sine', peak: 0.2 * v, a: 0.01, d: 0.28, glide: 0.7 }); noiseBurst(t, { peak: 0.05 * v, a: 0.01, d: 0.18, filter: 'lowpass', freq: 500 }); },
  combo:    (t, v, p = 3) => { const n = Math.min(6, 3 + Math.floor(p / 3)); for (let i = 0; i < n; i += 1) bell(t + i * 0.055, 523.25 * 2 ** ([0, 4, 7, 12, 16, 19][i] / 12), 0.09 * v, (i - n / 2) * 0.12); },
  splash:   (t, v) => { noiseBurst(t, { peak: 0.22 * v, a: 0.006, d: 0.5, filter: 'bandpass', freq: 700, q: 0.6 }); noiseBurst(t + 0.05, { peak: 0.12 * v, a: 0.02, d: 0.7, filter: 'highpass', freq: 2600 }); for (let i = 0; i < 7; i += 1) tone(t + 0.16 + i * 0.07 + Math.random() * 0.04, { freq: 320 + Math.random() * 500, type: 'sine', peak: 0.06 * v, a: 0.004, d: 0.1, glide: 1.9 }); },
  vs:       (t, v) => { tone(t, { freq: 110, type: 'sawtooth', peak: 0.06 * v, a: 0.004, d: 0.4 }); tone(t, { freq: 165, type: 'square', peak: 0.03 * v, a: 0.004, d: 0.32 }); tone(t, { freq: 62, type: 'sine', peak: 0.26 * v, a: 0.003, d: 0.42, glide: 0.6 }); noiseBurst(t, { peak: 0.1 * v, a: 0.004, d: 0.5, filter: 'highpass', freq: 3000 }); },
  rip:      (t, v) => { for (let i = 0; i < 8; i += 1) noiseBurst(t + i * 0.022, { peak: (0.12 - i * 0.008) * v, a: 0.002, d: 0.03, filter: 'highpass', freq: 3200 + i * 280 }); },
  cardflip: (t, v) => { noiseBurst(t, { peak: 0.08 * v, a: 0.01, d: 0.12, filter: 'bandpass', freq: 1500, q: 0.7 }); tone(t + 0.08, { freq: 300, type: 'sine', peak: 0.1 * v, a: 0.004, d: 0.1, glide: 1.5 }); },
  reveal:   (t, v, p = 0) => { const scale = [[0, 7], [0, 7, 12], [0, 4, 7, 12, 16], [0, 4, 7, 12, 16, 19, 24]][Math.min(3, p)]; scale.forEach((s, i) => bell(t + i * (p >= 2 ? 0.08 : 0.1), 523.25 * 2 ** (s / 12), (0.1 + p * 0.02) * v, (i - scale.length / 2) * 0.14)); if (p >= 3) tone(t + 0.1, { freq: 130.81, type: 'sine', peak: 0.16 * v, a: 0.1, hold: 0.6, d: 1.4 }); },
  fanfare:  (t, v) => { VALLEY_PHRASE.forEach(([d, o], i) => { const f = pitch(261.63, d, o); pluck(t + i * 0.12, f, 0.16 * v, (i - 2.5) * 0.14); tone(t + i * 0.12, { freq: f / 2, type: 'triangle', peak: 0.1 * v, a: 0.004, d: 0.2 }); }); bell(t + 0.74, pitch(C5, 'do', 1), 0.16 * v); bell(t + 0.74, pitch(C5, 'sol'), 0.12 * v); },
  defeat:   (t, v) => { [0, -3, -5, -7].forEach((s, i) => tone(t + i * 0.17, { freq: 293.66 * 2 ** (s / 12), type: 'triangle', peak: 0.12 * v, a: 0.006, d: 0.34 })); tone(t + 0.68, { freq: 98, type: 'sine', peak: 0.18 * v, a: 0.02, d: 0.8 }); },
  bite:     (t, v) => { noiseBurst(t, { peak: 0.09 * v, a: 0.002, d: 0.04, filter: 'lowpass', freq: 1500 }); tone(t, { freq: 240, type: 'square', peak: 0.03 * v, a: 0.001, d: 0.05, glide: 0.7 }); },
};

export const WORLD_SOUND_NAMES = Object.freeze(Object.keys(EVENTS));

/* One thing speaks at a time. A big sound (seconds it needs the air for, below)
   waits for the big sound before it, the music steps back under it, and small
   sounds that land inside it are played softly. The same sound asked for twice
   in one breath is played once. */
const BIG = Object.freeze({ vs: 0.5, bigyank: 0.5, splash: 0.7, fanfare: 0.95, defeat: 0.95, levelup: 1.4, combo: 0.32, reveal: 0.55, unlock: 0.95, party: 0.6, chest: 0.8, grow: 0.9, build: 0.8, rip: 0.22, star3: 0.3 });
const lastPlayed = new Map();
let bigUntil = 0;

function duck(t, len) {
  const buses = [[state.music.playing ? state.music.gain : null, musicGain() * MUSIC_LEVEL], [duel?.bus ?? null, duelLevel()]];
  for (const [bus, base] of buses) {
    if (!bus || base <= 0.0002) continue;
    try { bus.gain.cancelScheduledValues(t); bus.gain.setTargetAtTime(Math.max(0.0001, base * 0.38), t, 0.03); bus.gain.setTargetAtTime(Math.max(0.0001, base), t + len, 0.14); } catch { /* the sound still plays */ }
  }
}

export function play(name, { delay = 0, pitch = 0 } = {}) {
  try {
    const v = gain();
    if (v <= 0 || document.visibilityState === 'hidden' || !ready()) return;
    const fn = EVENTS[name];
    if (!fn) return;
    const now = state.ctx.currentTime;
    let t = now + delay, level = 1;
    if (Math.abs(t - (lastPlayed.get(name) ?? -9)) < 0.07) return;
    const len = BIG[name];
    if (len) {
      if (t < bigUntil) { if (bigUntil - t > 1.5) return; t = bigUntil + 0.04; }
      bigUntil = t + len;
      duck(t, len);
    } else if (t < bigUntil) level = 0.4;
    lastPlayed.set(name, t);
    fn(t, v * level, pitch);
  } catch { /* never a blocker */ }
}

/* ------------------------------------------------------------------ */
/* The friends' voices: a babble of little blips, one pitch per friend */
/* ------------------------------------------------------------------ */

const VOICE = {
  toffee: { base: 640, type: 'square', step: 0.058, lp: 2600, peak: 0.028 },
  chai: { base: 390, type: 'sine', step: 0.074, lp: 1800, peak: 0.07, glide: 0.86 },
  matcha: { base: 720, type: 'triangle', step: 0.06, lp: 3200, peak: 0.06 },
  mochi: { base: 250, type: 'triangle', step: 0.085, lp: 1400, peak: 0.08 },
  ginger: { base: 560, type: 'triangle', step: 0.05, lp: 3000, peak: 0.06 },
  mallow: { base: 520, type: 'sine', step: 0.07, lp: 2400, peak: 0.065, glide: 1.12 },
  sesame: { base: 980, type: 'triangle', step: 0.045, lp: 4200, peak: 0.05, glide: 1.18 },
  biscuit: { base: 470, type: 'triangle', step: 0.07, lp: 2100, peak: 0.06, glide: 0.92 },
};
const VOICE_STEPS = [0, 2, 4, 7, 9, 12];
let voiceUntil = 0;

/** A friend says something: a short babble whose length follows the line. */
export function voice(petId, text = '', { soft = false } = {}) {
  try {
    const v = gain() * (soft ? 0.45 : 1);
    const V = VOICE[petId];
    if (!V || v <= 0 || document.visibilityState === 'hidden' || !ready()) return;
    const c = state.ctx;
    const t0 = Math.max(c.currentTime + 0.01, soft ? voiceUntil : c.currentTime + 0.01);
    const letters = String(text).replace(/[^a-z]/gi, '').length;
    const n = Math.max(2, Math.min(soft ? 5 : 12, Math.ceil(letters / 3)));
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = V.lp; lp.connect(state.master);
    for (let i = 0; i < n; i += 1) {
      const t = t0 + i * V.step;
      const up = i === n - 1 && /\?$/.test(text.trim()) ? 1.25 : 1;
      const f = V.base * 2 ** (VOICE_STEPS[(i * 7 + letters) % VOICE_STEPS.length] / 24) * up;
      tone(t, { freq: f, type: V.type, peak: V.peak * v, a: 0.006, d: V.step * 0.85, dest: lp, glide: V.glide ?? 0 });
    }
    voiceUntil = t0 + n * V.step;
    setTimeout(() => { try { lp.disconnect(); } catch { /* gone */ } }, (voiceUntil - c.currentTime + 0.4) * 1000);
  } catch { /* a voice is a bonus */ }
}

const VOICE_WHO = { f: /female|zira|aria|jenny|samantha|susan|hazel|karen|victoria/i, m: /(^|[^a-z])male|david|mark|daniel|george|alex/i };

/* A tap on a friend: its own little call, built from tones (no speech engine). */
const CALLS = {
  toffee: (t, v, lp) => { for (let i = 0; i < 5; i += 1) { noiseBurst(t + i * 0.045, { peak: 0.05 * v, a: 0.003, d: 0.03, filter: 'bandpass', freq: 3200 + i * 350, q: 4 }); } tone(t + 0.24, { freq: 880, type: 'square', peak: 0.02 * v, a: 0.004, d: 0.1, dest: lp }); },
  chai: (t, v) => { tone(t, { freq: 420, type: 'sine', peak: 0.1 * v, a: 0.06, hold: 0.1, d: 0.2, glide: 0.82 }); tone(t + 0.5, { freq: 400, type: 'sine', peak: 0.1 * v, a: 0.06, hold: 0.14, d: 0.3, glide: 0.8 }); },
  matcha: (t, v, lp) => { [0, 4, 7, 12].forEach((s, i) => tone(t + i * 0.06, { freq: 880 * 2 ** (s / 12), type: 'triangle', peak: 0.07 * v, a: 0.004, d: 0.1, dest: lp })); },
  ginger: (t, v, lp) => { tone(t, { freq: 520, type: 'triangle', peak: 0.09 * v, a: 0.005, d: 0.09, glide: 1.7, dest: lp }); tone(t + 0.12, { freq: 760, type: 'triangle', peak: 0.08 * v, a: 0.005, d: 0.12, glide: 0.7, dest: lp }); },
  mallow: (t, v) => { [0, 7].forEach((s, i) => pluck(t + i * 0.22, 523.25 * 2 ** (s / 12), 0.07 * v, (i - 0.5) * 0.3)); },
  // Two quick squeaks, the second higher: a mouse saying hello.
  sesame: (t, v, lp) => { tone(t, { freq: 1500, type: 'sine', peak: 0.075 * v, a: 0.004, hold: 0.03, d: 0.07, glide: 1.35, dest: lp }); tone(t + 0.13, { freq: 1750, type: 'sine', peak: 0.07 * v, a: 0.004, hold: 0.04, d: 0.09, glide: 1.4, dest: lp }); },
  // A rising trill, then a soft falling "ow": a cat saying mrrp.
  biscuit: (t, v, lp) => { tone(t, { freq: 430, type: 'triangle', peak: 0.08 * v, a: 0.012, hold: 0.05, d: 0.1, glide: 1.45, dest: lp }); tone(t + 0.16, { freq: 640, type: 'sine', peak: 0.07 * v, a: 0.014, hold: 0.06, d: 0.2, glide: 0.72, dest: lp }); },
};

/** A friend's tap sound (SIGNATURE). Mochi says its name in the browser's deep voice; everyone else makes a tone. */
export function signature(petId, sig) {
  try {
    const v = gain();
    if (!sig?.say || v <= 0 || document.visibilityState === 'hidden') return;
    if (petId !== 'mochi') {
      if (!ready()) return;
      const c = state.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200; lp.connect(state.master);
      CALLS[petId]?.(c.currentTime + 0.01, v, lp);
      setTimeout(() => { try { lp.disconnect(); } catch { /* gone */ } }, 1500);
      return;
    }
    const ss = window.speechSynthesis;
    const en = ss?.getVoices?.().filter((x) => /^en/i.test(x.lang)) ?? [];
    if (!ss || !window.SpeechSynthesisUtterance || !en.length) { voice(petId, sig.say); return; }
    ss.cancel();
    const u = new SpeechSynthesisUtterance(sig.say);
    u.voice = en.find((x) => VOICE_WHO[sig.who]?.test(x.name)) ?? en[0];
    u.lang = u.voice.lang; u.pitch = sig.pitch; u.rate = sig.rate; u.volume = Math.min(1, sig.volume * v);
    u.onerror = (e) => { if (!/interrupted|canceled/.test(e.error)) voice(petId, sig.say); };
    ss.speak(u);
  } catch { /* a voice is a bonus */ }
}

/* ------------------------------------------------------------------ */
/* The theme                                                           */
/* ------------------------------------------------------------------ */

const MUSIC_LEVEL = 0.95;
/* C major. Notes are MIDI numbers; a bar is eight shuffled eighths. */
const CHORDS = [
  [48, [60, 64, 67]], [45, [57, 60, 64]], [41, [57, 60, 65]], [43, [55, 59, 62]],
  [48, [60, 64, 67]], [45, [57, 60, 64]], [41, [57, 60, 65], 43, [55, 59, 62]], [48, [60, 64, 67]],
  [41, [57, 60, 65]], [43, [55, 59, 62]], [40, [55, 59, 64]], [45, [57, 60, 64]],
  [41, [57, 60, 65]], [48, [60, 64, 67]], [38, [57, 62, 65], 43, [55, 59, 62]], [48, [60, 64, 67]],
];
/* [bar, slot, note, length in eighths]. The hook is bars 0-1 and 4-5. */
const MELODY = [
  [0, 0, 76, 1], [0, 1, 79, 1], [0, 2, 81, 3], [0, 5, 79, 1], [0, 6, 81, 1], [0, 7, 84, 3],
  [1, 2, 81, 1], [1, 3, 79, 1], [1, 4, 76, 4],
  [2, 0, 81, 1], [2, 1, 81, 1], [2, 2, 79, 1], [2, 3, 76, 1], [2, 4, 74, 2], [2, 6, 72, 1], [2, 7, 74, 1],
  [3, 0, 74, 4], [3, 6, 72, 1], [3, 7, 74, 1],
  [4, 0, 76, 1], [4, 1, 79, 1], [4, 2, 81, 3], [4, 5, 79, 1], [4, 6, 81, 1], [4, 7, 84, 3],
  [5, 2, 86, 1], [5, 3, 84, 1], [5, 4, 81, 2], [5, 6, 79, 1], [5, 7, 81, 1],
  [6, 0, 84, 2], [6, 2, 81, 1], [6, 3, 79, 1], [6, 4, 74, 2], [6, 6, 76, 1], [6, 7, 79, 1],
  [7, 0, 72, 6],
  [8, 0, 81, 1], [8, 1, 84, 1], [8, 2, 81, 1], [8, 3, 79, 1], [8, 4, 81, 4],
  [9, 0, 79, 1], [9, 1, 81, 1], [9, 2, 79, 1], [9, 3, 76, 1], [9, 4, 74, 4],
  [10, 0, 76, 1], [10, 1, 79, 1], [10, 2, 76, 1], [10, 3, 74, 1], [10, 4, 76, 4],
  [11, 0, 72, 1], [11, 1, 74, 1], [11, 2, 76, 1], [11, 3, 79, 1], [11, 4, 81, 4],
  [12, 0, 81, 1], [12, 1, 84, 1], [12, 2, 81, 1], [12, 3, 79, 1], [12, 4, 81, 2], [12, 6, 84, 1], [12, 7, 86, 1],
  [13, 0, 88, 3], [13, 3, 86, 1], [13, 4, 84, 2], [13, 6, 81, 2],
  [14, 0, 86, 2], [14, 2, 84, 1], [14, 3, 81, 1], [14, 4, 79, 2], [14, 6, 74, 1], [14, 7, 76, 1],
  [15, 0, 72, 6],
];
const AT = new Map();
for (const [bar, slot, note, len] of MELODY) { const k = bar * 8 + slot; if (!AT.has(k)) AT.set(k, []); AT.get(k).push([note, len]); }
/* A sparkle answering the melody on the second pass: chord tones up high. */
const TWINKLE = [3, 7];

/** Which friend's instrument plays the tune in each place. */
const LEAD_OF = {
  world: 'marimba', 'reading-room': 'flute', meadow: 'kalimba', pond: 'kalimba', thicket: 'kalimba', rootwood: 'kalimba', terraces: 'kalimba',
  table: 'clarinet', loom: 'pizzicato', bench: 'bells', wilds: 'banjo', hearth: 'banjo', placement: 'pizzicato', completion: 'clarinet',
};

function lead(kind, t, f, dur, v, dest) {
  switch (kind) {
    case 'flute': {
      const c = state.ctx, o = c.createOscillator(), g = c.createGain(), vib = c.createOscillator(), vg = c.createGain();
      o.type = 'sine'; o.frequency.value = f; vib.frequency.value = 5.2; vg.gain.value = f * 0.006; vib.connect(vg).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1 * v, t + 0.05); g.gain.setValueAtTime(0.1 * v, t + Math.max(0.06, dur * 0.7)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
      o.connect(g).connect(dest); o.start(t); vib.start(t); o.stop(t + dur + 0.2); vib.stop(t + dur + 0.2);
      tone(t, { freq: f * 2, type: 'sine', peak: 0.012 * v, a: 0.05, hold: dur * 0.5, d: 0.15, dest });
      break;
    }
    case 'kalimba': pluck(t, f, 0.12 * v, 0, dest); break;
    case 'clarinet': {
      const c = state.ctx, o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
      o.type = 'square'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = Math.min(2400, f * 3); lp.Q.value = 0.7;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 * v, t + 0.03); g.gain.setValueAtTime(0.05 * v, t + Math.max(0.04, dur * 0.75)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
      o.connect(lp).connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.15);
      break;
    }
    case 'pizzicato': tone(t, { freq: f, type: 'triangle', peak: 0.16 * v, a: 0.003, d: 0.2, dest }); tone(t, { freq: f * 2, type: 'sine', peak: 0.03 * v, a: 0.002, d: 0.08, dest }); break;
    case 'bells': bell(t, f, 0.1 * v, 0, dest); break;
    case 'musicbox': tone(t, { freq: f * 2, type: 'sine', peak: 0.08 * v, a: 0.003, d: 0.9, dest }); tone(t, { freq: f * 4, type: 'sine', peak: 0.015 * v, a: 0.002, d: 0.3, dest }); break;
    case 'banjo': {
      const c = state.ctx, o = c.createOscillator(), bp = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.01, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
      bp.type = 'bandpass'; bp.frequency.value = Math.min(3200, f * 2.5); bp.Q.value = 1.6;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14 * v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(bp).connect(g).connect(dest); o.start(t); o.stop(t + 0.36);
      break;
    }
    default: // marimba
      tone(t, { freq: f, type: 'sine', peak: 0.14 * v, a: 0.003, d: 0.42, dest });
      tone(t, { freq: f * 3.98, type: 'sine', peak: 0.02 * v, a: 0.002, d: 0.08, dest });
      tone(t, { freq: f * 2, type: 'triangle', peak: 0.02 * v, a: 0.002, d: 0.12, dest });
  }
}

const isNight = (h) => h === 'night' || h === 'dusk';
const bpmFor = (scene) => (isNight(scene.hour) ? 88 : scene.region === 'focus' ? 100 : 112);

/** Schedule every note of one eighth-note slot at time t. */
function playSlot(slot, t, eighth, dest) {
  const m = state.music;
  const bar = Math.floor(slot / 8) % 16, s = slot % 8, pass = Math.floor(slot / 128);
  const night = isNight(m.hour), focus = m.region === 'focus';
  const breakdown = pass % 3 === 2 && bar < 8;
  const [root, chord, root2, chord2] = CHORDS[bar];
  const r = s < 4 || root2 === undefined ? root : root2;
  const ch = s < 4 || chord2 === undefined ? chord : chord2;

  /* bass: root on one, fifth on three, a bounce up the octave */
  if (s === 0 || s === 4) tone(t, { freq: hz(s === 0 ? r : r + 7), type: 'triangle', peak: focus ? 0.13 : 0.16, a: 0.006, d: eighth * 1.7, dest });
  if (s === 0 || s === 4) tone(t, { freq: hz(s === 0 ? r : r + 7), type: 'sine', peak: 0.1, a: 0.006, d: eighth * 1.9, dest });
  if (s === 6 && !night) tone(t, { freq: hz(r + 12), type: 'triangle', peak: 0.07, a: 0.004, d: eighth * 0.8, dest });

  /* chords: stabs on the off-beats by day, a soft held chord at night and in focus */
  if (night || focus) {
    if (s === 0 || (s === 4 && root2 !== undefined)) for (const n of ch) tone(t, { freq: hz(n), type: 'sine', peak: 0.028, a: 0.08, hold: eighth * 2.5, d: eighth * 2, dest });
  } else if (s === 2 || s === 6) {
    for (const [i, n] of ch.entries()) tone(t + i * 0.004, { freq: hz(n), type: 'triangle', peak: 0.03, a: 0.004, d: eighth * 0.9, dest, pan: (i - 1) * 0.25 });
  }

  /* drums: soft kick, woodblock, shaker (just the shaker at night and in focus) */
  if (!night && !focus) {
    if (s === 0 || s === 4) tone(t, { freq: 120, type: 'sine', peak: 0.2, a: 0.002, d: 0.16, dest, glide: 0.4 });
    if (s === 2 || s === 6) { noiseBurst(t, { peak: 0.06, a: 0.001, d: 0.05, filter: 'bandpass', freq: 1900, q: 4, dest }); tone(t, { freq: 820, type: 'sine', peak: 0.04, a: 0.001, d: 0.04, dest }); }
  }
  noiseBurst(t, { peak: s % 2 ? 0.03 : 0.016, a: 0.002, d: 0.04, filter: 'highpass', freq: 7000, dest });

  /* the tune */
  if (!focus && !breakdown) {
    const kind = night ? 'musicbox' : pass % 3 === 1 ? 'bells' : (LEAD_OF[m.region] ?? 'marimba');
    for (const [note, len] of AT.get(bar * 8 + s) ?? []) lead(kind, t, hz(note), len * eighth * 0.95, 1, dest);
    if (pass % 3 === 1 && !night && TWINKLE.includes(s)) bell(t, hz(ch[(bar + s) % 3] + 24), 0.025, s === 3 ? -0.4 : 0.4, dest);
  }
  if (breakdown && s === 0) for (const n of ch) tone(t, { freq: hz(n + 12), type: 'sine', peak: 0.02, a: 0.1, hold: eighth * 4, d: eighth * 3, dest });
}

/**
 * Start the music, or move it to another place. The song never restarts:
 * a new place changes the lead instrument (and the hour, the tempo) from
 * the next note on.
 * @param {string} region  a place slug, 'world', or 'focus' while a question is on screen
 */
export function startMusic(region = 'world', { hour = state.music.hour ?? 'morning', warmth = 0 } = {}) {
  const m = state.music;
  m.region = region; m.hour = hour; m.warmth = Math.max(0, Math.min(1, warmth));
  if (hushed || quiet || held || !m.on || musicGain() <= 0 || !ready() || m.playing) return; // not running yet: onLive() starts it
  const c = state.ctx;
  const bus = c.createGain();
  /* A short straight ramp: an exponential one from 0.0001 is inaudible for most of its length
     (measured: 0.9 s of silence after the first tap, the opening notes of the tune lost). */
  bus.gain.setValueAtTime(0.0001, c.currentTime);
  bus.gain.linearRampToValueAtTime(Math.max(0.0001, musicGain() * MUSIC_LEVEL), c.currentTime + 0.35);
  bus.connect(state.master);
  m.gain = bus; m.playing = true; m.slot = 0; m.next = c.currentTime + 0.15;
  const tick = () => {
    if (!m.playing) return;
    if (document.visibilityState === 'hidden') { m.next = c.currentTime + 0.2; return; }
    const eighth = 60 / bpmFor(m) / 2;
    if (m.next < c.currentTime - 0.3) m.next = c.currentTime + 0.05; // woke from a stall: do not rush to catch up
    while (m.next < c.currentTime + 0.14) {
      const swing = m.slot % 2 ? eighth * 0.16 : 0;
      try { playSlot(m.slot, m.next + swing, eighth, bus); } catch { /* one note is never worth a crash */ }
      m.slot += 1; m.next += eighth;
    }
  };
  m.timer = setInterval(tick, 30);
  tick();
}

export function stopMusic(fade = 0.6) {
  const m = state.music;
  if (!m.playing) return;
  clearInterval(m.timer);
  const c = state.ctx, bus = m.gain;
  try { bus.gain.cancelScheduledValues(c.currentTime); bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), c.currentTime); bus.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + fade); } catch { /* ignore */ }
  setTimeout(() => { try { bus.disconnect(); } catch { /* ignore */ } }, fade * 1000 + 80);
  m.playing = false; m.gain = null;
}

/* ------------------------------------------------------------------ */
/* Ambience                                                            */
/* ------------------------------------------------------------------ */

/**
 * The environment of a place, under the song: a little wind, water near
 * the pond, birds by day, crickets at night, rain by weather.
 */
export function startAmbience(region = 'world', { hour = 'morning', weather = 'clear', season = 'summer' } = {}) {
  state.amb.want = { region, hour, weather, season }; // replayed by onLive() until silenceWorld()
  if (hushed || quiet || musicGain() <= 0 || !ready()) return;
  const key = `${region}|${hour}|${weather}|${season}`;
  if (state.amb.key === key) return;
  stopAmbience(0.8);
  state.amb.key = key; state.amb.region = region;
  const c = state.ctx;
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, musicGain()), c.currentTime + 2);
  g.connect(state.master);
  const nodes = [], timers = [];
  const night = isNight(hour);
  const windy = region === 'wilds' || weather === 'snow';
  { const src = c.createBufferSource(); src.buffer = state.noise; src.loop = true; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; const wg = c.createGain(); wg.gain.value = windy ? 0.08 : 0.03; const lfo = c.createOscillator(); lfo.frequency.value = 0.08; const lg = c.createGain(); lg.gain.value = 180; lfo.connect(lg).connect(lp.frequency); lfo.start(); src.connect(lp).connect(wg).connect(g); src.start(); nodes.push(src, lfo); }
  if (['pond', 'meadow', 'world', 'hearth'].includes(region)) { const src = c.createBufferSource(); src.buffer = state.noise; src.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = region === 'pond' ? 900 : 1400; bp.Q.value = 0.9; const wg = c.createGain(); wg.gain.value = region === 'pond' ? 0.04 : 0.015; const lfo = c.createOscillator(); lfo.frequency.value = 0.35; const lg = c.createGain(); lg.gain.value = 320; lfo.connect(lg).connect(bp.frequency); lfo.start(); src.connect(bp).connect(wg).connect(g); src.start(); nodes.push(src, lfo); }
  if (weather === 'rain') { const src = c.createBufferSource(); src.buffer = state.noise; src.loop = true; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200; const wg = c.createGain(); wg.gain.value = 0.07; src.connect(hp).connect(wg).connect(g); src.start(); nodes.push(src); }
  const green = ['world', 'hearth', 'rootwood', 'meadow', 'pond', 'thicket', 'terraces'].includes(region);
  if (green && !night && weather !== 'rain' && season !== 'winter') {
    const chirp = () => { if (state.amb.key !== key) return; if (!live()) { timers.push(setTimeout(chirp, 4000)); return; } const base = 2200 + Math.random() * 1400; const n = 2 + Math.floor(Math.random() * 4); const pan = Math.random() * 1.6 - 0.8; for (let i = 0; i < n; i += 1) { const t = c.currentTime + i * (0.07 + Math.random() * 0.06); tone(t, { freq: base * (1 + (Math.random() - 0.5) * 0.18), type: 'sine', peak: 0.014, a: 0.01, d: 0.07, pan, dest: g }); } timers.push(setTimeout(chirp, 3500 + Math.random() * 8000)); };
    timers.push(setTimeout(chirp, 1500 + Math.random() * 3000));
  }
  if (green && night && season !== 'winter') {
    const cricket = () => { if (state.amb.key !== key) return; if (!live()) { timers.push(setTimeout(cricket, 4000)); return; } const pan = Math.random() * 1.4 - 0.7; for (let i = 0; i < 6; i += 1) tone(c.currentTime + i * 0.055, { freq: 4200, type: 'sine', peak: 0.006, a: 0.004, d: 0.03, pan, dest: g }); timers.push(setTimeout(cricket, 900 + Math.random() * 2400)); };
    timers.push(setTimeout(cricket, 800));
  }
  state.amb.nodes = nodes; state.amb.gain = g; state.amb.timers = timers;
}

export function stopAmbience(fade = 0.6) {
  const a = state.amb;
  for (const t of a.timers) clearTimeout(t);
  a.timers = []; a.key = null;
  if (!a.gain) return;
  const c = state.ctx, g = a.gain, nodes = a.nodes;
  try { g.gain.cancelScheduledValues(c.currentTime); g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + fade); } catch { /* ignore */ }
  setTimeout(() => { for (const n of nodes) { try { n.stop(); } catch { /* ignore */ } } try { g.disconnect(); } catch { /* ignore */ } }, fade * 1000 + 50);
  a.gain = null; a.nodes = [];
}

/** Leaving the village for a screen with no place of its own: the birds go quiet, the song plays on. */
export function silenceWorld() { state.amb.want = null; stopAmbience(0.5); }

/* ------------------------------------------------------------------ */
/* The duel's song                                                     */
/* ------------------------------------------------------------------ */

/* Sixteen steps round and round: a stomping bass, the village's own hook on
   top, and more of everything as the rope nears either end. Each arena sits
   in its own key. Stops the moment somebody hits the water. */
const DUEL_KEYS = [110, 123.47, 98, 130.81, 116.54, 146.83, 103.83, 138.59, 87.31];
const DUEL_BASS = [0, 0, 12, 0, 7, 0, 10, 12, 0, 0, 12, 0, 3, 5, 7, 10];
const DUEL_HOOK = new Map([[0, 12], [3, 15], [6, 17], [8, 15], [11, 17], [14, 19]]);
let duel = null;

function duelTick() {
  const d = duel;
  if (!d || !ready()) return;
  const c = state.ctx;
  if (document.visibilityState === 'hidden') { d.next = c.currentTime + 0.2; return; }
  const sixteenth = 60 / (124 + d.heat * 28) / 4;
  if (d.next < c.currentTime - 0.25) d.next = c.currentTime + 0.05;
  while (d.next < c.currentTime + 0.12) {
    const t = d.next, s = d.step % 16, bar = Math.floor(d.step / 16);
    const f = (n) => d.root * 2 ** (n / 12);
    if (s === 0 || s === 8) tone(t, { freq: 96, type: 'sine', peak: 0.3, a: 0.002, d: 0.14, glide: 0.42, dest: d.bus });
    if (s === 4 || s === 12) { noiseBurst(t, { peak: 0.09, a: 0.002, d: 0.08, filter: 'bandpass', freq: 1700, q: 1.2, dest: d.bus }); tone(t, { freq: 190, type: 'triangle', peak: 0.07, a: 0.002, d: 0.08, dest: d.bus }); }
    if (s % 2 === 0) tone(t, { freq: f(DUEL_BASS[s]), type: 'sawtooth', peak: 0.06, a: 0.004, d: sixteenth * 1.6, dest: d.lp });
    if (s % 2 === 0) tone(t, { freq: f(DUEL_BASS[s]), type: 'sine', peak: 0.12, a: 0.004, d: sixteenth * 1.8, dest: d.bus });
    if (s === 2 || s === 6 || s === 10 || s === 14) for (const n of [12, 15, 19]) tone(t, { freq: f(n) * 2, type: 'triangle', peak: 0.018, a: 0.004, d: sixteenth * 0.9, dest: d.bus });
    noiseBurst(t, { peak: (s % 2 ? 0.018 : 0.03) + d.heat * 0.022, a: 0.002, d: 0.03, filter: 'highpass', freq: 7200, dest: d.bus });
    // the tune comes in on the second time round, and every other bar after
    const note = DUEL_HOOK.get(s);
    if (note !== undefined && bar % 2 === 1) { tone(t, { freq: f(note) * 2, type: 'square', peak: 0.03, a: 0.004, d: sixteenth * 1.5, dest: d.lp }); tone(t, { freq: f(note) * 4, type: 'sine', peak: 0.025, a: 0.004, d: sixteenth * 1.5, dest: d.bus }); }
    if (d.heat > 0.55 && s % 2 === 1) tone(t, { freq: f([12, 15, 19, 24][Math.floor(s / 4)]) * 2, type: 'triangle', peak: 0.028 + d.heat * 0.012, a: 0.002, d: sixteenth * 0.9, dest: d.bus });
    d.step += 1; d.next += sixteenth;
  }
}

/** Start the duel's song. Safe to call before the audio has woken. */
export function startDuelMusic(arena = 1) {
  stopDuelMusic(0);
  try {
    if (!ready() || !state.music.on || musicGain() <= 0 || hushed) return;
    const c = state.ctx;
    const bus = c.createGain();
    bus.gain.setValueAtTime(0.0001, c.currentTime);
    bus.gain.linearRampToValueAtTime(Math.max(0.0001, musicGain() * MUSIC_LEVEL * 0.9), c.currentTime + 0.25);
    bus.connect(state.master);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(bus);
    duel = { bus, lp, hush: 1, step: 0, next: c.currentTime + 0.1, heat: 0, root: DUEL_KEYS[(arena - 1) % DUEL_KEYS.length], timer: setInterval(duelTick, 25) };
    duelTick();
  } catch { /* the duel plays on in silence */ }
}

export function setDuelHeat(h) { if (duel) duel.heat = Math.max(0, Math.min(1, h)); }

function duelLevel() { return duel ? musicGain() * MUSIC_LEVEL * 0.9 * duel.hush : 0; }

/**
 * Reading has the air to itself (owner, 2026-11-01), in a duel too: while a
 * passage is on screen the duel's song drops away, and comes back for the
 * questions. `amount` is how much of the song is left, 0 to 1.
 */
export function hushDuelMusic(amount = 0) {
  if (!duel) return;
  duel.hush = Math.max(0, Math.min(1, amount));
  try { const c = state.ctx; duel.bus.gain.cancelScheduledValues(c.currentTime); duel.bus.gain.setTargetAtTime(Math.max(0.0001, duelLevel()), c.currentTime, 0.18); } catch { /* fine */ }
}

export function stopDuelMusic(fade = 0.35) {
  const d = duel;
  duel = null;
  if (!d) return;
  clearInterval(d.timer);
  try {
    const c = state.ctx;
    d.bus.gain.cancelScheduledValues(c.currentTime);
    d.bus.gain.setValueAtTime(Math.max(0.0001, d.bus.gain.value), c.currentTime);
    d.bus.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + Math.max(0.02, fade));
    setTimeout(() => { try { d.bus.disconnect(); } catch { /* gone */ } }, (fade + 0.2) * 1000);
  } catch { /* gone */ }
}
