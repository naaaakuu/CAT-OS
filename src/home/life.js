/**
 * life.js — what makes the village feel lived in.
 *
 * Two halves on one animation frame:
 *
 *   THE FRIENDS  seven small state machines. A friend walks the painted paths
 *                on its own two feet (an owl waddles, a pebble plods, a fox
 *                trots, a flame bounces, a cloud floats), does chores round
 *                its home with a prop in hand (watering, sweeping, reading,
 *                hammering, sipping tea, raining on the flowers), calls on
 *                another friend for a small story of daily life (a favour, a
 *                borrowed chair, a word of the day: src/pets/visits.js), chats
 *                on the plaza, greets you when you arrive and goes home to
 *                sleep at night. A friend stands only on a node of the path
 *                (src/pets/paths.js) and turns only at one.
 *   THE AIR      one canvas the size of the screen (plus a margin), moved
 *                with the camera and drawn at the screen's own sharpness:
 *                what each house has grown (src/home/houses.js), fire
 *                sparks, chimney smoke, fireflies, butterflies, dragonflies
 *                and fish on the pond, falling leaves, birds, rain, motes,
 *                and the little things chores throw up: water drops, dust,
 *                music notes, letters, sparkles. Only what is on screen is
 *                drawn; glows are stamped sprites, never per-frame gradients.
 *
 * One loop drives both, paced: never faster than 60 a second (a 120 Hz
 * phone does half the work), and 30 on a device that cannot keep up.
 *
 * Everything is in painting pixels (src/pets/paths.js). Reduced motion
 * leaves the friends standing at home, awake, and the canvas still.
 */

import { NODES, HOMES, SPOTS, CHATS, route, FIRE, CHIMNEYS, TEAPOT, POND, CLOCK, TREASURE_AT, MAP, FOUNTAIN } from '../pets/paths.js';
import { FRAME, growOf } from '../pets/sprite.js';
import { PETS, PET_BY_ID, SIGNATURE, gossipLine, lineFor, dealLine } from '../pets/pets.js';
import { VISITS, VISIT_BY_ID } from '../pets/visits.js';
import { rng } from '../world/engine/palette.js';
import { voice, signature } from '../world/audio.js';
import { createWater } from './water.js';
import { glow, twinkle, glyphSprite, stamp } from './paint.js';
import { HOUSE_ART } from './houses.js';

/** Drawn height of each pet at full size, in painting pixels. */
export const PET_SIZE = Object.freeze({ toffee: 70, chai: 84, matcha: 78, mochi: 78, ginger: 84, mallow: 80, sesame: 70, biscuit: 78 });
/** A friend's drawn height at their growth stage: they get bigger as you work through their subject. */
// The valley's houses are drawn at storybook scale: a grown friend stands about a doorway high.
export const petSize = (id, stage) => Math.round(PET_SIZE[id] * 0.8 * growOf(stage));
const CONFETTI = ['#F4C443', '#E9963A', '#8FB56A', '#D97A8A', '#93AED1', '#F6EEDB'];

const SPEED = { glowing: 46, happy: 42, missing: 34, sleepy: 26, wilting: 24, new: 38 };
const AWAKE = new Set(['glowing', 'happy', 'missing', 'new']);
const CHAT_ICONS = ['♥', '♪', '☺', '♫', '✿'];
const rand = (a, b) => a + Math.random() * (b - a);
const pickOf = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** How each friend moves: hop height, side-to-side waddle (deg), steps per second, and float for the cloud. */
const GAIT = {
  toffee: { hop: 8, waddle: 4, cadence: 2.6, lift: 0.6 },
  chai: { hop: 2.5, waddle: 8, cadence: 2.2, lift: 0.75 },
  matcha: { hop: 5, waddle: 5, cadence: 2.5, lift: 0.7 },
  mochi: { hop: 1.5, waddle: 6.5, cadence: 1.9, lift: 0.6 },
  ginger: { hop: 4.5, waddle: 3, cadence: 3, lift: 0.75 },
  mallow: { hop: 0, waddle: 3, cadence: 1.4, lift: 0, float: 5 },
  sesame: { hop: 3.5, waddle: 3.5, cadence: 3.6, lift: 0.85 },
  biscuit: { hop: 1.8, waddle: 2.2, cadence: 3.1, lift: 0.8 },   // a cat's soft prowl: low, level, light-footed
};

/** Chores round each home: the prop in hand, how long, and what it throws into the air. */
const CHORES = {
  toffee: [{ kind: 'dance', ms: [4000, 7000], emit: 'spark', every: 260 }, { kind: 'poke', prop: 'stick', ms: [4500, 7000], emit: 'spark', every: 420 }],
  chai: [{ kind: 'read', prop: 'book', ms: [6000, 10000], emit: 'letter', every: 900 }, { kind: 'sweep', prop: 'broom', ms: [5000, 8000], emit: 'dust', every: 520 }],
  matcha: [{ kind: 'water', prop: 'can', ms: [5000, 8000], emit: 'drop', every: 90 }, { kind: 'sing', ms: [4000, 6500], emit: 'note', every: 700 }],
  mochi: [{ kind: 'tea', prop: 'cup', ms: [6000, 9000], emit: 'steam', every: 500 }, { kind: 'sweep', prop: 'broom', ms: [5000, 8000], emit: 'dust', every: 600 }],
  ginger: [{ kind: 'hammer', prop: 'hammer', ms: [4500, 7500], emit: 'spark', every: 640 }, { kind: 'sing', ms: [3500, 5500], emit: 'note', every: 650 }],
  mallow: [{ kind: 'rain', prop: 'raincloud', ms: [5500, 8500], emit: 'drop', every: 110 }, { kind: 'sprinkle', ms: [4000, 6500], emit: 'sparkle', every: 220 }],
  sesame: [{ kind: 'wind', prop: 'key', ms: [4500, 7500], emit: 'sparkle', every: 520 }, { kind: 'read', prop: 'book', ms: [5000, 8000], emit: 'letter', every: 760 }],
  // Kneading the cushion he holds ("making biscuits"), purring; tea on the cottage patio.
  biscuit: [{ kind: 'knead', ms: [5000, 8500], emit: 'note', every: 820 }, { kind: 'tea', prop: 'cup', ms: [6000, 9000], emit: 'steam', every: 520 }],
};
/** Where on the body a chore's particles come from, as a fraction of the pet's size (x toward its facing). */
const EMIT_AT = {
  spark: [0, -0.55], stick: [0.74, -0.18], hammer: [0.58, -0.3], key: [0.62, -0.42], letter: [0.1, -0.62], dust: [0.5, -0.02], drop: [0.66, -0.36],
  note: [0.15, -0.95], steam: [0.42, -0.6], sparkle: [0.3, -0.5], raindrop: [0.5, -0.9],
};
/** Chores happen beside the door, on the path, never on the roof. */
const YARD = { chai: ['lib', 'lj'], matcha: ['green', 'e2'], mochi: ['pantry', 'p1'], ginger: ['shop', 'gj'], mallow: ['obs', 'sb3'], toffee: ['camp', 'f2'], sesame: ['clock', 'sj'], biscuit: ['cottage', 'bj'] };

const PROPS = {
  can: '<svg viewBox="0 0 40 30"><path d="M8 11h17l-2 15H10z" fill="#7FA9A0" stroke="#3f3a30" stroke-width="1.6" stroke-linejoin="round"/><path d="M24 15l11-7 2 3-11 8" fill="#7FA9A0" stroke="#3f3a30" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 11c0-6 13-6 13 0" fill="none" stroke="#3f3a30" stroke-width="1.8"/><circle cx="36" cy="9" r="2.4" fill="#5d8a80" stroke="#3f3a30" stroke-width="1.2"/></svg>',
  broom: '<svg viewBox="0 0 24 50"><path d="M12 1v34" stroke="#8a5a32" stroke-width="3" stroke-linecap="round"/><path d="M5 34h14l4 15H1z" fill="#E2B86A" stroke="#5a3e22" stroke-width="1.5" stroke-linejoin="round"/><path d="M7 38l-2 10M12 38v10M17 38l2 10" stroke="#a57a3a" stroke-width="1"/></svg>',
  hammer: '<svg viewBox="0 0 30 34"><path d="M5 31L19 11" stroke="#8a5a32" stroke-width="3.4" stroke-linecap="round"/><rect x="11" y="2" width="17" height="10" rx="2" transform="rotate(34 19 7)" fill="#9aa3ad" stroke="#3a3a3a" stroke-width="1.5"/></svg>',
  cup: '<svg viewBox="0 0 30 22"><ellipse cx="14" cy="18" rx="12" ry="3" fill="#F4EAD5" stroke="#5a4130" stroke-width="1.3"/><path d="M5 6h18l-2 10a3 3 0 0 1-3 2H10a3 3 0 0 1-3-2z" fill="#F6EEDC" stroke="#5a4130" stroke-width="1.4" stroke-linejoin="round"/><path d="M23 8a4 4 0 0 1 0 7" fill="none" stroke="#5a4130" stroke-width="1.4"/><path d="M7 9h14" stroke="#C2643F" stroke-width="1.6"/></svg>',
  book: '<svg viewBox="0 0 36 24"><path d="M2 5c5-3 11-3 16 0v17c-5-3-11-3-16 0z" fill="#FBF3E0" stroke="#5a4130" stroke-width="1.4" stroke-linejoin="round"/><path d="M34 5c-5-3-11-3-16 0v17c5-3 11-3 16 0z" fill="#FBF3E0" stroke="#5a4130" stroke-width="1.4" stroke-linejoin="round"/><path d="M5 9h9M5 12h9M5 15h7M22 9h9M22 12h9M22 15h7" stroke="#b39a78" stroke-width="1"/><path class="prop__page" d="M18 5c3-2 7-2.6 11-1.6v16.4c-4-1-8-.4-11 1.6z" fill="#fffaf0" stroke="#5a4130" stroke-width="1.2"/></svg>',
  stick: '<svg viewBox="0 0 40 12"><path d="M2 9L37 3" stroke="#7a4e2a" stroke-width="3" stroke-linecap="round"/><circle cx="37" cy="3" r="2.5" fill="#F2A23C"/></svg>',
  key: '<svg viewBox="0 0 34 24"><path d="M2 12h17" stroke="#8a6a2a" stroke-width="3.2" stroke-linecap="round"/><path d="M5 12v4M9 12v3" stroke="#8a6a2a" stroke-width="2" stroke-linecap="round"/><path d="M19 12c0-6 4-9 7-9s6 3 6 9-3 9-6 9-7-3-7-9z" fill="#E3B04B" stroke="#5a4020" stroke-width="1.5"/><circle cx="26" cy="12" r="2.6" fill="#fff6d8" stroke="#5a4020" stroke-width="1.1"/></svg>',
  raincloud: '<svg viewBox="0 0 50 30"><path d="M12 24h26a8 8 0 0 0 0-16 11 11 0 0 0-21-3 9 9 0 0 0-5 19z" fill="#E8EEF6" stroke="#6a7a90" stroke-width="1.6" stroke-linejoin="round"/></svg>',
};

/**
 * @param {HTMLElement} root  the .cw section
 * @param {{pets, atmo, reduced, view, houses, memory}} o
 *   view()  the part of the painting on screen: { x, y, w, h, s } (painting px, and the camera's scale)
 *   houses  src/home/houses.js createHouseLife(), or null
 *   memory  { get, set } on this device's small store: which lines each friend has already said, so none comes round again early
 *   startAt { [friend id]: node id } friends who begin away from home
 */
export function createLife(root, { pets: petsState, atmo, reduced, lite = false, view = null, houses = null, memory = null, images = null, startAt = null }) {
  const map = root.querySelector('.cw-map');
  const canvas = root.querySelector('.cw-life');
  const g = canvas.getContext('2d');
  const water = createWater(map, { reduced, images, lite });
  let pets = petsState;
  let hour = atmo.hour, weather = atmo.weather, season = atmo.season;
  const night = () => hour === 'night';
  const dark = () => hour === 'night' || hour === 'dusk';
  let destroyed = false, raf = 0, last = performance.now(), now = 0;
  const parts = [];

  /** The part of the painting on screen this frame (pets off it write nothing). */
  let viewNow = view ? view() : { x: 0, y: 0, w: MAP.w, h: MAP.h, s: 1 };

  /* ================= The friends ================= */
  const actors = PETS.map((p, i) => {
    const el = root.querySelector(`.pet[data-pet="${p.id}"]`);
    const top = root.querySelector(`.pet-top[data-pet="${p.id}"]`);
    const home = HOMES[p.id].node;
    // startAt: a friend who begins somewhere other than home (the first visit: Toffee waits in the square by the Muddle).
    const at = NODES[startAt?.[p.id]] ? startAt[p.id] : home;
    const n = NODES[at];
    const stage = pets.pets.find((x) => x.id === p.id)?.stage ?? 0;
    return {
      id: p.id, el, body: el.querySelector('.pet-body'), sprite: el.querySelector('.pet-sprite'),
      top, bubble: top.querySelector('.pet-bubble'), markEl: top.querySelector('.pet-mark'), shadow: el.querySelector('.pet-shadow'),
      gait: GAIT[p.id], size: petSize(p.id, stage), stage, rush: false, partyUntil: 0,
      x: n.x, y: n.y, node: at, home, path: [], state: 'idle', until: 400 + i * 700,
      next: null, facing: i % 2 ? -1 : 1, hop: 0, frame: 0, blinkAt: rand(800, 4000), blinkUntil: 0,
      talkUntil: 0, sayUntil: 0, happyUntil: 0, reactUntil: 0, partner: null, target: null,
      word: 'happy', lastPos: '', lastBody: '', lastShadow: '', lastZ: -1, lastState: '', lastFeet: '', marked: false, chore: null, emitAt: 0, walked: 0,
      footL: el.querySelector('.rig__foot--l'), footR: el.querySelector('.rig__foot--r'),
    };
  });
  const byId = new Map(actors.map((a) => [a.id, a]));
  const wordOf = (id) => pets.pets.find((p) => p.id === id)?.word ?? 'happy';
  for (const a of actors) a.word = wordOf(a.id);

  /* A friend stands only on a node and turns only at one, so every step is along the traced path
     (never across a fence, a step or a flowerbed). `a.node` is the node it is at, or the one it is
     heading for; a new plan always starts from there. */
  const HOME_NODES = new Set(actors.map((a) => a.home));
  /** Walk to a node, then do `next`. */
  const walkTo = (a, nodeId, next = 'idle') => {
    const pts = route(a.node, nodeId);
    if (!pts.length) return false;
    if (Math.hypot(pts[0].x - a.x, pts[0].y - a.y) < 0.5) pts.shift();   // already on the node (a few px short of it is still the way to it)
    if (pts.length) a.node = pts[0].id;
    a.target = nodeId; a.path = pts; a.state = 'walk'; a.next = next;
    endChore(a);
    return true;
  };
  /** Someone besides `me` is at this node, or on the way to it. */
  const taken = (n, ...me) => actors.some((x) => !me.includes(x) && (x.target ?? x.node) === n);
  /** A node from `list` that no one else holds. A home is its own friend's. */
  const freeNode = (list, a) => {
    const free = list.filter((n) => !taken(n, a) && (n === a.home || !HOME_NODES.has(n)));
    return free.length ? pickOf(free) : null;
  };
  /** The free node closest to `nodeId`: a greeting meets you where you are looking, never on top of a friend. */
  const nearFree = (nodeId, a) => {
    const at = NODES[nodeId] ?? NODES.pc;
    let best = nodeId, bd = Infinity;
    for (const [n, p] of Object.entries(NODES)) {
      const d = Math.hypot(p.x - at.x, p.y - at.y);
      if (d < bd && !taken(n, a) && (n === a.home || !HOME_NODES.has(n))) { bd = d; best = n; }
    }
    return best;
  };

  /** The next line a friend has not said lately (a shuffled deck, kept across visits). */
  const dealt = (() => { try { return JSON.parse(memory?.get('catos:heard') || '{}') ?? {}; } catch { return {}; } })();
  const deal = (id, kind) => {
    const key = `${id}.${kind}`;
    const r = dealLine(id, kind, Array.isArray(dealt[key]) ? dealt[key] : []);
    dealt[key] = r.heard;
    memory?.set('catos:heard', JSON.stringify(dealt));
    return r.line;
  };

  /* Talk that nobody asked for (a friend musing, an arrival hello, the start of a chat or a visit) keeps a
     quiet gap after it (owner, 2026-12-04: lines came round too often and too fast). A tap, the tour or a
     party always speaks. */
  const QUIET_MS = 10000;
  let quietUntil = 6000;
  const pinnedUp = () => actors.some((o) => o.sayUntil && o.bubble.classList.contains('is-pinned'));
  const mayTalk = () => now >= quietUntil && !pinnedUp() && !actors.some((o) => o.sayUntil);
  /* Where a bubble may start on screen: under the top bar's buttons (measured when a line is said). */
  const hud = root.querySelector('.cw-hud'), viewportEl = root.querySelector('.cw-viewport');
  const hudLine = () => {
    if (!hud || !viewportEl) return 0;
    let bottom = 0;
    for (const el of hud.querySelectorAll('button, a')) { const r = el.getBoundingClientRect(); if (r.height) bottom = Math.max(bottom, r.bottom); }
    return bottom ? bottom - viewportEl.getBoundingClientRect().top + 8 : 0;
  };
  const say = (a, html, ms = 2600, { talk = true, speak = true, soft = false, ambient = false } = {}) => {
    if (ambient && !mayTalk()) return false;
    /* One voice in the valley at a time (owner, 2026-11-30: three bubbles at once read as clutter):
       whoever was talking stops when someone else starts. A pinned line (the first hello) is left alone. */
    for (const o of actors) if (o !== a && o.sayUntil && !o.bubble.classList.contains('is-pinned')) o.sayUntil = now;
    a.bubble.innerHTML = html;
    a.bubble.hidden = false;
    a.bubble.classList.remove('is-out');
    a.sayUntil = now + ms;
    quietUntil = Math.max(quietUntil, now + ms + (ambient ? QUIET_MS : 6000));
    // Measured once per line, for paintPet's check that the bubble clears the top bar.
    a.bubbleH = a.bubble.offsetHeight; a.hudLine = hudLine(); a.below = null;
    if (talk) a.talkUntil = now + Math.min(ms - 300, 1800);
    const text = a.bubble.textContent;
    if (speak && text && !reduced) voice(a.id, text, { soft });
  };

  /* ---- Chores ---- */
  /** A chore of its own: a given `kind` for `ms` (a visit's beat), or any, for as long as it takes. */
  const startChore = (a, kind = null, ms = 0) => {
    const list = CHORES[a.id];
    const c = kind ? list?.find((x) => x.kind === kind) : list?.length ? pickOf(list) : null;
    if (!c) return false;
    a.chore = { ...c, until: now + (ms || rand(c.ms[0], c.ms[1])) };
    a.state = 'chore'; a.until = a.chore.until; a.emitAt = now + 300;
    a.facing = Math.random() < 0.5 ? -1 : 1;
    a.el.dataset.chore = c.kind;
    if (c.prop) a.body.insertAdjacentHTML('beforeend', `<span class="prop prop--${c.prop}" aria-hidden="true">${PROPS[c.prop]}</span>`);
    return true;
  };
  function endChore(a) {
    if (!a.chore) return;
    a.chore = null;
    delete a.el.dataset.chore;
    a.body.querySelector('.prop')?.remove();
  }
  const goChore = (a) => {
    const spot = freeNode(YARD[a.id], a) ?? a.home;
    return a.node === spot ? startChore(a) : walkTo(a, spot, 'chore');
  };

  /** What a free friend does next. The mood decides how far it goes. */
  const decide = (a) => {
    a.partner = null;
    endChore(a);
    const w = a.word = wordOf(a.id);
    if (reduced) { a.state = 'idle'; a.until = now + 1e9; return; }
    if (night() && a.id !== 'toffee') {
      if (a.node !== a.home) walkTo(a, a.home, 'sleep');
      else { a.state = 'sleep'; a.until = now + rand(15e3, 30e3); }
      return;
    }
    const r = Math.random();
    if (a.id === 'toffee') {
      if (night()) { a.state = r < 0.6 ? 'sleep' : 'idle'; a.until = now + rand(8e3, 16e3); return; }
      if (a.node !== a.home && r < 0.5) { walkTo(a, a.home, 'idle'); return; }
      if (r >= 0.88 && now >= nextSocialAt && mayTalk() && !chats.length && startVisit(a)) return;
      if (r < 0.4 && startChore(a)) return;
      if (r < 0.5) { const n = freeNode(SPOTS.fire.filter((x) => x !== a.node), a); if (n) { walkTo(a, n, 'idle'); return; } }
      if (r < 0.6) { const n = freeNode(['m37', 'm36', 'f3'], a); if (n) { walkTo(a, n, 'idle'); return; } }
      a.state = 'idle'; a.until = now + rand(3e3, 7e3);
      return;
    }
    if (w === 'sleepy' || w === 'wilting') {
      if (a.node !== a.home && r < 0.7) { walkTo(a, a.home, 'doze'); return; }
      if (r < 0.3) { goChore(a); return; }
      a.state = r < 0.75 ? 'doze' : 'idle'; a.until = now + rand(6e3, 12e3); return;
    }
    // Most of a friend's day is spent at home, busy; one who is out soon heads back. A trip is ~25 s of path
    // there and back, so only a few decisions in a hundred are a stroll, and one social call (a chat) runs at a time.
    const away = !YARD[a.id].includes(a.node);
    if (r < (away ? 0.6 : 0.7)) { goChore(a); return; }
    if (r >= 0.85 && r < 0.96 && now >= nextSocialAt && mayTalk() && !chats.length && !visit && w !== 'missing' && ((Math.random() < 0.7 && startVisit(a)) || startChat(a))) return;
    if (r >= 0.96) {
      if (r < 0.98) { const n = freeNode(SPOTS.plaza, a); if (n) { walkTo(a, n, 'idle'); return; } }
      if (r < 0.985) { const n = freeNode(SPOTS.bench, a); if (n) { walkTo(a, n, 'sit'); return; } }
      // the middle of the wooden bridge, to watch the water go by
      if (r < 0.99 && (a.id === 'matcha' || a.id === 'mallow' || a.id === 'mochi' || a.id === 'sesame' || a.id === 'biscuit') && !taken(SPOTS.dock[0], a)) { walkTo(a, SPOTS.dock[0], 'idle'); return; }
      const n = freeNode(SPOTS.fire, a); if (n) { walkTo(a, n, 'sit'); return; }
    }
    if (a.node !== a.home) { walkTo(a, a.home, 'idle'); return; }
    a.state = 'idle'; a.until = now + rand(2500, 6000);
  };

  /* ---- Two friends meet on the plaza and talk ---- */
  const chats = [];
  let nextSocialAt = 0;   // a rest between calls, so the village is not always on its way to one
  const startChat = (a, b = null) => {
    const others = actors.filter((x) => x !== a && x.id !== 'toffee' && !x.partner && AWAKE.has(x.word) && (x.state === 'idle' || x.state === 'sit' || x.state === 'chore') && !night());
    b = b ?? (others.find((x) => x.id === PET_BY_ID.get(a.id).bff) ?? pickOf(others));
    if (!b) return false;
    const free = CHATS.filter(([p, q]) => !taken(p, a, b) && !taken(q, a, b));
    if (!free.length) return false;
    const [p, q] = pickOf(free);
    a.partner = b; b.partner = a;
    walkTo(a, p, 'wait');
    walkTo(b, q, 'wait');
    chats.push({ a, b, step: 0, at: 0, n: 3 + Math.floor(Math.random() * 2) });
    return true;
  };
  const runChats = () => {
    for (let i = chats.length - 1; i >= 0; i -= 1) {
      const c = chats[i];
      if (c.a.partner !== c.b || c.b.partner !== c.a) { chats.splice(i, 1); continue; }
      if (c.a.state !== 'wait' || c.b.state !== 'wait') continue;
      if (!c.at) { c.a.facing = c.b.x >= c.a.x ? 1 : -1; c.b.facing = -c.a.facing; c.at = now; }
      if (now < c.at) continue;
      if (c.step >= c.n) { chats.splice(i, 1); c.a.partner = c.b.partner = null; nextSocialAt = now + rand(25e3, 50e3); quietUntil = Math.max(quietUntil, now + QUIET_MS); decide(c.a); decide(c.b); continue; }
      const speaker = c.step % 2 ? c.b : c.a;
      let text = pickOf(CHAT_ICONS);
      if (Math.random() < 0.35) {
        const about = pickOf(pets.pets.filter((p) => p.id !== c.a.id && p.id !== c.b.id));
        if (about) text = gossipLine(about.id, about.word, `${now | 0}`);
      }
      say(speaker, `<span>${text}</span>`, text.length > 3 ? 3000 : 1700, { speak: false });
      if (text === '♥') { speaker.happyUntil = now + 900; heart(speaker); }
      c.step += 1; c.at = now + (text.length > 3 ? 3200 : 1900);
    }
  };

  /* ---- One friend calls on another (src/pets/visits.js) ---- */
  let visit = null;
  const recent = [];   // the last few scenes, so one does not come round again at once
  /** The host is at home, awake and free; the spot beside its door (and, for a favour, beside the guest's) is empty. */
  const callable = (s, g) => {
    const h = byId.get(s.h);
    return !!h && h !== g && !h.partner && AWAKE.has(h.word) && h.node === h.home && (h.state === 'idle' || h.state === 'chore')
      && !taken(HOMES[h.id].side, g, h) && (!s.beats.includes('go') || !taken(HOMES[g.id].side, g, h));
  };
  const startVisit = (a, only = null) => {
    if (visit || night() || a.partner) return false;
    const ok = (only ? [only] : VISITS.filter((s) => s.g === a.id && !recent.includes(s.id))).filter((s) => callable(s, a));
    if (!ok.length) return false;
    const s = pickOf(ok), h = byId.get(s.h), side = HOMES[h.id].side;
    if (!walkTo(a, side, 'wait')) return false;
    endChore(h);
    h.partner = a; a.partner = h; h.state = 'wait'; h.until = 1e9; h.facing = NODES[side].x >= h.x ? 1 : -1;
    visit = { g: a, h, s, step: 0, at: 0, until: now + 18e4 };
    recent.push(s.id); if (recent.length > 6) recent.shift();
    root.dataset.visit = s.id;
    return true;
  };
  const endVisit = (done) => {
    const { g, h } = visit;
    visit = null; delete root.dataset.visit;
    nextSocialAt = now + rand(25e3, 50e3); quietUntil = Math.max(quietUntil, now + QUIET_MS);
    for (const x of [g, h]) {
      if (x.partner === (x === g ? h : g)) x.partner = null;
      if (x.state !== 'wait' && x.state !== 'chore') continue;   // already off on its own (a party, an introduction)
      if (done) { x.reactUntil = now + 600; heart(x); }
      if (x.node !== x.home) walkTo(x, x.home, 'idle'); else decide(x);
    }
  };
  const runVisit = () => {
    const v = visit;
    if (!v) return;
    const { g, h } = v;
    if (g.partner !== h || h.partner !== g || now > v.until) { endVisit(false); return; }
    if (g.state !== 'wait' || h.state !== 'wait' || now < v.at) return;   // still walking, or a line is being said
    const b = v.s.beats[v.step];
    if (!b) { endVisit(true); return; }
    v.step += 1;
    if (b === 'go') {   // a favour: they walk to the guest's home together (the host takes the spot beside it)
      const there = HOMES[g.id].side;
      if (taken(there, g, h)) { endVisit(false); return; }
      walkTo(g, g.home, 'wait'); walkTo(h, there, 'wait');
      return;
    }
    const [who, text, kind] = b, s = who === 'g' ? g : h, o = s === g ? h : g;
    const ms = Math.max(2200, Math.min(5600, 1400 + text.length * 50));
    if (o.sayUntil) o.sayUntil = now;   // one bubble at a time
    if (kind) startChore(s, kind, ms);
    s.facing = o.x >= s.x ? 1 : -1; o.facing = -s.facing;
    say(s, `<span>${text}</span>`, ms, { soft: true });
    if (v.step === 1) { h.reactUntil = now + 600; h.happyUntil = now + 1200; heart(h); }
    v.at = now + ms + 400;
  };

  /* ---- A finished set: everyone runs to the plaza and cheers ---- */
  let party = null;
  function startCheer(a) {
    const host = a.id === party?.center;
    a.state = 'cheer'; a.until = a.partyUntil; a.emitAt = now + 250;
    a.facing = host ? 1 : (NODES.pc.x >= a.x ? 1 : -1);
    a.reactUntil = now + 700; a.happyUntil = now + 1200;
    if (!reduced) heart(a);
    say(a, `<span>${host && party.line ? party.line : lineFor(a.id, 'cheer', `${now | 0}`)}</span>`, host ? 4600 : 1900, { soft: !host });
  }

  /* ---- Each frame, for each friend ---- */
  const stepPet = (a, dt) => {
    if (a.state === 'walk') {
      // Running to a party: three times the pace, and the feet keep up.
      const pace = SPEED[a.word] * (a.rush ? 3.2 : 1);
      let d = pace * dt;
      while (d > 0 && a.path.length) {
        const t = a.path[0], dx = t.x - a.x, dy = t.y - a.y, dist = Math.hypot(dx, dy);
        if (Math.abs(dx) > 0.5) a.facing = dx > 0 ? 1 : -1;
        if (dist <= d) { a.x = t.x; a.y = t.y; a.path.shift(); if (a.path.length) a.node = a.path[0].id; d -= dist; } else { a.x += (dx / dist) * d; a.y += (dy / dist) * d; d = 0; }
      }
      const before = Math.floor(a.hop / Math.PI);
      a.hop += dt * a.gait.cadence * Math.PI * (pace / 40) * (a.rush ? 0.6 : 1);
      // A little puff of dust at each footfall (not for the cloud).
      if (Math.floor(a.hop / Math.PI) !== before && a.gait.lift && Math.random() < 0.5) emit('dust', a.x + rand(-6, 6), a.y - 1, 0.6);
      // Stage 7 and up: a trail of sparkles wherever they go.
      if (a.stage >= 7 && Math.random() < dt * 6) emit('sparkle', a.x + rand(-10, 10), a.y - a.size * rand(0.15, 0.6));
      if (!a.path.length) arrive(a);
    } else if (a.state === 'cheer') {
      // The party in the plaza: hop, beam, hearts and sparkles until it is over.
      if (now > a.until) { decide(a); return; }
      if (now > a.emitAt) {
        a.emitAt = now + rand(650, 1150);
        a.reactUntil = now + 700; a.happyUntil = now + 950;
        if (Math.random() < 0.55) heart(a);
        emit('sparkle', a.x + rand(-14, 14), a.y - a.size * rand(0.5, 1));
      }
    } else if (a.state === 'chore') {
      // A friend in the middle of a visit goes back to waiting for the next line; any other picks its next thing.
      if (now > a.chore.until) { if (a.partner) { endChore(a); a.state = 'wait'; a.until = 1e9; } else decide(a); return; }
      if (now > a.emitAt) {
        a.emitAt = now + a.chore.every * rand(0.7, 1.3);
        const k = a.chore.kind === 'rain' ? 'raindrop' : a.chore.emit;
        const [fx, fy] = EMIT_AT[a.chore.prop] ?? EMIT_AT[k] ?? [0, -0.5];
        emit(a.chore.emit, a.x + a.facing * fx * a.size + rand(-6, 6), a.y + fy * a.size, 1, a.chore.kind === 'rain' ? a.facing * 0.1 : a.facing);
        if (a.chore.kind === 'dance' || (a.chore.kind === 'sing' && Math.random() < 0.3)) a.reactUntil = now + 420;
        if (a.chore.kind === 'dance' && Math.random() < 0.35) a.facing *= -1;
      }
    } else if (a.state !== 'wait' && now > a.until) {
      decide(a);
    }
  };
  const arrive = (a) => {
    a.node = a.target ?? a.node;
    a.target = null; a.hop = 0; a.rush = false;
    const next = a.next ?? 'idle';
    if (next === 'cheer') { startCheer(a); return; }
    if (next === 'chore') { if (!startChore(a)) { a.state = 'idle'; a.until = now + 3000; } return; }
    if (next === 'greet') { a.state = 'idle'; a.until = now + rand(3000, 5000); return; }
    // Nobody to wait for (the call was cut short on the way): carry on with the day.
    if (next === 'wait' && !a.partner) { a.state = 'idle'; a.until = now + rand(1500, 3000); return; }
    // A stroll is worth the walk: it lingers a while where it stops.
    a.state = next; a.until = now + (next === 'sleep' ? rand(15e3, 30e3) : next === 'sit' ? rand(5e3, 10e3) : next === 'wait' ? 1e9 : next === 'idle' && !YARD[a.id].includes(a.node) ? rand(6e3, 12e3) : rand(2500, 6000));
  };

  const heart = (a) => {
    const h = document.createElement('i');
    h.className = 'pet-heart'; h.textContent = '♥'; h.setAttribute('aria-hidden', 'true');
    h.style.setProperty('--dx', `${rand(-14, 14).toFixed(0)}px`);
    a.el.appendChild(h);
    setTimeout(() => h.remove(), 1400);
  };

  /** Paint one friend: position, depth, gait, facing, frame, feet. Each style is written only when it changes. */
  const paintPet = (a) => {
    let frame = FRAME.idle, lift = 0, sx = 1, sy = 1, tilt = 0, ll = 0, lr = 0, lx = 0, rx = 0;
    const G = a.gait;
    if (a.state === 'walk' && !reduced) {
      const ph = a.hop % (Math.PI * 2), s = Math.sin(ph);
      if (G.float) { lift = G.float + Math.sin(now / 260) * 2.5; tilt = a.facing * 4 + s * G.waddle * 0.4; }
      else {
        lift = Math.abs(s) * G.hop;
        const land = Math.max(0, 1 - Math.abs(s) * 4) ** 2;
        sy = 1 - land * 0.06 + (Math.abs(s)) * 0.02; sx = 1 + land * 0.05;
        tilt = s * G.waddle + a.facing * 2.5;
        // The foot in the air rises (into the body, a few painting px) and swings forward; the other pushes back.
        const up = a.size * 0.045 * G.lift;
        ll = Math.max(0, s) * up; lr = Math.max(0, -s) * up;
        lx = Math.cos(ph) * 1.2; rx = -Math.cos(ph) * 1.2;
      }
    } else if (!reduced) {
      sy = 1 + Math.sin(now / 520 + a.x) * 0.014;
      if (G.float) lift = 4 + Math.sin(now / 700 + a.x) * 3;
      if (a.state === 'chore') {
        const c = a.chore?.kind;
        if (c === 'sweep') tilt = Math.sin(now / 160) * 6;
        else if (c === 'hammer') { const p = (now % 640) / 640; tilt = p < 0.2 ? -p * 30 : p < 0.3 ? 6 : 0; sy *= p > 0.2 && p < 0.32 ? 0.95 : 1; }
        else if (c === 'dance') { tilt = Math.sin(now / 140) * 10; lift = Math.abs(Math.sin(now / 280)) * 7; }
        else if (c === 'sing' || c === 'sprinkle') tilt = Math.sin(now / 300) * 5;
        else if (c === 'knead') { const k = Math.sin(now / 170); tilt = k * 3; sy *= 1 - Math.abs(k) * 0.025; }   // paw, paw: a rock and a squish
        else if (c === 'water' || c === 'rain') tilt = a.facing * 3;
      }
    }
    if (a.state === 'sleep' || a.state === 'doze') frame = FRAME.sleep;
    // With less motion a friend still smiles and talks, but never jumps, breathes or blinks.
    if (now < a.reactUntil && !reduced) { const p = 1 - (a.reactUntil - now) / 700; lift = Math.max(lift, Math.sin(Math.max(0, p) * Math.PI) * 18); sy = 1 + Math.sin(p * Math.PI) * 0.06; sx = 1 - Math.sin(p * Math.PI) * 0.03; }
    if (now < a.happyUntil) frame = FRAME.happy;
    else if (now < a.talkUntil && !reduced) frame = Math.floor(now / 140) % 2 ? FRAME.talk : FRAME.idle;
    else if (a.state === 'chore' && a.chore?.kind === 'sing') frame = Math.floor(now / 300) % 3 ? FRAME.happy : FRAME.talk;
    else if (a.state === 'chore' && a.chore?.kind === 'knead') frame = FRAME.happy;   // eyes shut, content
    else if (frame === FRAME.idle && now < a.blinkUntil) frame = FRAME.blink;
    if (frame === FRAME.idle && now > a.blinkAt && !reduced) { a.blinkUntil = now + 130; a.blinkAt = now + rand(2600, 6200); }
    if (a.sayUntil && now > a.sayUntil) { a.sayUntil = 0; a.bubble.classList.add('is-out'); setTimeout(() => { if (!a.sayUntil) a.bubble.hidden = true; }, 260); }
    const showMark = a.marked && !a.sayUntil && a.state !== 'sleep';
    if (a.markEl && a.markEl.hidden === showMark) a.markEl.hidden = !showMark;
    // The state changes seldom and says what the friend is doing (asleep, cheering): always true in the DOM.
    if (a.state !== a.lastState) { a.lastState = a.state; a.el.dataset.state = a.state; }
    if (a.frame !== frame) { a.frame = frame; a.sprite.style.setProperty('--f', frame); }
    // Off screen, a friend keeps living but writes no styles (a phone sees a third of the village);
    // the margin is wide enough that they are back in place before they come into view.
    if (view && !reduced) { const v = viewNow; if (a.x < v.x - 160 || a.x > v.x + v.w + 160 || a.y < v.y - 60 || a.y > v.y + v.h + 200) return; }
    const pos = `translate3d(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px,0)`;
    if (pos !== a.lastPos) { a.lastPos = pos; a.el.style.transform = pos; a.top.style.transform = pos; }
    if (a.sayUntil && view) {
      const v = viewNow, pad = 145 / v.s;
      const bx = Math.max(v.x + pad, Math.min(v.x + v.w - pad, a.x));
      a.bubble.style.marginLeft = `${(bx - a.x).toFixed(1)}px`;
      a.bubble.style.visibility = a.x < v.x || a.x > v.x + v.w ? 'hidden' : '';
      // A bubble that would start under the top bar's buttons opens below its friend instead.
      const top = (a.y - v.y) * v.s - (a.size + 6) * v.s - (a.bubbleH ?? 0);
      const below = top < (a.hudLine ?? 0);
      if (below !== a.below) { a.below = below; a.bubble.classList.toggle('is-below', below); }
    }
    const z = Math.round(a.y);
    if (z !== a.lastZ) { a.lastZ = z; a.el.style.zIndex = String(z); a.top.style.zIndex = String(z); }
    const body = `translateY(${(-lift).toFixed(1)}px) rotate(${tilt.toFixed(2)}deg) scale(${(a.facing * sx).toFixed(3)},${sy.toFixed(3)})`;
    if (body !== a.lastBody) { a.lastBody = body; a.body.style.transform = body; }
    const shadow = (1 - lift / 40).toFixed(2);
    if (shadow !== a.lastShadow) { a.lastShadow = shadow; a.shadow.style.transform = `scale(${shadow})`; }
    // The feet step on their own: a transform on each foot, not a variable on the rig (which would restyle all three pieces).
    const feet = `${ll.toFixed(1)},${lr.toFixed(1)},${lx.toFixed(1)},${rx.toFixed(1)}`;
    if (feet !== a.lastFeet && a.footL) {
      a.lastFeet = feet;
      a.footL.style.transform = `translate(${lx.toFixed(1)}px,${(-ll).toFixed(1)}px)`;
      a.footR.style.transform = `translate(${rx.toFixed(1)}px,${(-lr).toFixed(1)}px)`;
    }
  };

  /* ================= The air ================= */
  /* The scene canvas covers the part of the painting on screen plus a
     margin, at the screen's own sharpness (capped: the painting itself is no
     sharper). It moves with the camera; whatever is off screen is updated
     but never drawn. */
  const R = (seed) => rng(seed);
  const MARGIN = 72;
  let K = 1, cw = 0, ch = 0, ox = -1, oy = -1;
  const fit = () => {
    const v = view ? view() : { x: 0, y: 0, w: MAP.w, h: MAP.h, s: 0.5 };
    // Never finer than the painting itself (1 canvas px per painting px): sharper costs pixels, not detail.
    const k = Math.round(Math.min(1, Math.max(0.5, v.s * (window.devicePixelRatio || 1))) * 8) / 8;
    const W = Math.min(MAP.w, Math.ceil(v.w + MARGIN * 2)), H = Math.min(MAP.h, Math.ceil(v.h + MARGIN * 2));
    if (k !== K || W !== cw || H !== ch) {
      K = k; cw = W; ch = H;
      canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
      ox = -1;
    }
    const nx = Math.round(Math.max(0, Math.min(MAP.w - W, v.x - MARGIN))), ny = Math.round(Math.max(0, Math.min(MAP.h - H, v.y - MARGIN)));
    // Re-centre only when the screen nears the canvas edge: a move is a style write, so not every frame of a drag.
    if (ox < 0 || v.x < ox + 8 || v.y < oy + 8 || v.x + v.w > ox + W - 8 || v.y + v.h > oy + H - 8) {
      if (nx !== ox || ny !== oy) { ox = nx; oy = ny; canvas.style.transform = `translate(${ox}px,${oy}px)`; }
    }
    return { x: ox, y: oy, w: W, h: H };
  };
  const inView = (r, x, y, pad = 12) => x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad;

  const flameRate = { embers: 2, small: 4, steady: 6, tall: 9, bonfire: 13 };
  const FLAME_SIZE = { embers: 0.62, small: 0.78, steady: 0.9, tall: 1, bonfire: 1.12 };
  let isAutumn = season === 'autumn', isSpring = season === 'spring', isWinter = season === 'winter';
  const made = (id) => pets.decor?.find((t) => t.id === id)?.made;
  const grown = (n) => Object.entries(pets.houses ?? {}).filter(([, s]) => s >= n).map(([id]) => id);
  // ponytail: a flat cap of 48, so a fully grown village at night stays cheap; spread per house if it ever reads as too few.
  const fireflyCount = () => (dark() ? Math.min(48, Math.round(8 + pets.harmony * 22 + (made('fireflies') ? 26 : 0) + grown(6).length * 3)) : 0);
  const butterflyCount = () => (!dark() && hour !== 'dawn' && weather !== 'rain' ? 6 + (made('flowers') ? 4 : 0) + grown(2).length : 0);
  // One soft puff per light, drawn once and stamped for every wisp of smoke and steam.
  const puffOf = (rgb) => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const pg = c.getContext('2d'), gr = pg.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.45, `rgba(${rgb},.55)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    pg.fillStyle = gr; pg.fillRect(0, 0, 64, 64);
    return c;
  };
  const puffs = { day: puffOf('246,242,234'), dark: puffOf('150,152,166'), dust: puffOf('196,170,120') };
  let fountainAcc = 0, poolAt = 0, sparkAcc = 0, smokeAcc = 0, steamAcc = 0, rippleAt = 2000, birdsAt = rand(2500, 6000), lanternAcc = 0, fishAt = rand(6000, 14000);
  const glints = Array.from({ length: 16 }, (_, i) => { const r = R(`glint${i}`); const t = r() * Math.PI * 2, d = Math.sqrt(r()); return { x: POND.x + Math.cos(t) * POND.rx * d * 0.85, y: POND.y + Math.sin(t) * POND.ry * d * 0.8, p: r() * 6 }; });
  /* Particles live in one array, removed by swapping with the last; a count per kind replaces a scan per frame. */
  const count = Object.create(null);
  const add = (p) => { parts.push(p); count[p.kind] = (count[p.kind] ?? 0) + 1; };
  const drop = (i) => { const p = parts[i]; count[p.kind] -= 1; parts[i] = parts[parts.length - 1]; parts.pop(); };
  const ensure = (kind, n, make) => { for (let i = count[kind] ?? 0; i < n; i += 1) add(make(i)); };
  const lilies = (TREASURE_AT.lilylights ?? []);
  const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
  const houseAt = (id) => {
    const m = HOUSE_ART[id]?.mask;
    return m ? [m[0], m[1] + m[3] * 0.35] : [NODES.pc.x, NODES.pc.y];
  };
  const FIREFLY_AT = ['chai', 'matcha', 'ginger', 'mallow', 'mochi', 'biscuit', 'sesame', 'toffee'].map(houseAt);
  // flower beds and the green, in world px
  const BUTTERFLY_AT = [[860, 1080], [470, 470], [210, 640], [700, 330], [420, 330], [180, 1180], [690, 860]];

  /** A chore's particle, thrown into the air at painting point (x, y). */
  function emit(kind, x, y, scale = 1, dir = 1) {
    if (reduced || parts.length > 420) return;
    if (kind === 'drop') add({ kind: 'drop', x, y, vx: dir * rand(8, 22), vy: rand(10, 30), life: rand(0.5, 0.8), age: 0 });
    else if (kind === 'dust') add({ kind: 'dust', x, y, vx: rand(-8, 8), vy: rand(-6, -2), life: rand(0.5, 0.9), age: 0, r: rand(3, 5) * scale });
    else if (kind === 'spark') add({ kind: 'spark', x, y, vx: rand(-14, 14), vy: rand(-55, -30), life: rand(0.6, 1.2), age: 0, r: rand(1.2, 2.2) });
    else if (kind === 'note') add({ kind: 'glyph', ch: pickOf(['♪', '♫', '♪']), color: '#5a4130', x, y, vx: rand(-6, 6), vy: rand(-26, -18), life: rand(1.4, 2), age: 0, s: Math.round(rand(11, 14)), w: rand(0, 6) });
    else if (kind === 'letter') add({ kind: 'glyph', ch: LETTERS[Math.floor(Math.random() * 26)], color: '#7a5a3a', x, y, vx: rand(-5, 5), vy: rand(-20, -12), life: rand(1.6, 2.2), age: 0, s: Math.round(rand(9, 12)), w: rand(0, 6), serif: true });
    else if (kind === 'steam') add({ kind: 'steam', x, y, vx: rand(-2, 3), vy: rand(-12, -7), life: rand(1.4, 2), age: 0, r: rand(2, 3), w: rand(0, 6) });
    else if (kind === 'sparkle') add({ kind: 'sparkle', x: x + rand(-14, 14), y: y + rand(-10, 10), life: rand(0.6, 1.1), age: 0, r: rand(2.5, 4.5) });
    else if (kind === 'confetti') add({ kind: 'confetti', x, y, vx: rand(-70, 70), vy: rand(-190, -90), life: rand(1.8, 2.6), age: 0, rot: rand(0, 6), vr: rand(-9, 9), c: pickOf(CONFETTI), w: rand(3, 5), h: rand(5, 8) });
  }

  /** The hour's colour for plain paint on the canvas (the painting gets it from the tint layer, which the canvas sits above). */
  const TINT = { night: 'rgba(28,36,78,.58)', dusk: 'rgba(120,52,34,.26)', dawn: 'rgba(196,120,112,.14)' };

  const air = (dt) => {
    const r = fit();
    // spawners
    if (dt) {
      sparkAcc += dt * (flameRate[pets.flame.tier] ?? 4) * (0.6 + pets.harmony * 0.6);
      while (sparkAcc > 1) { sparkAcc -= 1; add({ kind: 'spark', x: FIRE.x + rand(-12, 12), y: FIRE.y - 10, vx: rand(-10, 10), vy: rand(-62, -34), life: rand(1.1, 2.2), age: 0, r: rand(1.2, 2.6) }); }
      smokeAcc += dt;
      if (smokeAcc > 0.34) {
        smokeAcc = 0;
        // A chimney smokes once its house is awake (houses.js stage 1).
        for (const c of houses ? houses.chimneys() : CHIMNEYS) add({ kind: 'smoke', x: c.x + rand(-2, 2), y: c.y, vx: rand(5, 11) * (weather === 'rain' ? 1.8 : 1), vy: rand(-22, -15), life: rand(4.5, 6.5), age: 0, r: rand(5, 7), w: rand(0, 6) });
      }
      steamAcc += dt;
      if (steamAcc > 0.55 && (!houses || houses.stageOf('biscuit') >= 1)) { steamAcc = 0; add({ kind: 'steam', x: TEAPOT.x + rand(-2, 2), y: TEAPOT.y, vx: rand(-2, 4), vy: rand(-11, -7), life: rand(1.8, 2.6), age: 0, r: rand(2, 3), w: rand(0, 6) }); }
      const grownSix = grown(6), grownTwo = grown(2);
      ensure('firefly', fireflyCount(), (i) => { const q = R(`ff${i}${now | 0}`); const [ax, ay] = i % 3 === 2 && grownSix.length ? houseAt(grownSix[i % grownSix.length]) : FIREFLY_AT[i % FIREFLY_AT.length]; return { kind: 'firefly', ax: ax + (q() - 0.5) * 160, ay: ay + (q() - 0.5) * 90, x: ax, y: ay, t: q() * 100, sp: 0.3 + q() * 0.5 }; });
      ensure('butterfly', butterflyCount(), (i) => { const q = R(`bf${i}${now | 0}`); const [ax, ay] = i % 3 === 2 && grownTwo.length ? houseAt(grownTwo[i % grownTwo.length]) : BUTTERFLY_AT[i % BUTTERFLY_AT.length]; return { kind: 'butterfly', ax, ay, x: ax, y: ay, t: q() * 100, c: ['#FFF6E0', '#F7D774', '#A9C8F0', '#F4B6C2'][i % 4] }; });
      if (isAutumn || isSpring) ensure('leaf', weather === 'rain' ? 4 : 9, () => ({ kind: 'leaf', x: rand(0, MAP.w), y: rand(-200, MAP.h - 100), vx: rand(6, 18), vy: rand(14, 26), rot: rand(0, 6), vr: rand(-1.5, 1.5), sway: rand(0, 6), c: isSpring ? pickOf(['#F6C9D2', '#FBE3E8', '#F2B4C3']) : pickOf(['#D9822B', '#E6A23C', '#C4602D', '#E9C46A']) }));
      if (weather === 'rain') ensure('rain', 140, () => ({ kind: 'rain', x: rand(-100, MAP.w), y: rand(-100, MAP.h), v: rand(520, 700) }));
      if (weather === 'snow' || isWinter) ensure('snow', weather === 'snow' ? 90 : 0, () => ({ kind: 'snow', x: rand(0, MAP.w), y: rand(-50, MAP.h), v: rand(14, 30), s: rand(0, 6), r: rand(1.2, 2.6) }));
      if (hour === 'afternoon' || hour === 'morning') ensure('mote', 12, (i) => ({ kind: 'mote', x: rand(MAP.w * 0.2, MAP.w * 0.8), y: rand(MAP.h * 0.2, MAP.h * 0.8), t: i * 1.7 }));
      // Two dragonflies over the pond by day.
      ensure('dragonfly', !dark() && weather !== 'rain' ? 2 : 0, (i) => ({ kind: 'dragonfly', ax: POND.x - 80 + i * 150, ay: POND.y - 30, x: POND.x, y: POND.y, t: rand(0, 50), dart: 0 }));
      if (now > rippleAt) { rippleAt = now + rand(weather === 'rain' ? 600 : 3500, weather === 'rain' ? 1400 : 8000); const q = R(`rip${now | 0}`); const t = q() * Math.PI * 2, d = Math.sqrt(q()) * 0.8; add({ kind: 'ripple', x: POND.x + Math.cos(t) * POND.rx * d, y: POND.y + Math.sin(t) * POND.ry * d, age: 0, life: 2.6 }); }
      // Now and then a fish jumps in the pond.
      if (now > fishAt && weather !== 'rain') { fishAt = now + rand(9000, 20000); const t = rand(0, Math.PI * 2), d = rand(0.2, 0.7); add({ kind: 'fish', x: POND.x + Math.cos(t) * POND.rx * d, y: POND.y + Math.sin(t) * POND.ry * d, dir: Math.random() < 0.5 ? -1 : 1, age: 0, life: 0.9 }); }
      if (!dark() && weather !== 'rain' && now > birdsAt) {
        birdsAt = now + rand(22e3, 42e3);
        const ltr = Math.random() < 0.5, y0 = rand(50, 200), n = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i += 1) add({ kind: 'bird', x: ltr ? -40 - i * 26 : MAP.w + 40 + i * 26, y: y0 + (i % 2) * 14 + i * 4, vx: ltr ? rand(70, 85) : -rand(70, 85), t: Math.random() * 6, age: 0, life: MAP.w / 70 + 5 });
      }
      // The square's fountain: water spilling from the upper bowl, rings spreading in the basin (only while it is on screen).
      if (inView(r, FOUNTAIN.x, FOUNTAIN.top, 60)) {
        fountainAcc += dt * 16;
        while (fountainAcc > 1) { fountainAcc -= 1; const a = Math.random() * Math.PI, side = Math.cos(a); add({ kind: 'drop', x: FOUNTAIN.x + side * 15, y: FOUNTAIN.top + Math.sin(a) * 4, vx: side * rand(18, 30), vy: rand(-26, -8), life: rand(0.38, 0.5), age: 0 }); }
        if (now > poolAt) { poolAt = now + rand(500, 1100); const t = Math.random() * Math.PI * 2, d = 0.4 + Math.random() * 0.5; add({ kind: 'ripple', x: FOUNTAIN.pool.x + Math.cos(t) * FOUNTAIN.pool.rx * d, y: FOUNTAIN.pool.y + Math.sin(t) * FOUNTAIN.pool.ry * d, age: 0, life: 1.4, sc: 0.32 }); }
      }
      if (night() && made('skylanterns') && pets.harmony >= 0.5) { lanternAcc += dt * 0.5; while (lanternAcc > 1) { lanternAcc -= 1; add({ kind: 'lantern', x: NODES.pc.x + rand(-130, 130), y: NODES.pc.y + rand(-60, 60), vy: rand(-14, -9), age: 0, life: 40, t: Math.random() * 6 }); } }
    }

    // draw
    g.setTransform(K, 0, 0, K, -r.x * K, -r.y * K);
    g.clearRect(r.x, r.y, r.w, r.h);
    // what the houses have grown, under the air
    houses?.draw(g, reduced ? 0 : now, dt, r, { dark: dark(), night: night(), hour, weather, tint: TINT[hour] ?? '', flame: FLAME_SIZE[pets.flame?.tier] ?? 0.9 });
    // the fire's own light
    g.globalCompositeOperation = 'lighter';
    if (inView(r, FIRE.x, FIRE.y, 140)) {
      const flick = 0.85 + Math.sin(now / 90) * 0.06 + Math.sin(now / 37) * 0.05;
      const fr = (dark() ? 120 : 70) * (0.7 + pets.harmony * 0.4) * flick;
      glow(g, '255,176,80', FIRE.x, FIRE.y - 6, fr, dark() ? 0.75 : 0.4);
    }
    // glints on the pond
    if (inView(r, POND.x, POND.y, POND.rx)) {
      for (const s of glints) { const a = Math.max(0, Math.sin(now / 700 + s.p)) ** 6; if (a < 0.05) continue; g.fillStyle = `rgba(255,255,240,${(a * (dark() ? 0.35 : 0.8)).toFixed(3)})`; twinkle(g, s.x, s.y, 2.6 + a * 2); }
      if (made('lilylights') && dark()) for (const [i, l] of lilies.entries()) glow(g, '255,214,140', l.x, l.y + Math.sin(now / 1200 + i) * 2, 16, 0.6 + Math.sin(now / 800 + i) * 0.2);
    }
    g.globalCompositeOperation = 'source-over';
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const p = parts[i];
      if (p.life !== undefined) { p.age += dt; if (p.age > p.life) { drop(i); continue; } }
      const k = p.life ? p.age / p.life : 0;
      switch (p.kind) {
        case 'spark':
          p.x += (p.vx + Math.sin(now / 200 + i) * 8) * dt; p.y += p.vy * dt;
          if (!inView(r, p.x, p.y)) break;
          g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,${180 - k * 90 | 0},70,${(1 - k).toFixed(2)})`; g.beginPath(); g.arc(p.x, p.y, p.r * (1 - k * 0.5), 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
          break;
        case 'smoke':
        case 'steam': {
          // Rises, slows, spreads and leans with the wind; fades in, then out.
          p.x += (p.vx + Math.sin(now / 700 + p.w) * 4) * dt; p.y += p.vy * dt; p.vy *= 1 - dt * 0.12;
          p.r += dt * (p.kind === 'smoke' ? 6 : 3.2);
          if (!inView(r, p.x, p.y, p.r)) break;
          g.globalAlpha = (p.kind === 'smoke' ? (dark() ? 0.3 : 0.5) : (dark() ? 0.3 : 0.55)) * Math.min(1, k / 0.12) * (1 - k);
          g.drawImage(dark() ? puffs.dark : puffs.day, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
          g.globalAlpha = 1;
          break;
        }
        case 'dust': {
          p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 9;
          if (!inView(r, p.x, p.y)) break;
          g.globalAlpha = 0.5 * (1 - k);
          g.drawImage(puffs.dust, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
          g.globalAlpha = 1;
          break;
        }
        case 'confetti':
          p.vy += 230 * dt; p.vx *= 1 - dt * 0.9; p.x += (p.vx + Math.sin(now / 160 + p.rot) * 18) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
          if (!inView(r, p.x, p.y)) break;
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, (1 - k) * 2.5);
          g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 1.7)) + 1);
          g.restore(); g.globalAlpha = 1;
          break;
        case 'drop':
          p.vy += 260 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
          if (!inView(r, p.x, p.y)) break;
          g.strokeStyle = `rgba(150,200,240,${(0.95 * (1 - k * 0.6)).toFixed(2)})`; g.lineWidth = 2; g.lineCap = 'round';
          g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.025); g.stroke();
          break;
        case 'glyph': {
          p.x += (p.vx + Math.sin(now / 400 + p.w) * 10) * dt; p.y += p.vy * dt;
          if (!inView(r, p.x, p.y)) break;
          stamp(g, glyphSprite(p.ch, p.s, p.serif, p.color), p.x, p.y, { alpha: Math.min(1, k / 0.15) * (1 - k) });
          break;
        }
        case 'sparkle': {
          if (!inView(r, p.x, p.y)) break;
          const a = Math.sin(k * Math.PI);
          g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,246,200,${a.toFixed(2)})`; twinkle(g, p.x, p.y, p.r * (0.5 + a)); g.globalCompositeOperation = 'source-over';
          break;
        }
        case 'firefly': {
          if (!dark()) { drop(i); break; }
          p.t += dt * p.sp; p.x = p.ax + Math.sin(p.t * 1.3) * 40 + Math.sin(p.t * 0.7) * 30; p.y = p.ay + Math.cos(p.t * 1.1) * 26;
          const a = Math.max(0, Math.sin(p.t * 3 + p.ax)) ** 2 * (hour === 'dusk' ? 0.6 : 1);
          if (a > 0.04 && inView(r, p.x, p.y)) { g.globalCompositeOperation = 'lighter'; glow(g, '230,255,140', p.x, p.y, 9, a * 0.9); g.globalCompositeOperation = 'source-over'; }
          break;
        }
        case 'butterfly': {
          if (!butterflyCount()) { drop(i); break; }
          p.t += dt; const px = p.x; p.x = p.ax + Math.sin(p.t * 0.6) * 60 + Math.sin(p.t * 1.7) * 14; p.y = p.ay + Math.cos(p.t * 0.9) * 30 + Math.sin(p.t * 2.3) * 8;
          if (!inView(r, p.x, p.y)) break;
          const flap = Math.abs(Math.sin(p.t * 14)) * 4 + 1, dir = p.x > px ? 1 : -1;
          g.fillStyle = p.c; g.strokeStyle = 'rgba(60,40,30,.6)'; g.lineWidth = 0.8;
          g.beginPath(); g.ellipse(p.x - flap * 0.7 * dir, p.y - 2, flap, 3.2, -0.5 * dir, 0, 7); g.fill(); g.stroke();
          g.beginPath(); g.ellipse(p.x + flap * 0.5 * dir, p.y - 2, flap * 0.8, 2.8, 0.5 * dir, 0, 7); g.fill(); g.stroke();
          break;
        }
        case 'dragonfly': {
          if (dark() || weather === 'rain') { drop(i); break; }
          // Hovers, then darts somewhere new.
          p.t += dt;
          if (p.t > p.dart) { p.dart = p.t + rand(1.2, 3.2); p.tx = p.ax + rand(-90, 90); p.ty = p.ay + rand(-40, 40); }
          p.x += ((p.tx ?? p.x) - p.x) * Math.min(1, dt * 5); p.y += ((p.ty ?? p.y) - p.y) * Math.min(1, dt * 5) + Math.sin(p.t * 9) * 0.3;
          if (!inView(r, p.x, p.y)) break;
          g.strokeStyle = '#2E6E7A'; g.lineWidth = 1.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x - 5, p.y); g.lineTo(p.x + 3, p.y); g.stroke();
          g.fillStyle = 'rgba(220,240,255,.55)'; const w = 1.4 + Math.abs(Math.sin(p.t * 60)) * 1.2;
          g.beginPath(); g.ellipse(p.x, p.y - w, 3.6, w, 0, 0, 7); g.ellipse(p.x, p.y + w, 3.6, w, 0, 0, 7); g.fill();
          break;
        }
        case 'fish': {
          if (!inView(r, p.x, p.y, 30)) break;
          const t = k, jx = p.x + p.dir * (t - 0.5) * 22, jy = p.y - Math.sin(t * Math.PI) * 16;
          if (t < 0.92) {
            g.save(); g.translate(jx, jy); g.rotate(p.dir * (t - 0.5) * 2.4); g.scale(p.dir, 1);
            g.fillStyle = '#E9A23B'; g.strokeStyle = '#5a3a20'; g.lineWidth = 0.6;
            g.beginPath(); g.ellipse(0, 0, 4.4, 1.9, 0, 0, 7); g.fill(); g.stroke();
            g.beginPath(); g.moveTo(-4, 0); g.lineTo(-6.6, -2); g.lineTo(-6.6, 2); g.closePath(); g.fill(); g.stroke();
            g.restore();
          }
          for (const at of [0.04, 0.96]) { const d = t - at; if (d > 0 && d < 0.5) { g.strokeStyle = `rgba(235,245,255,${(0.7 * (1 - d * 2)).toFixed(2)})`; g.lineWidth = 1.1; g.beginPath(); g.ellipse(p.x + p.dir * (at - 0.5) * 22, p.y, 3 + d * 20, 1 + d * 7, 0, 0, 7); g.stroke(); } }
          break;
        }
        case 'leaf':
          p.x += (p.vx + Math.sin(now / 900 + p.sway) * 14) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
          if (p.y > MAP.h + 16 || p.x > MAP.w + 24) { p.x = rand(-40, MAP.w); p.y = rand(-60, -10); }
          if (!inView(r, p.x, p.y)) break;
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.c; g.beginPath(); g.ellipse(0, 0, 4.4, 2.2, 0, 0, 7); g.fill(); g.restore();
          break;
        case 'rain':
          p.y += p.v * dt; p.x += p.v * 0.18 * dt;
          if (p.y > MAP.h + 6) { p.y = rand(-60, -10); p.x = rand(-200, MAP.w); }
          if (!inView(r, p.x, p.y)) break;
          g.strokeStyle = 'rgba(220,230,245,.32)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 3, p.y - 15); g.stroke();
          break;
        case 'snow':
          p.y += p.v * dt; p.x += Math.sin(now / 1000 + p.s) * 10 * dt;
          if (p.y > MAP.h + 6) { p.y = -10; p.x = rand(0, MAP.w); }
          if (!inView(r, p.x, p.y)) break;
          g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
          break;
        case 'mote': {
          if (dark()) { drop(i); break; }
          p.t += dt * 0.25; const x = p.x + Math.sin(p.t) * 30, y = p.y + Math.cos(p.t * 0.8) * 20 - (p.t * 6) % 40;
          if (!inView(r, x, y)) break;
          g.globalCompositeOperation = 'lighter'; glow(g, '255,236,170', x, y, 5, (Math.sin(p.t * 2.2) + 1) / 2 * 0.5); g.globalCompositeOperation = 'source-over';
          break;
        }
        case 'ripple':
          if (!inView(r, p.x, p.y, 30)) break;
          g.strokeStyle = `rgba(235,245,255,${(0.5 * (1 - k)).toFixed(2)})`; g.lineWidth = 1.4; g.beginPath(); g.ellipse(p.x, p.y, (4 + k * 26) * (p.sc ?? 1), (2 + k * 10) * (p.sc ?? 1), 0, 0, 7); g.stroke();
          break;
        case 'bird': {
          p.x += p.vx * dt; p.t += dt * 9; if (p.x < -80 || p.x > MAP.w + 84) { drop(i); break; }
          if (!inView(r, p.x, p.y)) break;
          const w = Math.sin(p.t) * 4;
          g.strokeStyle = 'rgba(52,48,44,.7)'; g.lineWidth = 1.8; g.lineCap = 'round';
          g.beginPath(); g.moveTo(p.x - 7, p.y - w); g.quadraticCurveTo(p.x - 3, p.y - 3, p.x, p.y); g.quadraticCurveTo(p.x + 3, p.y - 3, p.x + 7, p.y - w); g.stroke();
          break;
        }
        case 'lantern':
          p.y += p.vy * dt; p.x += Math.sin(now / 1400 + p.t) * 6 * dt;
          if (!inView(r, p.x, p.y, 20)) break;
          g.globalCompositeOperation = 'lighter'; glow(g, '255,190,110', p.x, p.y, 18, 0.7 * (1 - k)); g.globalCompositeOperation = 'source-over';
          g.fillStyle = `rgba(240,140,70,${(1 - k).toFixed(2)})`; g.fillRect(p.x - 4, p.y - 6, 8, 10);
          break;
        default: break;
      }
    }
    g.globalCompositeOperation = 'source-over';
  };

  /* The clocks keep real time once their house wakes (stopped at twenty to five before): src/home/mechanisms.js draws the hands.
     With less motion nothing loops, so the hands are brought up to the minute here. */
  const clockTimer = reduced ? setInterval(() => { if (!destroyed) redraw(); }, 30e3) : 0;

  /* ================= The loop ================= */
  for (const a of actors) paintPet(a);
  if (reduced) { for (const a of actors) { a.state = night() ? 'doze' : 'idle'; a.until = 1e12; paintPet(a); } air(0); }

  /* Pacing. A frame of work at most every `step` ms: 16.7 normally, which a
     120 Hz screen reaches by waiting out every other refresh on a timer (a
     skipped requestAnimationFrame would still wake the page to restyle every
     CSS animation); 33.3 once this device shows it cannot keep 60. */
  // A light phone (village.js liteVillage) runs at 30 from the start and stays there.
  let airDt = 0, airSkip = false;
  let step = 1000 / (lite ? 30 : 60), fast = null, intervals = [], lastT = 0, slowWindows = 0, mode30At = 0, retry = 20000;
  const schedule = (t0) => {
    if (destroyed) return;
    const spent = performance.now() - t0, wait = step - spent - 4;
    if ((fast || step > 20) && wait > 2) setTimeout(() => { if (!destroyed) raf = requestAnimationFrame(frame); }, wait);
    else raf = requestAnimationFrame(frame);
  };
  const pace = (t) => {
    if (lastT) intervals.push(t - lastT);
    lastT = t;
    if (intervals.length < 60) return;
    const sorted = [...intervals].sort((a, b) => a - b), median = sorted[30], mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    intervals = [];
    if (fast === null && step < 20) fast = median < 12; // a screen faster than 60 Hz
    if (step < 20) {
      // Three slow windows in a row (and not while the village is still setting up): drop to 30.
      slowWindows = mean > 23 && now > 4000 ? slowWindows + 1 : 0;
      // A device that cannot keep 60 also drops the decorative CSS motion (home.css .cw[data-lite]) for this visit.
      if (slowWindows >= 3) { step = 1000 / 30; slowWindows = 0; mode30At = now; root.setAttribute('data-lite', ''); try { sessionStorage.setItem('catos:lite-seen', '1'); } catch { /* private mode */ } }
    } else if (!lite && now - mode30At > retry) {
      // Try 60 again after a while (longer each time); if it struggles it comes back down.
      step = 1000 / 60; mode30At = now; retry = Math.min(retry * 2, 320000);
    }
  };

  const frame = (t) => {
    if (destroyed) return;
    if (document.hidden) { last = t; lastT = 0; setTimeout(() => { if (!destroyed) raf = requestAnimationFrame(frame); }, 250); return; }
    const t0 = performance.now();
    pace(t);
    if (view) viewNow = view();
    // A frame's timestamp can precede the moment the loop started: the clock never runs backwards.
    const dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t; now += dt * 1000;
    if (!reduced) {
      for (const a of actors) stepPet(a, dt);
      runChats();
      runVisit();
    }
    for (const a of actors) paintPet(a);
    // The air canvas covers the screen and every redraw is an upload: a light phone redraws it 15 times a second.
    airDt += dt;
    if (!reduced && (!lite || (airSkip = !airSkip))) { air(airDt); airDt = 0; }
    if (!reduced) water.paint(now, weather, viewNow);
    schedule(t0);
  };
  if (!reduced) raf = requestAnimationFrame(frame);
  // With less motion nothing moves, but bubbles, marks and wake-ups still need their timers to run out and show.
  const stillTick = reduced ? setInterval(() => { if (destroyed) return; now += 250; for (const a of actors) paintPet(a); }, 250) : 0;
  /* With less motion nothing loops: the canvas is redrawn only when the camera moves. */
  let redrawPending = false;
  const redraw = () => { if (!reduced || redrawPending || destroyed) return; redrawPending = true; requestAnimationFrame(() => { redrawPending = false; if (!destroyed) air(0); }); };

  /* ================= What the screen can ask of it ================= */
  return {
    ripple: (x, y) => water.ripple(x, y),
    positionOf: (id) => { const a = byId.get(id); return a ? { x: a.x, y: a.y - 40 } : NODES.pc; },
    /** A tap: the friend jumps, a heart floats up, and it says its signature (unless `quiet`). Returns what it said. */
    poke(id, { happy = false, line = null, quiet = false } = {}) {
      const a = byId.get(id); if (!a) return '';
      // A quiet happy poke is the welcome back: the friend beams for as long as the toast names its stars.
      a.reactUntil = now + 700; a.happyUntil = now + (happy ? (quiet ? 4200 : 2200) : 900);
      if (!reduced) { heart(a); if (happy) setTimeout(() => heart(a), 220); }
      if (a.state === 'sleep' || a.state === 'doze') { a.state = 'idle'; a.until = now + 3000; }
      if (quiet) return '';
      const sig = line ? null : SIGNATURE[id];
      const said = line ?? sig?.say ?? '';
      say(a, `<span>${said}</span>`, line ? 4200 : 2600, { speak: !!line });
      if (sig) signature(id, sig);
      return said;
    },
    /** The friends you can see wave hello as you arrive, one after another; one of them says it (if the valley is quiet). */
    greet(ids) {
      if (reduced) return;
      ids.forEach((id, i) => setTimeout(() => {
        const a = byId.get(id);
        if (!a || destroyed || a.sayUntil) return;
        a.reactUntil = now + 700; a.happyUntil = now + 1600;
        if (a.state === 'sleep' || a.state === 'doze') { a.state = 'idle'; a.until = now + 2600; }
        if (i === 0) { quietUntil = Math.min(quietUntil, now); say(a, `<span>${deal(a.id, night() ? 'arriveNight' : 'arrive')}</span>`, 2600, { speak: false, ambient: true }); }
        else heart(a);
      }, 500 + i * 420));
    },
    /** For the browser gates: that visit now, if the guest and host are free. */
    callOn(id) { const s = VISIT_BY_ID.get(id); const g = s && byId.get(s.g); return !reduced && !!g && startVisit(g, s); },
    /** A friend comes to meet you at a node and says something. */
    comeSay(id, nodeId, line) {
      const a = byId.get(id);
      if (!a) return;
      if (reduced || !walkTo(a, nearFree(nodeId, a), 'greet')) { say(a, `<span>${line}</span>`, 5200); return; }
      const wait = setInterval(() => {
        if (destroyed) { clearInterval(wait); return; }
        if (a.state !== 'walk') { clearInterval(wait); a.reactUntil = now + 700; a.happyUntil = now + 2400; heart(a); say(a, `<span>${line}</span>`, 5200); }
      }, 200);
    },
    /**
     * A finished set (owner: "all pets come together and celebrate in the
     * middle"): every friend runs to the plaza, makes a ring round `center`,
     * and they cheer; `center` says `line`. Confetti, then back to their day.
     */
    party(center, { line = '', ms = 9000 } = {}) {
      const c = NODES.pc, ring = SPOTS.ring.filter((n) => n !== 'pc');
      party = { center, line };
      const others = actors.filter((a) => a.id !== center);
      // The host stands at the front of the fountain; the rest share out the ring round it: nobody stands off the cobbles.
      const spots = [[center, 'pc'], ...others.map((a, i) => [a.id, ring[Math.round((i * ring.length) / others.length) % ring.length]])];
      for (const [id, node] of spots) {
        const a = byId.get(id);
        if (!a) continue;
        if (a.partner) { a.partner.partner = null; a.partner = null; }
        a.partyUntil = now + ms;
        // They come running already beaming; the friend you helped beams longest.
        a.happyUntil = now + (id === center ? 5000 : 3000);
        if (reduced) { say(a, `<span>${id === center && line ? line : lineFor(id, 'cheer', 'r')}</span>`, id === center ? 5200 : 2600, { speak: id === center }); continue; }
        if (walkTo(a, node, 'cheer')) a.rush = true;
      }
      if (!reduced) for (const at of [1500, 2700, 4200]) setTimeout(() => { if (!destroyed) for (let i = 0; i < 34; i += 1) emit('confetti', c.x + rand(-110, 110), c.y - rand(30, 90)); }, at);
    },
    /** Keep a friend standing where they are (the first-visit introductions), until `release`. */
    hold(id, ms = 3e5) {
      const a = byId.get(id);
      if (!a) return;
      if (a.partner) { a.partner.partner = null; a.partner = null; }
      endChore(a);
      if (a.path.length) a.node = a.path[0].id;   // stopped on the path: it turns at the node ahead
      a.target = null; a.path = []; a.rush = false; a.state = 'idle'; a.until = now + ms;
    },
    release() { for (const a of actors) if (a.state === 'idle') a.until = now; },
    /** One of the friends you can see says something that is very them. */
    muse(ids) {
      if (reduced) return '';
      const a = pickOf(actors.filter((x) => ids.includes(x.id) && !x.sayUntil && !x.partner && x.state !== 'sleep' && x.state !== 'doze' && x.state !== 'cheer'));
      if (!a) return '';
      if (!mayTalk()) return '';
      const line = deal(a.id, 'muse');
      say(a, `<span>${line}</span>`, 4400, { soft: true, ambient: true });
      return line;
    },
    /** The friends who have a "!" over their heads: today's three, until they are helped. */
    setMarks(ids) { const set = new Set(ids); for (const a of actors) a.marked = set.has(a.id); },
    /** Say a line and resolve when it is gone (or tapped away). */
    sayAndWait(id, line, { ms = 5000, tapToSkip = false } = {}) {
      const a = byId.get(id);
      if (!a) return Promise.resolve();
      say(a, `<span>${line}</span><small class="pet-bubble__tap">${tapToSkip ? 'tap or press Enter to continue' : ''}</small>`, ms);
      a.bubble.classList.add('is-pinned');
      return new Promise((res) => {
        let done = false;
        const onKey = (e) => {
          if (e.repeat || !['Enter', ' '].includes(e.key) || e.target.closest?.('input, textarea, select, a, button:not([data-skip])')) return;
          e.preventDefault(); finish();
        };
        const finish = () => { if (done) return; done = true; a.bubble.classList.remove('is-pinned'); a.sayUntil = now; root.removeEventListener('pointerdown', finish, true); root.removeEventListener('keydown', onKey, true); res(); };
        setTimeout(finish, ms);
        if (tapToSkip) setTimeout(() => { if (done) return; root.addEventListener('pointerdown', finish, true); root.addEventListener('keydown', onKey, true); }, 350);
      });
    },
    /** The camera moved: with less motion, redraw the still canvas for the new view. */
    redraw,
    /** The houses grew (or the records changed): the clock may start, the canvas may need a fresh still frame. */
    housesChanged() { redraw(); },
    /** The village's grown copy of the painting is ready: the water refracts that one. */
    setPainting(c) { water.setSource(c); },
    /** The hour's light changed (scenery.js onLight): the river refracts the painting as it now looks. */
    setLight(light, painting) { water.setLight(light, painting); },
    update(next) {
      pets = next;
      for (const a of actors) { const w = wordOf(a.id); if (w !== a.word) { a.word = w; if (a.state !== 'walk' && a.state !== 'chore') a.until = now; } }
    },
    setAtmo(at) { hour = at.hour; weather = at.weather; season = at.season; isAutumn = season === 'autumn'; isSpring = season === 'spring'; isWinter = season === 'winter'; for (const a of actors) if (a.state !== 'walk') a.until = now; },
    destroy() { destroyed = true; cancelAnimationFrame(raf); clearInterval(clockTimer); clearInterval(stillTick); water.destroy(); },
    /** For the browser gates: frames are paced (60, or 30 on a slow device). */
    get pace() { return Math.round(1000 / step); },
  };
}

export { CLOCK, CHORES };
